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

/** Compares every line of a bill with the contract. */
export function auditLines(
  lines: BillLine[],
  rules: Rule[],
  options: AuditOptions = {},
): Audit {
  return new BillAudit(lines, rules, options).run();
}

type TieredLine = { line: BillLine; rule: Extract<Rule, { type: "tiered" }> };
type PercentageLine = {
  line: BillLine;
  rule: Extract<Rule, { type: "percentage" }>;
};
type MinimumLine = { line: BillLine; rule: Extract<Rule, { type: "minimum" }> };

class BillAudit {
  private findings = new Map<string, Finding>();
  /** What each line should cost. null means unknown, so nothing may be calculated from it. */
  private expected = new Map<string, Money | null>();
  private alreadyBilled = new Set<string>();

  // The price of these lines depends on other lines, so they wait until those are priced.
  private tieredLines: TieredLine[] = [];
  private percentageLines: PercentageLine[] = [];
  private minimumLines: MinimumLine[] = [];

  constructor(
    private lines: BillLine[],
    private rules: Rule[],
    private options: AuditOptions,
  ) {}

  /** The order matters: each step needs the results of the one before. */
  run(): Audit {
    for (const line of this.lines) this.checkLine(line);
    this.checkTiers();
    this.checkPercentages();
    this.checkMinimums();
    return this.summary();
  }

  private checkLine(line: BillLine) {
    const whyUnclear = this.options.unclear?.[line.charge];
    if (whyUnclear) return this.askPerson(line, "cannot_check", whyUnclear);

    const found = ruleOn(this.rules, line.charge, this.dateOf(line) ?? null);
    if (found === null) {
      return this.askPerson(
        line,
        "no_contract_basis",
        "No rule in the contract covers this charge",
      );
    }
    if (found === "not_in_force") {
      return this.askPerson(
        line,
        "cannot_check",
        "The contract has no price for this charge on that date",
      );
    }
    if (found === "conflict") {
      return this.askPerson(
        line,
        "cannot_check",
        "The contract gives two prices for this charge on that date",
      );
    }

    const rule = partRule(found, line.part);
    if (this.isDuplicate(line, rule)) {
      const why = line.orderId
        ? `Order ${line.orderId} was already billed for this`
        : "This fixed fee was already billed";
      return this.compare(line, rule, 0, why, "duplicate");
    }

    if (line.actualQuantity === null) {
      const why = line.orderId
        ? `Order ${line.orderId} is not in the order file`
        : "The order data for this line is missing";
      return this.askPerson(line, "cannot_check", why, rule.id);
    }

    if (rule.type === "tiered") {
      this.tieredLines.push({ line, rule });
      return;
    }
    if (rule.type === "percentage") {
      this.percentageLines.push({ line, rule });
      return;
    }
    if (rule.type === "minimum") {
      this.minimumLines.push({ line, rule });
      return;
    }

    const price = priceFor(rule, line.actualQuantity);
    const maybeTooHeavy =
      rule.type === "per_unit" &&
      rule.limit &&
      line.billedQuantity === line.actualQuantity &&
      line.billedTotal > roundToCents(price);
    if (maybeTooHeavy) {
      const why = `The agreed ${this.format(price)} only covers up to ${rule.limit}. Check the weight before you dispute this`;
      return this.askPerson(line, "cannot_check", why, rule.id);
    }

    const { currency } = this.options;
    const working = explainPrice(rule, line.actualQuantity, currency);
    this.compare(line, rule, price, working);
  }

  /** Remembers what was billed. An order pays once for each service, and a fixed fee is billed once a day. */
  private isDuplicate(line: BillLine, rule: Rule): boolean {
    const { orderId, charge, part = "", serviceDate = "" } = line;
    if (!orderId && rule.type !== "flat") return false;

    const key = orderId
      ? `${orderId}|${charge}|${part}`
      : `|${charge}|${serviceDate}`;
    if (this.alreadyBilled.has(key)) return true;

    // A line for the whole order already covers its first and its extra items.
    const wholeOrder = `${orderId}|${charge}|`;
    if (orderId && part && this.alreadyBilled.has(wholeOrder)) return true;

    this.alreadyBilled.add(key);
    return false;
  }

  /** The tier depends on everything billed under the same rule in the same month. */
  private checkTiers() {
    const monthOf = ({ line, rule }: TieredLine) =>
      `${rule.id}|${(this.dateOf(line) ?? "").slice(0, 7)}`;

    const monthTotals = new Map<string, number>();
    for (const item of this.tieredLines) {
      const total = monthTotals.get(monthOf(item)) ?? 0;
      monthTotals.set(monthOf(item), total + item.line.actualQuantity!);
    }

    const usedSoFar = new Map<string, number>();
    for (const item of this.tieredLines) {
      const { line, rule } = item;
      const month = monthOf(item);
      const quantity = line.actualQuantity!;
      const before = usedSoFar.get(month) ?? 0;
      const { amount, working } = priceTiers(
        rule,
        quantity,
        before,
        monthTotals.get(month)!,
        this.options.currency,
      );
      usedSoFar.set(month, before + quantity);
      this.compare(line, rule, amount, working);
    }
  }

  private checkPercentages() {
    const skipped = lineIds([...this.percentageLines, ...this.minimumLines]);

    for (const { line, rule } of this.percentageLines) {
      const base = this.expectedTotal(rule.appliesTo, skipped);
      if (base === null) {
        const why =
          "Some of the charges this percentage is based on cannot be checked";
        this.askPerson(line, "cannot_check", why, rule.id);
        continue;
      }
      const amount = (base * rule.rate) / 10_000;
      const working = `${rule.rate / 100}% of ${this.format(base)} = ${this.format(amount)}`;
      this.compare(line, rule, Math.round(amount), working, "wrong_price");
    }
  }

  private checkMinimums() {
    const skipped = lineIds(this.minimumLines);

    for (const { line, rule } of this.minimumLines) {
      const spent = this.expectedTotal(rule.appliesTo, skipped);
      if (spent === null) {
        const why =
          "Some of the charges that count towards this minimum cannot be checked";
        this.askPerson(line, "cannot_check", why, rule.id);
        continue;
      }
      const missing = rule.amount - spent;
      const minimum = this.format(rule.amount);
      const working =
        missing <= 0
          ? `The other charges already reach ${minimum}`
          : `${minimum} - ${this.format(spent)} = ${this.format(missing)}`;
      this.compare(line, rule, Math.max(missing, 0), working, "wrong_price");
    }
  }

  /** What the given charges should have cost together, or null when any of them is unknown. No charges means all of them. */
  private expectedTotal(charges: string[], skipped: Set<string>): Money | null {
    let total = 0;
    for (const line of this.lines) {
      if (skipped.has(line.lineId)) continue;
      if (charges.length && !charges.includes(line.charge)) continue;

      const amount = this.expected.get(line.lineId) ?? null;
      if (amount === null) return null;
      total += amount;
    }
    return total;
  }

  /** Records a line that code cannot judge. */
  private askPerson(
    line: BillLine,
    reason: "no_contract_basis" | "cannot_check",
    calculation: string,
    ruleId: string | null = null,
  ) {
    // A charge the contract never mentions should cost nothing. Any other cost is unknown.
    const expected = reason === "no_contract_basis" ? 0 : null;
    this.expected.set(line.lineId, expected);
    this.findings.set(line.lineId, {
      lineId: line.lineId,
      ruleId,
      reason,
      expectedAmount: null,
      billedAmount: line.billedTotal,
      difference: null,
      calculation,
    });
  }

  /** Records a finding when the billed amount is not the agreed one. */
  private compare(
    line: BillLine,
    rule: Rule,
    price: Money,
    calculation: string,
    reason?: Reason,
  ) {
    const expectedAmount = roundToCents(price);
    this.expected.set(line.lineId, expectedAmount);

    const difference = line.billedTotal - expectedAmount;
    if (difference === 0) return;

    const sameQuantity = line.billedQuantity === line.actualQuantity;
    this.findings.set(line.lineId, {
      lineId: line.lineId,
      ruleId: rule.id,
      reason: reason ?? (sameQuantity ? "wrong_price" : "wrong_quantity"),
      expectedAmount,
      billedAmount: line.billedTotal,
      difference,
      calculation,
    });
  }

  private summary(): Audit {
    const audit: Audit = {
      findings: [],
      overcharged: 0,
      undercharged: 0,
      needsReview: 0,
    };
    for (const line of this.lines) {
      const finding = this.findings.get(line.lineId);
      if (!finding) continue;

      audit.findings.push(finding);
      if (finding.difference === null) audit.needsReview++;
      else if (finding.difference > 0) audit.overcharged += finding.difference;
      else audit.undercharged -= finding.difference;
    }
    return audit;
  }

  private dateOf(line: BillLine): string | undefined {
    return line.serviceDate ?? this.options.date;
  }

  private format(money: Money): string {
    return formatMoney(money, this.options.currency);
  }
}

const lineIds = (items: { line: BillLine }[]) =>
  new Set(items.map((item) => item.line.lineId));
