import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { currencyIn, type Currency, type Terms } from "../pricing";
import { Db } from "../db";
import { Prisma } from "../generated/prisma/client";
import { fileName, type Upload } from "../http";
import { Queue } from "../queue";
import { readPages, UnreadableFile } from "./pdf";
import { readRules } from "./reader";
import {
  BadRule,
  buildTerms,
  isDate,
  type Built,
  type Question,
} from "./rule-form";

export const NOT_SURE = "Not sure";
const text = z.string().trim().max(40).nullable().default(null);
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
  price: text,
  additionalPrice: text,
  unit: text,
  percent: text,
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
  effectiveFrom: text,
  effectiveTo: text,
});

const dayBefore = (date: string) =>
  new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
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

  private pdf(file: Upload | undefined): Upload {
    if (!file) throw new BadRequestException("Choose a PDF to upload");
    if (!file.buffer.subarray(0, 1024).includes("%PDF"))
      throw new BadRequestException("Contracts must be PDF files");
    return file;
  }

  async create(userId: string, vendorName: string, upload: Upload | undefined) {
    const file = this.pdf(upload);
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
            name: fileName(file),
            data: new Uint8Array(file.buffer),
          },
        },
      },
      include: { files: { select: { id: true } } },
    });
    await this.queue.add("read", contract.files[0]!.id, {
      fileId: contract.files[0]!.id,
    });
    await this.db.log(
      userId,
      `Uploaded the ${vendorName} contract`,
      `/app/contracts/${contract.id}`,
    );
    return { id: contract.id };
  }

  async amend(userId: string, id: string, upload: Upload | undefined) {
    const contract = await this.get(userId, id),
      file = this.pdf(upload);
    if (contract.status !== "active")
      throw new BadRequestException(
        "Confirm the current rules before adding a change",
      );
    const added = await this.db.contractFile.create({
      data: {
        contractId: id,
        kind: "amendment",
        name: fileName(file),
        data: new Uint8Array(file.buffer),
      },
    });
    await this.db.contract.update({
      where: { id },
      data: { status: "reading" },
    });
    await this.queue.add("read", added.id, { fileId: added.id });
    await this.db.log(
      userId,
      `Added a change to the ${contract.vendor.name} contract`,
      `/app/contracts/${id}`,
    );
    return { id };
  }

  async retry(userId: string, id: string) {
    const contract = await this.get(userId, id),
      file = contract.files.findLast((f) => f.status === "failed");
    if (!file) throw new BadRequestException("There is nothing to read again");
    await this.db.contractFile.update({
      where: { id: file.id },
      data: { status: "reading", error: null },
    });
    await this.db.contract.update({
      where: { id },
      data: { status: "reading" },
    });
    await this.queue.add("read", file.id, { fileId: file.id });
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
    try {
      const pages = await readPages(file.data);
      const currency =
        file.kind === "base"
          ? (currencyIn(pages.join("\n")) ?? "USD")
          : (contract.currency as Currency);
      const old = contract.rules.filter((r) => r.fileId !== fileId);
      const rules = await readRules(
        pages,
        file.kind === "amendment"
          ? old.map((r) => ({ charge: r.charge, name: r.name }))
          : [],
        currency,
      );
      if (!rules.length)
        throw new UnreadableFile(
          "No prices were found in this file. Check that it is the contract or its price list.",
        );
      await this.db.$transaction(async (tx) => {
        await tx.rule.deleteMany({ where: { fileId } });
        for (const [position, r] of rules.entries()) {
          const undated =
            file.kind === "amendment" &&
            r.status === "ready" &&
            !r.effectiveFrom &&
            old.some((o) => o.charge === r.charge);
          await tx.rule.create({
            data: {
              contractId: contract.id,
              fileId,
              position,
              charge: r.charge,
              name: r.name,
              sourceQuote: r.sourceQuote,
              page: r.page,
              status: undated ? "unsupported" : r.status,
              problem: undated
                ? "This changes an existing price but gives no start date. Edit it and add the date."
                : r.problem,
              terms: json(r.terms),
              effectiveFrom: r.effectiveFrom,
              effectiveTo: r.effectiveTo,
              question: json(r.question),
            },
          });
          if (
            file.kind === "amendment" &&
            r.status === "ready" &&
            r.effectiveFrom
          )
            await this.endOlder(tx, contract.id, r.charge, r.effectiveFrom);
        }
        await tx.contractFile.update({
          where: { id: fileId },
          data: { status: "read", error: null, pages },
        });
        await tx.contract.update({
          where: { id: contract.id },
          data: { status: "needs_review", currency },
        });
      });
    } catch (e) {
      if (!(e instanceof UnreadableFile)) throw e;
      await this.readFailed(fileId, e.message);
    }
  }

  /** The old price ends the day before the new one starts. */
  private endOlder(
    tx: Prisma.TransactionClient,
    contractId: string,
    charge: string,
    from: string,
  ) {
    return tx.rule.updateMany({
      where: {
        contractId,
        charge,
        AND: [
          { OR: [{ effectiveFrom: null }, { effectiveFrom: { lt: from } }] },
          { OR: [{ effectiveTo: null }, { effectiveTo: { gte: from } }] },
        ],
      },
      data: { effectiveTo: dayBefore(from) },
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

  private async rule(userId: string, contractId: string, id: string) {
    const rule = await this.db.rule.findFirst({
      where: { id, contractId, contract: { userId } },
      include: { file: { select: { kind: true } } },
    });
    if (!rule) throw new NotFoundException("This rule does not exist");
    return rule;
  }

  /** Applies a prepared option. No AI is involved, and the answer is kept. */
  async answer(
    userId: string,
    contractId: string,
    ruleId: string,
    choice: number | null,
  ) {
    const rule = await this.rule(userId, contractId, ruleId),
      question = rule.question as Question | null;
    if (!question) throw new BadRequestException("This rule has no question");
    const option = choice === null ? null : question.options[choice];
    if (choice !== null && !option)
      throw new BadRequestException("Choose one of the options");
    await this.db.$transaction(async (tx) => {
      await tx.rule.update({
        where: { id: ruleId },
        data: option
          ? {
              status: "ready",
              answer: option.label,
              problem: null,
              terms: json(option.terms),
              effectiveFrom: option.effectiveFrom,
              effectiveTo: option.effectiveTo,
            }
          : {
              status: "unsupported",
              answer: NOT_SURE,
              terms: Prisma.DbNull,
              problem:
                "You were not sure how to read this clause, so its charges are not checked.",
            },
      });
      if (option?.effectiveFrom && rule.file?.kind === "amendment")
        await this.endOlder(tx, contractId, rule.charge, option.effectiveFrom);
    });
  }

  private async typed(
    contractId: string,
    input: z.infer<typeof RuleInput>,
    self?: string,
  ): Promise<Built> {
    const { currency, rules } = await this.db.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: {
        currency: true,
        rules: { select: { id: true, charge: true, terms: true } },
      },
    });
    const others = rules.filter((r) => r.id !== self),
      before = rules.find((r) => r.id === self)?.terms as
        Terms | null | undefined;
    for (const d of [input.effectiveFrom, input.effectiveTo])
      if (d && !isDate(d))
        throw new BadRequestException("Enter dates as YYYY-MM-DD");
    try {
      const built = buildTerms(
        {
          ...input,
          effectiveFrom: input.effectiveFrom || null,
          effectiveTo: input.effectiveTo || null,
        },
        others.map((o) => o.charge),
        currency as Currency,
      );
      // the form does not show the weight limit, so an edit keeps it
      if (
        built.terms.type === "per_unit" &&
        before?.type === "per_unit" &&
        before.limit
      )
        built.terms.limit = before.limit;
      return built;
    } catch (e) {
      if (e instanceof BadRule) throw new BadRequestException(e.message);
      throw e;
    }
  }

  async edit(
    userId: string,
    contractId: string,
    ruleId: string,
    input: z.infer<typeof RuleInput>,
  ) {
    const rule = await this.rule(userId, contractId, ruleId),
      built = await this.typed(contractId, input, ruleId);
    await this.db.$transaction(async (tx) => {
      await tx.rule.update({
        where: { id: ruleId },
        data: {
          ...built,
          terms: json(built.terms),
          name: input.name,
          status: "ready",
          problem: null,
          edited: true,
        },
      });
      if (built.effectiveFrom && rule.file?.kind === "amendment")
        await this.endOlder(tx, contractId, rule.charge, built.effectiveFrom);
    });
  }

  async add(
    userId: string,
    contractId: string,
    input: z.infer<typeof RuleInput>,
  ) {
    const contract = await this.get(userId, contractId),
      built = await this.typed(contractId, input);
    const same = contract.rules.find(
      (r) => r.name.toLowerCase() === input.name.toLowerCase(),
    );
    await this.db.rule.create({
      data: {
        contractId,
        position: contract.rules.length,
        charge:
          same?.charge ??
          `own_${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
        name: input.name,
        ...built,
        terms: json(built.terms),
        sourceQuote: "",
        page: 0,
        status: "ready",
        edited: true,
      },
    });
  }

  async removeRule(userId: string, contractId: string, ruleId: string) {
    await this.rule(userId, contractId, ruleId);
    await this.db.rule.delete({ where: { id: ruleId } });
  }

  async confirm(userId: string, id: string) {
    const contract = await this.get(userId, id);
    if (contract.status !== "needs_review")
      throw new BadRequestException("There is nothing to confirm");
    const open = contract.rules.filter(
      (r) => r.status === "needs_answer",
    ).length;
    if (open)
      throw new BadRequestException(
        `Answer the ${open === 1 ? "open question" : `${open} open questions`} first`,
      );
    if (!contract.rules.some((r) => r.status === "ready"))
      throw new BadRequestException("At least one rule needs a price");
    await this.db.contract.update({
      where: { id },
      data: { status: "active" },
    });
    await this.db.log(
      userId,
      `Confirmed ${contract.rules.filter((r) => r.status === "ready").length} rules for ${contract.vendor.name}`,
      `/app/contracts/${id}`,
    );
  }
}
