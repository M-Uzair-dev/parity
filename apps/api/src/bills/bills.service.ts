import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from "@nestjs/common";
import { Db } from "../db";
import { DisputeRunner } from "../disputes/dispute-runner.service";
import type { Contract } from "../generated/prisma/client";
import { fileName, isDuplicate, type Upload } from "../http";
import {
  formatMoney,
  type BILL_COLUMNS,
  type Columns,
  type Currency,
  type ORDER_COLUMNS,
} from "../pricing";
import { Queue } from "../queue";
import { findBill, findUnknownLabels } from "./bill-queries";
import { checkBill, hasTwoParts, partIn, splitMatch } from "./check";
import { BadFile, parseBill, parseOrders, type ParsedLine } from "./csv";
import { labelKey, suggestCharges } from "./matcher";

type NewBill = {
  contractId: string;
  number: string;
  date: string;
  columns: Columns<typeof BILL_COLUMNS>;
  orderColumns: Columns<typeof ORDER_COLUMNS>;
};
type BillFiles = {
  bill?: Upload;
  orders?: Upload;
  /** The Excel file that `bill` was made from, if there was one. */
  original?: Upload;
};
type ReadFiles = { lines: ParsedLine[]; orders?: Map<string, number> };

/** Uploads bills, learns what their labels mean and checks them. */
@Injectable()
export class BillsService {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
    @Inject(DisputeRunner) private disputes: DisputeRunner,
  ) {}

  async create(userId: string, input: NewBill, files: BillFiles) {
    if (!files.bill) throw new BadRequestException("Choose the bill to upload");

    const contract = await this.db.contract.findFirst({
      where: { id: input.contractId, userId },
    });
    if (!contract) {
      throw new BadRequestException("Choose the contract for this bill");
    }
    if (contract.status !== "active") {
      throw new BadRequestException("Confirm the contract rules first");
    }

    const read = readFiles(files.bill, files.orders, input, contract);
    const original = files.original ?? files.bill;
    const id = await this.save(input, contract, read, original, files.orders);
    await this.db.log(
      userId,
      `Uploaded bill ${input.number}`,
      `/app/bills/${id}`,
    );
    await this.proceed(id);
    return { id };
  }

  /** Saves the bill with its lines and orders, all together or not at all. */
  private async save(
    input: NewBill,
    contract: Contract,
    { lines, orders }: ReadFiles,
    original: Upload,
    ordersFile: Upload | undefined,
  ): Promise<string> {
    const { userId, vendorId, id: contractId } = contract;
    const charges = lines.filter((line) => line.total > 0);
    const billed = charges.reduce((sum, line) => sum + line.total, 0);

    try {
      return await this.db.$transaction(
        async (tx) => {
          const { id: billId } = await tx.bill.create({
            data: {
              userId,
              vendorId,
              contractId,
              number: input.number,
              date: input.date,
              fileName: fileName(original),
              data: new Uint8Array(original.buffer),
              ordersName: ordersFile && fileName(ordersFile),
              billed: BigInt(billed),
            },
          });
          await tx.billLine.createMany({
            data: lines.map((line, i) => ({
              ...line,
              billId,
              position: i + 1,
              total: BigInt(line.total),
            })),
          });
          if (orders) {
            await tx.order.createMany({
              data: [...orders].map(([orderId, items]) => ({
                billId,
                orderId,
                items,
              })),
            });
          }
          // The next bill of this warehouse most likely has the same columns.
          await tx.vendor.update({
            where: { id: vendorId },
            data: {
              billColumns: input.columns,
              ...(orders && { orderColumns: input.orderColumns }),
            },
          });
          return billId;
        },
        { timeout: 30_000 },
      );
    } catch (e) {
      if (!isDuplicate(e)) throw e;
      throw new ConflictException(
        `Bill ${input.number} from this warehouse is already here`,
      );
    }
  }

  /** Checks the bill if every label is understood, or asks for suggestions first. */
  async proceed(billId: string) {
    const { vendorId, contract } = await this.db.bill.findUniqueOrThrow({
      where: { id: billId },
      select: { vendorId: true, contract: { select: { rules: true } } },
    });
    const unknown = await findUnknownLabels(this.db, billId, vendorId);

    // A label that is exactly the name of a service needs no question.
    const chargeByName = new Map(
      contract.rules.map((rule) => [labelKey(rule.name), rule.charge]),
    );
    const understood = unknown.flatMap(({ label }) => {
      const key = labelKey(label);
      const charge = chargeByName.get(key);
      return charge ? [{ vendorId, label: key, charge }] : [];
    });
    await this.db.labelMapping.createMany({
      data: understood,
      skipDuplicates: true,
    });

    if (understood.length === unknown.length) await this.audit(billId);
    else await this.queue.add("match", billId, { billId });
  }

  /** Job: suggests a meaning for each new label. */
  async match(billId: string) {
    const bill = await this.db.bill.findUnique({
      where: { id: billId },
      select: {
        status: true,
        vendorId: true,
        contract: { select: { rules: true } },
      },
    });
    if (bill?.status !== "checking") return;

    const labels = await findUnknownLabels(this.db, billId, bill.vendorId);
    const rules = new Map(bill.contract.rules.map((r) => [r.charge, r]));
    const suggestions = await suggestCharges(
      labels.map(({ label }) => label),
      [...rules.values()],
    );

    // "Pick, additional item" is only one part of a rule with a first and an extra price.
    for (const [label, charge] of Object.entries(suggestions)) {
      const part = partIn(label);
      if (charge && part && hasTwoParts(rules.get(charge)?.terms)) {
        suggestions[label] = `${charge}#${part}`;
      }
    }
    await this.saveSuggestions(billId, suggestions);
  }

  /** Asks the user to confirm. Without suggestions they can still choose every match by hand. */
  async saveSuggestions(
    billId: string,
    suggestions: Record<string, string | null>,
  ) {
    await this.db.bill.update({
      where: { id: billId },
      data: { status: "needs_labels", suggestions },
    });
  }

  /** Saves what each label means, so it is never asked again, and checks the bill. */
  async confirmLabels(
    userId: string,
    id: string,
    chosen: Record<string, string | null>,
  ) {
    const bill = await findBill(this.db, userId, id);
    if (bill.status !== "needs_labels") {
      throw new BadRequestException(
        "The labels on this bill are already matched",
      );
    }

    const charges = new Set(bill.contract.rules.map((rule) => rule.charge));
    const isAnswer = (
      charge: string | null | undefined,
    ): charge is string | null =>
      charge === null ||
      (charge !== undefined && charges.has(splitMatch(charge).charge));

    const labels = await findUnknownLabels(this.db, id, bill.vendorId);
    const mappings = labels.map(({ label }) => {
      const charge = chosen[label];
      if (!isAnswer(charge)) {
        throw new BadRequestException(`Choose what "${label}" means`);
      }
      return { vendorId: bill.vendorId, label: labelKey(label), charge };
    });
    await this.db.labelMapping.createMany({
      data: mappings,
      skipDuplicates: true,
    });
    await this.audit(id);
  }

  /** Checks the bill again, for example after a rule was edited. */
  async recheck(userId: string, id: string) {
    const bill = await findBill(this.db, userId, id);
    requireNoDispute(bill);
    if (bill.contract.status !== "active") {
      throw new BadRequestException("Confirm the contract rules first");
    }
    await this.db.bill.update({ where: { id }, data: { status: "checking" } });
    await this.proceed(id);
  }

  /** Forgets how this bill's labels were matched, so they can be chosen again. */
  async rematch(userId: string, id: string) {
    const bill = await findBill(this.db, userId, id);
    requireNoDispute(bill);

    const lines = await this.db.billLine.groupBy({
      by: ["label"],
      where: { billId: id, total: { gte: 0 } },
    });
    const labels = lines.map((line) => line.label);
    // The old answers become the suggestions.
    const saved = new Map(
      bill.vendor.labels.map(({ label, charge }) => [label, charge]),
    );
    const suggestions = Object.fromEntries(
      labels.map((label) => [label, saved.get(labelKey(label)) ?? null]),
    );

    await this.db.$transaction([
      this.db.labelMapping.deleteMany({
        where: {
          vendorId: bill.vendorId,
          label: { in: labels.map(labelKey) },
        },
      }),
      this.db.bill.update({
        where: { id },
        data: { status: "needs_labels", suggestions },
      }),
    ]);
  }

  /** The check itself: code only, no AI. */
  private async audit(billId: string) {
    const bill = await this.db.bill.findUniqueOrThrow({
      where: { id: billId },
      omit: { data: true },
      include: {
        lines: { orderBy: { position: "asc" } },
        orders: true,
        vendor: { include: { labels: true } },
        contract: { include: { rules: true } },
      },
    });
    const currency = bill.contract.currency as Currency;
    const orders = new Map(bill.orders.map((o) => [o.orderId, o.items]));

    const result = checkBill({
      lines: bill.lines,
      rules: bill.contract.rules,
      labels: new Map(bill.vendor.labels.map((l) => [l.label, l.charge])),
      orders: bill.ordersName ? orders : null,
      date: bill.date,
      currency,
    });

    await this.db.$transaction([
      this.db.finding.deleteMany({ where: { line: { billId } } }),
      this.db.finding.createMany({
        data: result.findings.map((finding) => ({
          lineId: finding.lineId,
          ruleId: finding.ruleId,
          reason: finding.reason,
          expected: finding.expectedAmount,
          difference: finding.difference,
          calculation: finding.calculation,
        })),
      }),
      this.db.bill.update({
        where: { id: billId },
        data: {
          status: "ready",
          error: null,
          overcharged: result.overcharged,
          undercharged: result.undercharged,
          needsReview: result.needsReview,
        },
      }),
    ]);

    const news = result.overcharged
      ? `Found ${formatMoney(result.overcharged, currency)} overcharged on bill ${bill.number}`
      : `Checked bill ${bill.number}: no overcharges`;
    await this.db.log(bill.userId, news, `/app/bills/${billId}`);
    await this.disputes.lookForCredits(billId);
  }

  async remove(userId: string, id: string) {
    const bill = await findBill(this.db, userId, id);
    await this.db.bill.delete({ where: { id } });
    await this.db.log(userId, `Deleted bill ${bill.number}`);
  }

  /** Leaves findings out of a claim, or puts them back. */
  async exclude(
    userId: string,
    id: string,
    findingIds: string[],
    excluded: boolean,
  ) {
    await findBill(this.db, userId, id);
    await this.db.finding.updateMany({
      where: { id: { in: findingIds }, line: { billId: id } },
      data: { excluded },
    });
  }
}

/** Reads both files, or answers with the first problem in them. */
function readFiles(
  bill: Upload,
  orders: Upload | undefined,
  input: NewBill,
  contract: Contract,
): ReadFiles {
  try {
    const currency = contract.currency as Currency;
    return {
      lines: parseBill(bill.buffer, input.columns, currency),
      orders: orders && parseOrders(orders.buffer, input.orderColumns),
    };
  } catch (e) {
    if (e instanceof BadFile) throw new BadRequestException(e.message);
    throw e;
  }
}

/** The emails of a dispute are based on the findings, so those may not change any more. */
function requireNoDispute(bill: { dispute: unknown }) {
  if (bill.dispute) {
    throw new BadRequestException(
      "This bill already has a dispute, so its findings are kept as they are",
    );
  }
}
