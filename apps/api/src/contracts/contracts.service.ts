import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { dayBefore, isDate } from "../dates";
import { Db } from "../db";
import {
  Prisma,
  type ContractFile,
  type Rule,
} from "../generated/prisma/client";
import { fileName, type Upload } from "../http";
import { currencyIn, type Currency, type Terms } from "../pricing";
import { Queue } from "../queue";
import { BadRule, buildTerms, type PricedTerms } from "./build-terms";
import { readPages, UnreadableFile } from "./pdf";
import { readRules } from "./reader";
import type { Question, ReadRule } from "./verify-rule";

const NOT_SURE = "Not sure";

const optionalText = z.string().trim().max(40).nullable().default(null);
/** A price rule typed by the user. */
export const RuleInput = z.object({
  name: z.string().trim().min(1, "Give the charge a name").max(80),
  type: z.enum([
    "flat",
    "per_unit",
    "first_plus_additional",
    "tiered",
    "percentage",
    "minimum",
  ]),
  price: optionalText,
  additionalPrice: optionalText,
  unit: optionalText,
  percent: optionalText,
  tiers: z
    .array(
      z.object({
        upTo: z.number().int().positive().nullable(),
        price: z.string().max(40),
      }),
    )
    .max(12)
    .nullable()
    .default(null),
  tierMode: z.enum(["marginal", "all_units"]).nullable().default(null),
  appliesTo: z.array(z.string()).nullable().default(null),
  effectiveFrom: optionalText,
  effectiveTo: optionalText,
});
type RuleInput = z.infer<typeof RuleInput>;

/** Prisma needs its own value for an empty JSON column. */
const json = (value: unknown) =>
  value == null ? Prisma.DbNull : (value as Prisma.InputJsonValue);

@Injectable()
export class ContractsService {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
  ) {}

  list(userId: string) {
    return this.db.contract.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        createdAt: true,
        vendor: {
          select: {
            id: true,
            name: true,
            billColumns: true,
            orderColumns: true,
          },
        },
        _count: { select: { rules: true, bills: true } },
        files: {
          select: { name: true, kind: true, error: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });
  }

  async get(userId: string, id: string) {
    const contract = await this.db.contract.findFirst({
      where: { id, userId },
      include: {
        vendor: { select: { id: true, name: true } },
        rules: { orderBy: [{ page: "asc" }, { position: "asc" }] },
        files: {
          omit: { data: true, pages: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!contract) throw new NotFoundException("This contract does not exist");
    return contract;
  }

  async file(userId: string, contractId: string, id: string) {
    const file = await this.db.contractFile.findFirst({
      where: { id, contractId, contract: { userId } },
    });
    if (!file) throw new NotFoundException("This file does not exist");
    return file;
  }

  async create(userId: string, vendorName: string, upload: Upload | undefined) {
    const pdf = requirePdf(upload);
    const vendor = await this.db.vendor.upsert({
      where: { userId_name: { userId, name: vendorName } },
      create: { userId, name: vendorName },
      update: {},
    });
    const contract = await this.db.contract.create({
      data: {
        userId,
        vendorId: vendor.id,
        files: {
          create: {
            kind: "base",
            name: fileName(pdf),
            data: new Uint8Array(pdf.buffer),
          },
        },
      },
      include: { files: { select: { id: true } } },
    });

    await this.queueReading(contract.files[0]!.id);
    await this.db.log(
      userId,
      `Uploaded the ${vendorName} contract`,
      `/app/contracts/${contract.id}`,
    );
    return { id: contract.id };
  }

  /** Adds a document that changes some of the prices. */
  async amend(userId: string, id: string, upload: Upload | undefined) {
    const contract = await this.get(userId, id);
    const pdf = requirePdf(upload);
    if (contract.status !== "active") {
      throw new BadRequestException(
        "Confirm the current rules before adding a change",
      );
    }

    const file = await this.db.contractFile.create({
      data: {
        contractId: id,
        kind: "amendment",
        name: fileName(pdf),
        data: new Uint8Array(pdf.buffer),
      },
    });
    await this.db.contract.update({
      where: { id },
      data: { status: "reading" },
    });
    await this.queueReading(file.id);
    await this.db.log(
      userId,
      `Added a change to the ${contract.vendor.name} contract`,
      `/app/contracts/${id}`,
    );
    return { id };
  }

  /** Reads the last file that failed once more. */
  async retry(userId: string, id: string) {
    const contract = await this.get(userId, id);
    const file = contract.files.findLast((f) => f.status === "failed");
    if (!file) throw new BadRequestException("There is nothing to read again");

    await this.db.contractFile.update({
      where: { id: file.id },
      data: { status: "reading", error: null },
    });
    await this.db.contract.update({
      where: { id },
      data: { status: "reading" },
    });
    await this.queueReading(file.id);
  }

  private queueReading(fileId: string) {
    return this.queue.add("read", fileId, { fileId });
  }

  async remove(userId: string, id: string) {
    const contract = await this.get(userId, id);
    await this.db.contract.delete({ where: { id } });
    await this.db.log(
      userId,
      `Deleted the ${contract.vendor.name} contract and its bills`,
    );
  }

  /** Job: reads one file and saves what survived the checks. Running it twice gives the same result. */
  async read(fileId: string) {
    const file = await this.db.contractFile.findUnique({
      where: { id: fileId },
      include: { contract: { include: { rules: true } } },
    });
    if (!file || file.status !== "reading") return;

    const { contract } = file;
    const isAmendment = file.kind === "amendment";
    const earlierRules = contract.rules.filter((r) => r.fileId !== fileId);
    try {
      const pages = await readPages(file.data);
      const currency = isAmendment
        ? (contract.currency as Currency)
        : (currencyIn(pages.join("\n")) ?? "USD");
      const knownCharges = isAmendment
        ? earlierRules.map(({ charge, name }) => ({ charge, name }))
        : [];

      // The AI call can take a minute, so it happens before the transaction starts.
      const rules = await readRules(pages, knownCharges, currency);
      if (!rules.length) {
        throw new UnreadableFile(
          "No prices were found in this file. Check that it is the contract or its price list.",
        );
      }
      await this.saveReading(file, pages, currency, rules, earlierRules);
    } catch (e) {
      if (!(e instanceof UnreadableFile)) throw e;
      await this.readFailed(fileId, e.message);
    }
  }

  /** Replaces the rules of one file. Everything is saved together, or nothing is. */
  private async saveReading(
    file: ContractFile,
    pages: string[],
    currency: Currency,
    rules: ReadRule[],
    earlierRules: Rule[],
  ) {
    const { id: fileId, contractId } = file;
    const isAmendment = file.kind === "amendment";

    await this.db.$transaction(async (tx) => {
      await tx.rule.deleteMany({ where: { fileId } });

      for (const [position, readRule] of rules.entries()) {
        const rule = isAmendment
          ? requireStartDate(readRule, earlierRules)
          : readRule;
        await tx.rule.create({
          data: {
            contractId,
            fileId,
            position,
            charge: rule.charge,
            name: rule.name,
            sourceQuote: rule.sourceQuote,
            page: rule.page,
            status: rule.status,
            problem: rule.problem,
            terms: json(rule.terms),
            effectiveFrom: rule.effectiveFrom,
            effectiveTo: rule.effectiveTo,
            question: json(rule.question),
          },
        });
        if (isAmendment && rule.status === "ready" && rule.effectiveFrom) {
          await this.endOlderRules(
            tx,
            contractId,
            rule.charge,
            rule.effectiveFrom,
          );
        }
      }

      await tx.contractFile.update({
        where: { id: fileId },
        data: { status: "read", error: null, pages },
      });
      await tx.contract.update({
        where: { id: contractId },
        data: { status: "needs_review", currency },
      });
    });
  }

  /** The old price ends the day before the new one starts. */
  private endOlderRules(
    tx: Prisma.TransactionClient,
    contractId: string,
    charge: string,
    newStart: string,
  ) {
    const startedBefore = {
      OR: [{ effectiveFrom: null }, { effectiveFrom: { lt: newStart } }],
    };
    const stillInForce = {
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: newStart } }],
    };
    return tx.rule.updateMany({
      where: { contractId, charge, AND: [startedBefore, stillInForce] },
      data: { effectiveTo: dayBefore(newStart) },
    });
  }

  /** A change that cannot be read leaves the confirmed contract as it was. */
  async readFailed(fileId: string, error: string) {
    const file = await this.db.contractFile.update({
      where: { id: fileId },
      data: { status: "failed", error },
    });
    await this.db.contract.update({
      where: { id: file.contractId },
      data: { status: file.kind === "amendment" ? "active" : "failed" },
    });
  }

  /** Applies a prepared option, or marks the rule as unclear. No AI is involved, and the answer is kept. */
  async answer(
    userId: string,
    contractId: string,
    ruleId: string,
    choice: number | null,
  ) {
    const rule = await this.ownRule(userId, contractId, ruleId);
    const question = rule.question as Question | null;
    if (!question) throw new BadRequestException("This rule has no question");

    if (choice === null) {
      await this.db.rule.update({
        where: { id: ruleId },
        data: {
          status: "unsupported",
          answer: NOT_SURE,
          terms: Prisma.DbNull,
          problem:
            "You were not sure how to read this clause, so its charges are not checked.",
        },
      });
      return;
    }

    const option = question.options[choice];
    if (!option) throw new BadRequestException("Choose one of the options");

    await this.db.$transaction(async (tx) => {
      await tx.rule.update({
        where: { id: ruleId },
        data: {
          status: "ready",
          answer: option.label,
          problem: null,
          terms: json(option.terms),
          effectiveFrom: option.effectiveFrom,
          effectiveTo: option.effectiveTo,
        },
      });
      if (option.effectiveFrom && rule.file?.kind === "amendment") {
        await this.endOlderRules(
          tx,
          contractId,
          rule.charge,
          option.effectiveFrom,
        );
      }
    });
  }

  async edit(
    userId: string,
    contractId: string,
    ruleId: string,
    input: RuleInput,
  ) {
    const rule = await this.ownRule(userId, contractId, ruleId);
    const priced = await this.priceTyped(contractId, input, ruleId);

    await this.db.$transaction(async (tx) => {
      await tx.rule.update({
        where: { id: ruleId },
        data: {
          name: input.name,
          terms: json(priced.terms),
          effectiveFrom: priced.effectiveFrom,
          effectiveTo: priced.effectiveTo,
          status: "ready",
          problem: null,
          edited: true,
        },
      });
      if (priced.effectiveFrom && rule.file?.kind === "amendment") {
        await this.endOlderRules(
          tx,
          contractId,
          rule.charge,
          priced.effectiveFrom,
        );
      }
    });
  }

  async add(userId: string, contractId: string, input: RuleInput) {
    const contract = await this.get(userId, contractId);
    const priced = await this.priceTyped(contractId, input);

    // A second price for a known service shares its charge key.
    const name = input.name.toLowerCase();
    const sameService = contract.rules.find(
      (rule) => rule.name.toLowerCase() === name,
    );
    const ownKey = `own_${name.replace(/[^a-z0-9]+/g, "_")}`;

    await this.db.rule.create({
      data: {
        contractId,
        position: contract.rules.length,
        charge: sameService?.charge ?? ownKey,
        name: input.name,
        terms: json(priced.terms),
        effectiveFrom: priced.effectiveFrom,
        effectiveTo: priced.effectiveTo,
        sourceQuote: "",
        page: 0,
        status: "ready",
        edited: true,
      },
    });
  }

  async removeRule(userId: string, contractId: string, ruleId: string) {
    await this.ownRule(userId, contractId, ruleId);
    await this.db.rule.delete({ where: { id: ruleId } });
  }

  async confirm(userId: string, id: string) {
    const contract = await this.get(userId, id);
    if (contract.status !== "needs_review") {
      throw new BadRequestException("There is nothing to confirm");
    }

    const open = contract.rules.filter((r) => r.status === "needs_answer");
    if (open.length) {
      const questions =
        open.length === 1 ? "open question" : `${open.length} open questions`;
      throw new BadRequestException(`Answer the ${questions} first`);
    }
    const ready = contract.rules.filter((r) => r.status === "ready");
    if (!ready.length) {
      throw new BadRequestException("At least one rule needs a price");
    }

    await this.db.contract.update({
      where: { id },
      data: { status: "active" },
    });
    await this.db.log(
      userId,
      `Confirmed ${ready.length} rules for ${contract.vendor.name}`,
      `/app/contracts/${id}`,
    );
  }

  private async ownRule(userId: string, contractId: string, id: string) {
    const rule = await this.db.rule.findFirst({
      where: { id, contractId, contract: { userId } },
      include: { file: { select: { kind: true } } },
    });
    if (!rule) throw new NotFoundException("This rule does not exist");
    return rule;
  }

  /** Turns a typed rule into a price, or answers with what is wrong. `ruleId` is the rule being edited. */
  private async priceTyped(
    contractId: string,
    input: RuleInput,
    ruleId?: string,
  ): Promise<PricedTerms> {
    const contract = await this.db.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: {
        currency: true,
        rules: { select: { id: true, charge: true, terms: true } },
      },
    });
    const otherRules = contract.rules.filter((r) => r.id !== ruleId);
    const editedRule = contract.rules.find((r) => r.id === ruleId);

    for (const date of [input.effectiveFrom, input.effectiveTo]) {
      if (date && !isDate(date)) {
        throw new BadRequestException("Enter dates as YYYY-MM-DD");
      }
    }

    try {
      const priced = buildTerms(input, {
        charges: otherRules.map((r) => r.charge),
        currency: contract.currency as Currency,
      });
      keepWeightLimit(priced.terms, editedRule?.terms as Terms | undefined);
      return priced;
    } catch (e) {
      if (e instanceof BadRule) throw new BadRequestException(e.message);
      throw e;
    }
  }
}

function requirePdf(file: Upload | undefined): Upload {
  if (!file) throw new BadRequestException("Choose a PDF to upload");
  if (!file.buffer.subarray(0, 1024).includes("%PDF")) {
    throw new BadRequestException("Contracts must be PDF files");
  }
  return file;
}

/** Without a start date, nobody can say which bills a changed price applies to. */
function requireStartDate(rule: ReadRule, earlierRules: Rule[]): ReadRule {
  const changesOldPrice = earlierRules.some((r) => r.charge === rule.charge);
  if (rule.status !== "ready" || rule.effectiveFrom || !changesOldPrice) {
    return rule;
  }
  return {
    ...rule,
    status: "unsupported",
    problem:
      "This changes an existing price but gives no start date. Edit it and add the date.",
  };
}

/** The form does not show the weight limit of a price, so an edit keeps it. */
function keepWeightLimit(terms: Terms, before: Terms | undefined) {
  if (terms.type === "per_unit" && before?.type === "per_unit") {
    if (before.limit) terms.limit = before.limit;
  }
}
