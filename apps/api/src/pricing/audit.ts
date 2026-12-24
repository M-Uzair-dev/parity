import { formatMoney, roundToCents, type Currency, type Money } from "./money";
import {
  explainPrice,
  partRule,
  priceFor,
  priceTiers,
  ruleOn,
  type Part,
  type Rule,
} from "./rules";

export type BillLine = {
  lineId: string;
  label: string;
  charge: string;
  /** Set when the line covers only the first item of an order, or only the extra ones. */
  part?: Part;
  orderId?: string;
  /** YYYY-MM-DD. Decides which version of a price applies. */
  serviceDate?: string;
  billedQuantity: number;
  /** What the order data shows, or null when it is missing. */
  actualQuantity: number | null;
  billedTotal: Money;
};

export type Reason =
  | "wrong_price"
  | "wrong_quantity"
  | "duplicate"
  | "no_contract_basis"
  | "cannot_check";

export type Finding = {
  lineId: string;
  ruleId: string | null;
  reason: Reason;
  expectedAmount: Money | null;
  billedAmount: Money;
  /** Positive means overcharged, negative means undercharged, null means it needs a person. */
  difference: Money | null;
  calculation: string;
};

export type Audit = {
  findings: Finding[];
  overcharged: Money;
  undercharged: Money;
  needsReview: number;
};
export type AuditOptions = {
  /** Used for lines without a date of their own. */
  date?: string;
  /** Charges whose clause is still unclear, with the reason. They are never priced. */
  unclear?: Record<string, string>;
  currency?: Currency;
};

/** Line prices first, then monthly tiers, then percentages, then minimums: each step needs the one before. */
export function auditLines(
  lines: BillLine[],
  rules: Rule[],
  { date, unclear = {}, currency }: AuditOptions = {},
): Audit {
  const shown = (money: Money) => formatMoney(money, currency);
  const found = new Map<string, Finding>();
  /** What each line should cost. null: unknown, so nothing may be calculated from it. */
  const expected = new Map<string, Money | null>();
  const later: { line: BillLine; rule: Rule }[] = [];
  const seen = new Set<string>();

  const review = (
    line: BillLine,
    reason: Reason,
    calculation: string,
    ruleId: string | null = null,
  ) => {
    expected.set(line.lineId, reason === "no_contract_basis" ? 0 : null);
    found.set(line.lineId, {
      lineId: line.lineId,
      ruleId,
      reason,
      expectedAmount: null,
      billedAmount: line.billedTotal,
      difference: null,
      calculation,
    });
  };
  const settle = (
    line: BillLine,
    rule: Rule,
    price: Money,
    calculation: string,
    reason?: Reason,
  ) => {
    const amount = roundToCents(price),
      difference = line.billedTotal - amount;
    expected.set(line.lineId, amount);
    if (difference === 0) return;
    found.set(line.lineId, {
      lineId: line.lineId,
      ruleId: rule.id,
      expectedAmount: amount,
      billedAmount: line.billedTotal,
      difference,
      calculation,
      reason:
        reason ??
        (line.billedQuantity === line.actualQuantity
          ? "wrong_price"
          : "wrong_quantity"),
    });
  };

  for (const line of lines) {
    const problem = unclear[line.charge];
    if (problem) {
      review(line, "cannot_check", problem);
      continue;
    }
    const inForce = ruleOn(
      rules,
      line.charge,
      line.serviceDate ?? date ?? null,
    );
    if (inForce === null) {
      review(
        line,
        "no_contract_basis",
        "No rule in the contract covers this charge",
      );
      continue;
    }
    if (inForce === "not_in_force") {
      review(
        line,
        "cannot_check",
        "The contract has no price for this charge on that date",
      );
      continue;
    }
    if (inForce === "conflict") {
      review(
        line,
        "cannot_check",
        "The contract gives two prices for this charge on that date",
      );
      continue;
    }
    const rule = partRule(inForce, line.part);

    const key = line.orderId
      ? `${line.orderId}|${line.charge}|${line.part ?? ""}`
      : rule.type === "flat"
        ? `|${line.charge}|${line.serviceDate ?? ""}`
        : null;
    // a line for the whole order already covers its first and its extra items
    if (
      key &&
      (seen.has(key) ||
        (line.orderId &&
          line.part &&
          seen.has(`${line.orderId}|${line.charge}|`)))
    ) {
      settle(
        line,
        rule,
        0,
        line.orderId
          ? `Order ${line.orderId} was already billed for this`
          : "This fixed fee was already billed",
        "duplicate",
      );
      continue;
    }
    if (key) seen.add(key);

    if (line.actualQuantity === null) {
      review(
        line,
        "cannot_check",
        line.orderId
          ? `Order ${line.orderId} is not in the order file`
          : "The order data for this line is missing",
        rule.id,
      );
      continue;
    }
    if (
      rule.type === "tiered" ||
      rule.type === "percentage" ||
      rule.type === "minimum"
    ) {
      later.push({ line, rule });
      continue;
    }
    const price = priceFor(rule, line.actualQuantity);
    if (
      rule.type === "per_unit" &&
      rule.limit &&
      line.billedQuantity === line.actualQuantity &&
      line.billedTotal > roundToCents(price)
    ) {
      review(
        line,
        "cannot_check",
        `The agreed ${shown(price)} only covers up to ${rule.limit}. Check the weight before you dispute this`,
        rule.id,
      );
      continue;
    }
    settle(
      line,
      rule,
      price,
      explainPrice(rule, line.actualQuantity, currency),
    );
  }

  const tiered = later.filter(({ rule }) => rule.type === "tiered");
  const month = ({ line, rule }: (typeof later)[number]) =>
    `${rule.id}|${(line.serviceDate ?? date ?? "").slice(0, 7)}`;
  const totals = new Map<string, number>(),
    before = new Map<string, number>();
  for (const t of tiered)
    totals.set(month(t), (totals.get(month(t)) ?? 0) + t.line.actualQuantity!);
  for (const t of tiered) {
    if (t.rule.type !== "tiered") continue;
    const used = before.get(month(t)) ?? 0,
      quantity = t.line.actualQuantity!;
    const { amount, working } = priceTiers(
      t.rule,
      quantity,
      used,
      totals.get(month(t))!,
      currency,
    );
    before.set(month(t), used + quantity);
    settle(t.line, t.rule, amount, working);
  }

  /** Adds up what the covered charges should have cost, or null when any of them is unknown. */
  const base = (appliesTo: string[], skip: Set<string>): Money | null => {
    let sum = 0;
    for (const line of lines) {
      if (
        skip.has(line.lineId) ||
        (appliesTo.length && !appliesTo.includes(line.charge))
      )
        continue;
      const amount = expected.get(line.lineId);
      if (amount === null || amount === undefined) return null;
      sum += amount;
    }
    return sum;
  };
  const ids = (type: Rule["type"]) =>
    later.filter((l) => l.rule.type === type).map((l) => l.line.lineId);
  const minimums = ids("minimum"),
    percentages = ids("percentage");
  for (const { line, rule } of later) {
    if (rule.type !== "percentage") continue;
    const sum = base(rule.appliesTo, new Set([...percentages, ...minimums]));
    if (sum === null)
      review(
        line,
        "cannot_check",
        "Some of the charges this percentage is based on cannot be checked",
        rule.id,
      );
    else
      settle(
        line,
        rule,
        Math.round((sum * rule.rate) / 10_000),
        `${rule.rate / 100}% of ${shown(sum)} = ${shown((sum * rule.rate) / 10_000)}`,
        "wrong_price",
      );
  }
  for (const { line, rule } of later) {
    if (rule.type !== "minimum") continue;
    const sum = base(rule.appliesTo, new Set(minimums));
    if (sum === null)
      review(
        line,
        "cannot_check",
        "Some of the charges that count towards this minimum cannot be checked",
        rule.id,
      );
    else
      settle(
        line,
        rule,
        Math.max(rule.amount - sum, 0),
        sum >= rule.amount
          ? `The other charges already reach ${shown(rule.amount)}`
          : `${shown(rule.amount)} - ${shown(sum)} = ${shown(rule.amount - sum)}`,
        "wrong_price",
      );
  }

  const findings = lines.flatMap((l) => found.get(l.lineId) ?? []);
  return {
    findings,
    overcharged: findings.reduce(
      (sum, f) => sum + Math.max(f.difference ?? 0, 0),
      0,
    ),
    undercharged: findings.reduce(
      (sum, f) => sum + Math.max(-(f.difference ?? 0), 0),
      0,
    ),
    needsReview: findings.filter((f) => f.difference === null).length,
  };
}
