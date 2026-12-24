import { formatMoney, formatRate, type Currency, type Money } from "./money";

export type Tier = {
  /** Last unit this price covers, or null for "everything above". */
  upTo: number | null;
  unitPrice: Money;
};

/** The six ways a contract can set a price. */
export type Terms =
  | { type: "flat"; amount: Money }
  | {
      type: "per_unit";
      unitPrice: Money;
      unit: string;
      /** The largest weight this price covers, such as "2 kg". Above it the price is unknown. */
      limit?: string;
    }
  | {
      type: "first_plus_additional";
      firstPrice: Money;
      additionalPrice: Money;
    }
  | {
      type: "tiered";
      /** `marginal`: each unit pays the price of its own band. `all_units`: the month's total picks one price for every unit. */
      tierMode: "marginal" | "all_units";
      tiers: Tier[];
      unit: string;
    }
  | {
      type: "percentage";
      /** In hundredths of a percent, so 12.5% is 1250. */
      rate: number;
      /** Empty means every other charge. */
      appliesTo: string[];
    }
  | {
      /** A top-up to a monthly minimum. */
      type: "minimum";
      amount: Money;
      /** Empty means every other charge counts towards it. */
      appliesTo: string[];
    };

type RuleSource = {
  id: string;
  charge: string;
  sourceQuote: string;
  page: number;
  /** YYYY-MM-DD, both ends included. */
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
};
export type Rule = RuleSource & Terms;

/** Rules that price one line on its own, without looking at the rest of the bill. */
export type LineRule = Extract<
  Rule,
  { type: "flat" | "per_unit" | "first_plus_additional" }
>;

/** Price times quantity. Quantities may carry up to three decimals, such as 1.5 hours. */
function multiply(price: Money, quantity: number): Money {
  const thousandths = Math.round(quantity * 1000);
  return Math.round((thousandths * price) / 1000);
}

const formatCount = (n: number) => n.toLocaleString("en-US");

export function priceFor(rule: LineRule, quantity: number): Money {
  if (quantity <= 0) return 0;
  switch (rule.type) {
    case "flat":
      return rule.amount;
    case "per_unit":
      return multiply(rule.unitPrice, quantity);
    case "first_plus_additional":
      return rule.firstPrice + (quantity - 1) * rule.additionalPrice;
  }
}

/** The working behind a price, as a person would write it. */
export function explainPrice(
  rule: LineRule,
  quantity: number,
  currency?: Currency,
): string {
  const total = formatMoney(priceFor(rule, quantity), currency);
  switch (rule.type) {
    case "flat":
      return `Fixed price = ${total}`;
    case "per_unit": {
      const unitPrice = formatRate(rule.unitPrice, currency);
      return `${formatCount(quantity)} x ${unitPrice} = ${total}`;
    }
    case "first_plus_additional": {
      if (quantity <= 1) return `First item = ${total}`;
      const first = formatRate(rule.firstPrice, currency);
      const additional = formatRate(rule.additionalPrice, currency);
      return `${first} + ${quantity - 1} x ${additional} = ${total}`;
    }
  }
}

type TieredTerms = Extract<Terms, { type: "tiered" }>;
type PricedUnits = { units: number; price: Money };

/**
 * Prices `quantity` units that come after `before` others in the same month.
 * `monthTotal` picks the price when one price applies to every unit.
 */
export function priceTiers(
  rule: TieredTerms,
  quantity: number,
  before: number,
  monthTotal: number,
  currency?: Currency,
): { amount: Money; working: string } {
  const parts =
    rule.tierMode === "all_units"
      ? [{ units: quantity, price: tierPriceAt(rule.tiers, monthTotal) }]
      : splitOverTiers(rule.tiers, before, before + quantity);

  let amount = 0;
  for (const part of parts) amount += multiply(part.price, part.units);

  const working = parts
    .map((p) => `${formatCount(p.units)} x ${formatRate(p.price, currency)}`)
    .join(" + ");
  return {
    amount,
    working: `${working || "0 units"} = ${formatMoney(amount, currency)}`,
  };
}

/** The price of the band a monthly total falls in. */
function tierPriceAt(tiers: Tier[], monthTotal: number): Money {
  const tier = tiers.find((t) => t.upTo === null || monthTotal <= t.upTo);
  return (tier ?? tiers.at(-1)!).unitPrice;
}

/** Shares the units from `from` up to `to` between the bands they fall in. */
function splitOverTiers(tiers: Tier[], from: number, to: number) {
  const parts: PricedUnits[] = [];
  let bandStart = 0;
  for (const tier of tiers) {
    const bandEnd = tier.upTo ?? Infinity;
    const units = Math.min(to, bandEnd) - Math.max(from, bandStart);
    if (units > 0) parts.push({ units, price: tier.unitPrice });
    bandStart = bandEnd;
  }
  return parts;
}

/**
 * The rule in force for a charge on a date.
 * `null` means the contract never mentions the charge.
 */
export function ruleOn(
  rules: Rule[],
  charge: string,
  date: string | null,
): Rule | "not_in_force" | "conflict" | null {
  const sameCharge = rules.filter((rule) => rule.charge === charge);
  if (!sameCharge.length) return null;

  const inForce = sameCharge.filter((rule) => isInForce(rule, date));
  if (!inForce.length) return "not_in_force";

  // Dates are YYYY-MM-DD, so they can be compared as text. No start date counts as the oldest.
  const startOf = (rule: Rule) => rule.effectiveFrom ?? "";
  let newest = inForce[0]!;
  for (const rule of inForce) {
    if (startOf(rule) > startOf(newest)) newest = rule;
  }

  const startedTogether = inForce.filter(
    (rule) => startOf(rule) === startOf(newest),
  );
  return startedTogether.length > 1 ? "conflict" : newest;
}

function isInForce(rule: Rule, date: string | null): boolean {
  if (!date) return true;
  const hasStarted = !rule.effectiveFrom || rule.effectiveFrom <= date;
  const hasEnded = rule.effectiveTo != null && rule.effectiveTo < date;
  return hasStarted && !hasEnded;
}

/** Some bills charge the first item and the extra items of an order on two lines, although the contract has one rule for both. */
export type Part = "first" | "extra";

/** The rule for one part of an order, as a plain price per unit. */
export function partRule(rule: Rule, part: Part | undefined): Rule {
  if (!part || rule.type !== "first_plus_additional") return rule;

  const { firstPrice, additionalPrice, type: _, ...source } = rule;
  if (part === "first") {
    return {
      ...source,
      type: "per_unit",
      unitPrice: firstPrice,
      unit: "order",
    };
  }
  return {
    ...source,
    type: "per_unit",
    unitPrice: additionalPrice,
    unit: "extra item",
  };
}

const COUNTS_ITEMS = /^(items?|units?|pieces?|picks?)$/i;
/** "returned order" and "shipping label" also count once for each order. */
const COUNTS_ORDERS =
  /^(?!additional|extra)([a-z-]+ )?(orders?|shipments?|labels?|parcels?)$/i;

/**
 * What the order data says should have been billed. `orders` maps an order to its item count, or is null when none was given.
 * Counts the order data cannot confirm, such as pallets, are taken from the bill.
 */
export function actualQuantity(
  rule: Rule | null,
  line: { orderId?: string | null; billedQuantity: number },
  orders: ReadonlyMap<string, number> | null,
): number | null {
  if (!rule || !line.orderId || !orders) return line.billedQuantity;

  const items = orders.get(line.orderId) ?? null;
  if (rule.type === "first_plus_additional") return items;
  if (rule.type !== "per_unit" && rule.type !== "tiered") {
    return line.billedQuantity;
  }

  if (COUNTS_ITEMS.test(rule.unit)) return items;
  if (rule.unit === "extra item") return items && items - 1;
  if (COUNTS_ORDERS.test(rule.unit)) return items === null ? null : 1;
  return line.billedQuantity;
}

/** A rule in one short phrase, for lists and emails. */
export function describeTerms(terms: Terms, currency?: Currency): string {
  const rate = (money: Money) => formatRate(money, currency);
  switch (terms.type) {
    case "flat":
      return `${rate(terms.amount)} fixed`;
    case "per_unit": {
      const limit = terms.limit ? ` up to ${terms.limit}` : "";
      return `${rate(terms.unitPrice)} per ${terms.unit}${limit}`;
    }
    case "first_plus_additional":
      return `${rate(terms.firstPrice)} for the first item, then ${rate(terms.additionalPrice)} each`;
    case "tiered": {
      const prices = terms.tiers.map((tier, i) => {
        const previousEnd = terms.tiers[i - 1]?.upTo ?? 0;
        const range =
          tier.upTo === null
            ? `above ${formatCount(previousEnd)}`
            : `up to ${formatCount(tier.upTo)}`;
        return `${rate(tier.unitPrice)} ${range}`;
      });
      const mode =
        terms.tierMode === "all_units" ? ", one price for the whole month" : "";
      return `${prices.join(", ")} per ${terms.unit}${mode}`;
    }
    case "percentage":
      return `${terms.rate / 100}% of ${describeCharges(terms.appliesTo)}`;
    case "minimum":
      return `At least ${rate(terms.amount)} a month across ${describeCharges(terms.appliesTo)}`;
  }
}

function describeCharges(charges: string[]): string {
  if (!charges.length) return "all other charges";
  return charges.map((charge) => charge.replaceAll("_", " ")).join(", ");
}
