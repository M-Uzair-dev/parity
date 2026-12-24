import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  formatMoney,
  ruleOn,
  type BILL_COLUMNS,
  type Columns,
  type Currency,
  type ORDER_COLUMNS,
} from "../pricing";
import { Db } from "../db";
import { DisputesService } from "../disputes/disputes.service";
import type { Prisma } from "../generated/prisma/client";
import { fileName, type Upload } from "../http";
import { Queue } from "../queue";
import { checkBill, partIn, priceRules, splitMatch } from "./check";
import { BadFile, csvText, parseBill, parseOrders } from "./csv";
import { labelKey, suggestCharges } from "./matcher";

export type NewBill = {
  contractId: string;
  number: string;
  date: string;
  columns: Columns<typeof BILL_COLUMNS>;
  orderColumns: Columns<typeof ORDER_COLUMNS>;
};
export const FILTERS = ["all", "over", "under", "review", "ok"] as const;
const PAGE = 50;
/** Rules that some warehouses bill on two lines: the first item, and the extra ones. */
const split = (terms: unknown) =>
  (terms as { type?: string } | null | undefined)?.type ===
  "first_plus_additional";
export const REASONS = {
  wrong_price: "Wrong price",
  wrong_quantity: "Wrong quantity",
  duplicate: "Billed twice",
  no_contract_basis: "Not in the contract",
  cannot_check: "Cannot be checked",
};

@Injectable()
export class BillsService {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
    @Inject(DisputesService) private disputes: DisputesService,
  ) {}

  list(userId: string) {
    return this.db.bill.findMany({
      where: { userId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        number: true,
        date: true,
        status: true,
        error: true,
        billed: true,
        overcharged: true,
        needsReview: true,
        vendor: { select: { name: true } },
        contract: { select: { currency: true } },
        dispute: { select: { id: true, status: true, recovered: true } },
      },
    });
  }

  private async own(userId: string, id: string) {
    const bill = await this.db.bill.findFirst({
      where: { id, userId },
      omit: { data: true },
      include: {
        vendor: { include: { labels: true } },
        contract: {
          select: { id: true, status: true, currency: true, rules: true },
        },
        dispute: { select: { id: true, status: true } },
      },
    });
    if (!bill) throw new NotFoundException("This bill does not exist");
    return bill;
  }

  async get(userId: string, id: string) {
    const bill = await this.own(userId, id),
      { rules } = bill.contract;
    const groups = await this.db.finding.groupBy({
      by: ["reason"],
      where: { line: { billId: id } },
      _count: true,
      _sum: { difference: true },
    });
    const [lines, credits, over, labels] = await Promise.all([
      this.db.billLine.count({ where: { billId: id } }),
      this.db.billLine.aggregate({
        where: { billId: id, total: { lt: 0 } },
        _sum: { total: true },
        _count: true,
      }),
      this.db.finding.count({
        where: { line: { billId: id }, difference: { gt: 0 } },
      }),
      bill.status === "needs_labels"
        ? this.unknownLabels(id, bill.vendorId)
        : [],
    ]);
    const services = [
      ...new Map(rules.map((r) => [r.charge, r])).values(),
    ].flatMap(({ charge, name, terms }) => [
      { charge, name },
      ...(split(terms)
        ? [
            { charge: `${charge}#first`, name: `${name}: first item only` },
            { charge: `${charge}#extra`, name: `${name}: extra items only` },
          ]
        : []),
    ]);
    return {
      id,
      number: bill.number,
      date: bill.date,
      status: bill.status,
      error: bill.error,
      fileName: bill.fileName,
      ordersName: bill.ordersName,
      vendor: bill.vendor.name,
      currency: bill.contract.currency,
      contractId: bill.contractId,
      contractReady: bill.contract.status === "active",
      billed: bill.billed,
      overcharged: bill.overcharged,
      undercharged: bill.undercharged,
      needsReview: bill.needsReview,
      lines,
      over,
      credits: { count: credits._count, total: credits._sum.total ?? 0 },
      reasons: groups.map((g) => ({
        reason: g.reason,
        title: REASONS[g.reason],
        count: g._count,
        difference: g._sum.difference,
      })),
      dispute: bill.dispute,
      services,
      labels: labels.map((l) => ({
        ...l,
        suggestion:
          (bill.suggestions as Record<string, string | null>)[l.label] ?? null,
      })),
    };
  }

  async lines(
    userId: string,
    id: string,
    filter: (typeof FILTERS)[number],
    page: number,
    search: string,
  ) {
    const bill = await this.own(userId, id),
      priced = priceRules(bill.contract.rules),
      labels = new Map(bill.vendor.labels.map((l) => [l.label, l.charge]));
    const where: Prisma.BillLineWhereInput = {
      billId: id,
      ...(search && {
        OR: [
          { label: { contains: search, mode: "insensitive" } },
          { orderId: { contains: search, mode: "insensitive" } },
        ],
      }),
      ...({
        all: {},
        over: { finding: { difference: { gt: 0 } } },
        under: { finding: { difference: { lt: 0 } } },
        review: { finding: { difference: null } },
        ok: { finding: null, total: { gte: 0 } },
      }[filter] satisfies Prisma.BillLineWhereInput),
    };
    const [total, rows] = await Promise.all([
      this.db.billLine.count({ where }),
      this.db.billLine.findMany({
        where,
        include: { finding: true },
        orderBy:
          filter === "over"
            ? [{ finding: { difference: "desc" } }, { position: "asc" }]
            : { position: "asc" },
        skip: page * PAGE,
        take: PAGE,
      }),
    ]);
    return {
      total,
      pages: Math.ceil(total / PAGE),
      rows: rows.map(({ finding, ...line }) => {
        const match = labels.get(labelKey(line.label)),
          charge = match && splitMatch(match).charge,
          live =
            charge && line.total >= 0n
              ? ruleOn(priced, charge, line.serviceDate ?? bill.date)
              : null;
        const ruleId =
            finding?.ruleId ??
            (live && typeof live !== "string" ? live.id : null),
          rule =
            bill.contract.rules.find((r) => r.id === ruleId) ??
            bill.contract.rules.find((r) => r.charge === charge);
        return {
          ...line,
          finding: finding && { ...finding, title: REASONS[finding.reason] },
          rule: rule && {
            name: rule.name,
            quote: rule.sourceQuote,
            page: rule.page,
            fileId: rule.fileId,
            terms: rule.terms,
          },
        };
      }),
    };
  }

  async create(
    userId: string,
    input: NewBill,
    file: Upload | undefined,
    ordersFile: Upload | undefined,
    original = file,
  ) {
    if (!file) throw new BadRequestException("Choose the bill to upload");
    const contract = await this.db.contract.findFirst({
      where: { id: input.contractId, userId },
    });
    if (!contract)
      throw new BadRequestException("Choose the contract for this bill");
    if (contract.status !== "active")
      throw new BadRequestException("Confirm the contract rules first");
    let lines, orders;
    try {
      lines = parseBill(
        file.buffer,
        input.columns,
        contract.currency as Currency,
      );
      orders = ordersFile && parseOrders(ordersFile.buffer, input.orderColumns);
    } catch (e) {
      if (e instanceof BadFile) throw new BadRequestException(e.message);
      throw e;
    }

    const bill = await this.db
      .$transaction(
        async (tx) => {
          const made = await tx.bill.create({
            data: {
              userId,
              vendorId: contract.vendorId,
              contractId: contract.id,
              number: input.number,
              date: input.date,
              fileName: fileName(original ?? file),
              data: new Uint8Array((original ?? file).buffer),
              ordersName: ordersFile && fileName(ordersFile),
              billed: BigInt(
                lines.reduce((sum, l) => sum + Math.max(l.total, 0), 0),
              ),
            },
          });
          await tx.billLine.createMany({
            data: lines.map((l, position) => ({
              ...l,
              billId: made.id,
              position: position + 1,
              total: BigInt(l.total),
            })),
          });
          if (orders)
            await tx.order.createMany({
              data: [...orders].map(([orderId, items]) => ({
                billId: made.id,
                orderId,
                items,
              })),
            });
          await tx.vendor.update({
            where: { id: contract.vendorId },
            data: {
              billColumns: input.columns,
              ...(ordersFile && { orderColumns: input.orderColumns }),
            },
          });
          return made;
        },
        { timeout: 30_000 },
      )
      .catch((e) => {
        throw (e as { code?: string }).code === "P2002"
          ? new ConflictException(
              `Bill ${input.number} from this warehouse is already here`,
            )
          : e;
      });
    await this.db.log(
      userId,
      `Uploaded bill ${input.number}`,
      `/app/bills/${bill.id}`,
    );
    await this.proceed(bill.id);
    return { id: bill.id };
  }

  /** Every label on the charges that has no confirmed meaning yet. */
  private async unknownLabels(billId: string, vendorId: string) {
    const [labels, saved] = await Promise.all([
      this.db.billLine.groupBy({
        by: ["label"],
        where: { billId, total: { gte: 0 } },
        _count: true,
        _sum: { total: true },
      }),
      this.db.labelMapping.findMany({
        where: { vendorId },
        select: { label: true },
      }),
    ]);
    const known = new Set(saved.map((s) => s.label)),
      unknown = new Map<
        string,
        { label: string; count: number; total: bigint }
      >();
    for (const l of labels) {
      const key = labelKey(l.label),
        row = unknown.get(key);
      if (known.has(key)) continue;
      if (row) {
        row.count += l._count;
        row.total += l._sum.total ?? 0n;
      } else
        unknown.set(key, {
          label: l.label,
          count: l._count,
          total: l._sum.total ?? 0n,
        });
    }
    return [...unknown.values()].sort((a, b) => Number(b.total - a.total));
  }

  /** Checks the bill if every label is understood, or asks for suggestions first. */
  async proceed(billId: string) {
    const bill = await this.db.bill.findUniqueOrThrow({
      where: { id: billId },
      select: { vendorId: true, contract: { select: { rules: true } } },
    });
    const names = new Map(
        bill.contract.rules.map((r) => [labelKey(r.name), r.charge]),
      ),
      unknown = await this.unknownLabels(billId, bill.vendorId);
    const exact = unknown.filter((l) => names.has(labelKey(l.label)));
    await this.db.labelMapping.createMany({
      data: exact.map((l) => ({
        vendorId: bill.vendorId,
        label: labelKey(l.label),
        charge: names.get(labelKey(l.label))!,
      })),
      skipDuplicates: true,
    });
    if (exact.length === unknown.length) await this.audit(billId);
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
    const labels = await this.unknownLabels(billId, bill.vendorId);
    const rules = new Map(bill.contract.rules.map((r) => [r.charge, r])),
      found = await suggestCharges(
        labels.map((l) => l.label),
        [...rules.values()],
      );
    await this.matched(
      billId,
      Object.fromEntries(
        Object.entries(found).map(([label, charge]) => {
          const part =
            charge && split(rules.get(charge)?.terms)
              ? partIn(label)
              : undefined;
          return [label, part ? `${charge}#${part}` : charge];
        }),
      ),
    );
  }
  /** Without suggestions the user can still choose every match by hand. */
  matched(billId: string, suggestions: Record<string, string | null>) {
    return this.db.bill.update({
      where: { id: billId },
      data: { status: "needs_labels", suggestions },
    });
  }

  async confirmLabels(
    userId: string,
    id: string,
    chosen: Record<string, string | null>,
  ) {
    const bill = await this.own(userId, id),
      charges = new Set(bill.contract.rules.map((r) => r.charge));
    if (bill.status !== "needs_labels")
      throw new BadRequestException(
        "The labels on this bill are already matched",
      );
    const labels = await this.unknownLabels(id, bill.vendorId);
    const data = labels.map(({ label }) => {
      const charge = chosen[label];
      if (
        charge === undefined ||
        (charge !== null && !charges.has(splitMatch(charge).charge))
      )
        throw new BadRequestException(`Choose what "${label}" means`);
      return { vendorId: bill.vendorId, label: labelKey(label), charge };
    });
    await this.db.labelMapping.createMany({ data, skipDuplicates: true });
    await this.audit(id);
  }

  async recheck(userId: string, id: string) {
    const bill = await this.own(userId, id);
    if (bill.dispute)
      throw new BadRequestException(
        "This bill already has a dispute, so its findings are kept as they are",
      );
    if (bill.contract.status !== "active")
      throw new BadRequestException("Confirm the contract rules first");
    await this.db.bill.update({ where: { id }, data: { status: "checking" } });
    await this.proceed(id);
  }

  /** Forgets how this bill's labels were matched, so they can be chosen again. */
  async rematch(userId: string, id: string) {
    const bill = await this.own(userId, id);
    if (bill.dispute)
      throw new BadRequestException(
        "This bill already has a dispute, so its findings are kept as they are",
      );
    const saved = new Map(bill.vendor.labels.map((l) => [l.label, l.charge])),
      labels = await this.db.billLine.groupBy({
        by: ["label"],
        where: { billId: id, total: { gte: 0 } },
      });
    await this.db.$transaction([
      this.db.labelMapping.deleteMany({
        where: {
          vendorId: bill.vendorId,
          label: { in: labels.map((l) => labelKey(l.label)) },
        },
      }),
      this.db.bill.update({
        where: { id },
        data: {
          status: "needs_labels",
          suggestions: Object.fromEntries(
            labels.map((l) => [l.label, saved.get(labelKey(l.label)) ?? null]),
          ),
        },
      }),
    ]);
  }

  /** The check itself: code only. */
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
    const orders = bill.ordersName
      ? new Map(bill.orders.map((o) => [o.orderId, o.items]))
      : null;
    const result = checkBill(
      bill.lines,
      bill.contract.rules,
      new Map(bill.vendor.labels.map((l) => [l.label, l.charge])),
      orders,
      bill.date,
      bill.contract.currency as Currency,
    );
    await this.db.$transaction([
      this.db.finding.deleteMany({ where: { line: { billId } } }),
      this.db.finding.createMany({
        data: result.findings.map((f) => ({
          lineId: f.lineId,
          ruleId: f.ruleId,
          reason: f.reason,
          expected: f.expectedAmount,
          difference: f.difference,
          calculation: f.calculation,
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
    await this.db.log(
      bill.userId,
      result.overcharged
        ? `Found ${formatMoney(result.overcharged, bill.contract.currency as Currency)} overcharged on bill ${bill.number}`
        : `Checked bill ${bill.number}: no overcharges`,
      `/app/bills/${billId}`,
    );
    await this.disputes.lookForCredits(billId);
  }

  async remove(userId: string, id: string) {
    const bill = await this.own(userId, id);
    await this.db.bill.delete({ where: { id } });
    await this.db.log(userId, `Deleted bill ${bill.number}`);
  }

  async exclude(
    userId: string,
    id: string,
    findingIds: string[],
    excluded: boolean,
  ) {
    await this.own(userId, id);
    await this.db.finding.updateMany({
      where: { id: { in: findingIds }, line: { billId: id } },
      data: { excluded },
    });
  }

  async original(userId: string, id: string) {
    const bill = await this.db.bill.findFirst({
      where: { id, userId },
      select: { data: true, fileName: true },
    });
    if (!bill) throw new NotFoundException("This bill does not exist");
    return bill;
  }

  /** Everything the vendor needs to check each claim. */
  async evidence(userId: string, id: string) {
    const bill = await this.own(userId, id),
      rules = new Map(bill.contract.rules.map((r) => [r.id, r]));
    const lines = await this.db.billLine.findMany({
      where: {
        billId: id,
        finding: {
          excluded: false,
          OR: [{ difference: { gt: 0 } }, { reason: "no_contract_basis" }],
        },
      },
      include: { finding: true },
      orderBy: { position: "asc" },
    });
    const amount = (m: bigint | null) =>
      m === null ? null : (Number(m) / 10_000).toFixed(2);
    return {
      name: `evidence-${bill.number.replace(/[^\w-]+/g, "-")}.csv`,
      text: csvText([
        [
          "Line",
          "Description",
          "Order",
          "Date",
          "Quantity billed",
          `Billed (${bill.contract.currency})`,
          `Agreed (${bill.contract.currency})`,
          `Difference (${bill.contract.currency})`,
          "Reason",
          "How it was worked out",
          "Contract page",
          "Clause",
        ],
        ...lines.map((l) => {
          const f = l.finding!,
            rule = f.ruleId ? rules.get(f.ruleId) : undefined;
          return [
            l.position,
            l.label,
            l.orderId,
            l.serviceDate,
            l.quantity,
            amount(l.total),
            amount(f.expected),
            amount(f.difference),
            REASONS[f.reason],
            f.calculation,
            rule?.page || null,
            rule?.sourceQuote ?? null,
          ];
        }),
      ]),
    };
  }
}
