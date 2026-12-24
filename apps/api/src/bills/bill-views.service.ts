import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Db } from "../db";
import { DISPUTABLE } from "../disputes/facts";
import type { Prisma, Rule } from "../generated/prisma/client";
import { ruleOn } from "../pricing";
import { findBill, findUnknownLabels } from "./bill-queries";
import { hasTwoParts, splitMatch, usableRules } from "./check";
import { csvText } from "./csv";
import { labelKey } from "./matcher";

export const FILTERS = ["all", "over", "under", "review", "ok"] as const;
type Filter = (typeof FILTERS)[number];

const PAGE_SIZE = 50;

const REASONS = {
  wrong_price: "Wrong price",
  wrong_quantity: "Wrong quantity",
  duplicate: "Billed twice",
  no_contract_basis: "Not in the contract",
  cannot_check: "Cannot be checked",
};

const MATCHES_FILTER: Record<Filter, Prisma.BillLineWhereInput> = {
  all: {},
  over: { finding: { difference: { gt: 0 } } },
  under: { finding: { difference: { lt: 0 } } },
  review: { finding: { difference: null } },
  ok: { finding: null, total: { gte: 0 } },
};

/** Everything the website shows about bills. Nothing here changes a record. */
@Injectable()
export class BillViewsService {
  constructor(@Inject(Db) private db: Db) {}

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

  async get(userId: string, id: string) {
    const bill = await findBill(this.db, userId, id);
    const [reasons, lines, credits, over, labels] = await Promise.all([
      this.findingsByReason(id),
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
        ? findUnknownLabels(this.db, id, bill.vendorId)
        : [],
    ]);
    const suggestions = bill.suggestions as Record<string, string | null>;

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
      reasons,
      dispute: bill.dispute,
      services: servicesToChoose(bill.contract.rules),
      labels: labels.map((label) => ({
        ...label,
        suggestion: suggestions[label.label] ?? null,
      })),
    };
  }

  private async findingsByReason(billId: string) {
    const groups = await this.db.finding.groupBy({
      by: ["reason"],
      where: { line: { billId } },
      _count: true,
      _sum: { difference: true },
    });
    return groups.map((group) => ({
      reason: group.reason,
      title: REASONS[group.reason],
      count: group._count,
      difference: group._sum.difference,
    }));
  }

  /** One page of lines, each with its finding and the clause behind it. */
  async lines(
    userId: string,
    id: string,
    filter: Filter,
    page: number,
    search: string,
  ) {
    const bill = await findBill(this.db, userId, id);
    const where: Prisma.BillLineWhereInput = {
      billId: id,
      ...MATCHES_FILTER[filter],
    };
    if (search) {
      where.OR = [
        { label: { contains: search, mode: "insensitive" } },
        { orderId: { contains: search, mode: "insensitive" } },
      ];
    }

    const biggestFirst = { finding: { difference: "desc" as const } };
    const asOnTheBill = { position: "asc" as const };
    const [total, lines] = await Promise.all([
      this.db.billLine.count({ where }),
      this.db.billLine.findMany({
        where,
        include: { finding: true },
        orderBy: filter === "over" ? [biggestFirst, asOnTheBill] : asOnTheBill,
        skip: page * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);

    const { rules } = bill.contract;
    const pricedRules = usableRules(rules);
    const charges = new Map(
      bill.vendor.labels.map(({ label, charge }) => [label, charge]),
    );

    /** The rule that priced this line, or any rule about the same service. */
    const ruleFor = (line: (typeof lines)[number]): Rule | undefined => {
      const match = charges.get(labelKey(line.label));
      const charge = match ? splitMatch(match).charge : undefined;

      let ruleId = line.finding?.ruleId;
      if (!ruleId && charge && line.total >= 0n) {
        const date = line.serviceDate ?? bill.date;
        const inForce = ruleOn(pricedRules, charge, date);
        if (inForce && typeof inForce !== "string") ruleId = inForce.id;
      }
      return (
        rules.find((rule) => rule.id === ruleId) ??
        rules.find((rule) => rule.charge === charge)
      );
    };

    return {
      total,
      pages: Math.ceil(total / PAGE_SIZE),
      rows: lines.map((line) => {
        const { finding } = line;
        const rule = ruleFor(line);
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

  /** The file as it was uploaded. */
  async original(userId: string, id: string) {
    const bill = await this.db.bill.findFirst({
      where: { id, userId },
      select: { data: true, fileName: true },
    });
    if (!bill) throw new NotFoundException("This bill does not exist");
    return bill;
  }

  /** A CSV file with everything the vendor needs to check each claim. */
  async evidence(userId: string, id: string) {
    const bill = await findBill(this.db, userId, id);
    const lines = await this.db.billLine.findMany({
      where: {
        billId: id,
        finding: { excluded: false, ...DISPUTABLE },
      },
      include: { finding: true },
      orderBy: { position: "asc" },
    });

    const { currency, rules } = bill.contract;
    const header = [
      "Line",
      "Description",
      "Order",
      "Date",
      "Quantity billed",
      `Billed (${currency})`,
      `Agreed (${currency})`,
      `Difference (${currency})`,
      "Reason",
      "How it was worked out",
      "Contract page",
      "Clause",
    ];
    const rows = lines.map((line) => {
      const finding = line.finding!;
      const rule = rules.find((r) => r.id === finding.ruleId);
      return [
        line.position,
        line.label,
        line.orderId,
        line.serviceDate,
        line.quantity,
        plainAmount(line.total),
        plainAmount(finding.expected),
        plainAmount(finding.difference),
        REASONS[finding.reason],
        finding.calculation,
        rule?.page || null,
        rule?.sourceQuote ?? null,
      ];
    });

    const safeNumber = bill.number.replace(/[^\w-]+/g, "-");
    return {
      name: `evidence-${safeNumber}.csv`,
      text: csvText([header, ...rows]),
    };
  }
}

/** The services a label can be matched to. */
function servicesToChoose(rules: Rule[]) {
  // One service can have several rules, for example after a price change. The last one is used.
  const byCharge = new Map(rules.map((rule) => [rule.charge, rule]));

  const services: { charge: string; name: string }[] = [];
  for (const { charge, name, terms } of byCharge.values()) {
    services.push({ charge, name });
    if (!hasTwoParts(terms)) continue;
    services.push(
      { charge: `${charge}#first`, name: `${name}: first item only` },
      { charge: `${charge}#extra`, name: `${name}: extra items only` },
    );
  }
  return services;
}

/** An amount without a currency sign, so a spreadsheet can calculate with it. */
const plainAmount = (money: bigint | null) =>
  money === null ? null : (Number(money) / 10_000).toFixed(2);
