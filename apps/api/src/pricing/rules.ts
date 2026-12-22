import { formatMoney, formatRate, type Money } from './money';

export type Tier = { /** Last unit this price covers, or null for "everything above". */ upTo: number | null; unitPrice: Money };

/** The six ways a contract can set a price. */
export type Terms =
  | { type: 'flat'; amount: Money }
  | { type: 'per_unit'; unitPrice: Money; unit: string }
  | { type: 'first_plus_additional'; firstPrice: Money; additionalPrice: Money }
  /** `marginal`: each unit pays the price of its own band. `all_units`: the month's total picks one price for every unit. */
  | { type: 'tiered'; tierMode: 'marginal' | 'all_units'; tiers: Tier[]; unit: string }
  /** `rate` is in hundredths of a percent, so 12.5% is 1250. An empty `appliesTo` means every other charge. */
  | { type: 'percentage'; rate: number; appliesTo: string[] }
  /** A top-up to a monthly minimum. An empty `appliesTo` means every other charge counts towards it. */
  | { type: 'minimum'; amount: Money; appliesTo: string[] };

type Source = { id: string; charge: string; sourceQuote: string; page: number; /** YYYY-MM-DD, both ends included. */ effectiveFrom?: string | null; effectiveTo?: string | null };
export type Rule = Source & Terms;
/** Rules that price one line on its own, without looking at the rest of the bill. */
export type LineRule = Extract<Rule, { type: 'flat' | 'per_unit' | 'first_plus_additional' }>;

/** Quantities may carry up to three decimals, such as 1.5 hours. */
const times = (price: Money, quantity: number): Money => Math.round((Math.round(quantity * 1000) * price) / 1000);
const count = (n: number) => n.toLocaleString('en-US');

export function priceFor(rule: LineRule, quantity: number): Money {
  if (quantity <= 0) return 0;
  switch (rule.type) {
    case 'flat': return rule.amount;
    case 'per_unit': return times(rule.unitPrice, quantity);
    case 'first_plus_additional': return rule.firstPrice + (quantity - 1) * rule.additionalPrice;
  }
}

/** The working behind a price, as a person would write it. */
export function explainPrice(rule: LineRule, quantity: number): string {
  const total = formatMoney(priceFor(rule, quantity));
  switch (rule.type) {
    case 'flat': return `Fixed price = ${total}`;
    case 'per_unit': return `${count(quantity)} x ${formatRate(rule.unitPrice)} = ${total}`;
    case 'first_plus_additional':
      return quantity <= 1
        ? `First item = ${total}`
        : `${formatRate(rule.firstPrice)} + ${quantity - 1} x ${formatRate(rule.additionalPrice)} = ${total}`;
  }
}

/**
 * Prices `quantity` units that come after `before` others in the same month.
 * `monthTotal` picks the price when one price applies to every unit.
 */
export function priceTiers(rule: Extract<Terms, { type: 'tiered' }>, quantity: number, before: number, monthTotal: number): { amount: Money; working: string } {
  const parts: { units: number; price: Money }[] = [];
  if (rule.tierMode === 'all_units') {
    const tier = rule.tiers.find(t => t.upTo === null || monthTotal <= t.upTo) ?? rule.tiers.at(-1)!;
    parts.push({ units: quantity, price: tier.unitPrice });
  } else {
    let start = 0;
    for (const tier of rule.tiers) {
      const end = tier.upTo ?? Infinity;
      const units = Math.min(before + quantity, end) - Math.max(before, start);
      if (units > 0) parts.push({ units, price: tier.unitPrice });
      start = end;
    }
  }
  const amount = parts.reduce((sum, p) => sum + times(p.price, p.units), 0);
  return { amount, working: `${parts.map(p => `${count(p.units)} x ${formatRate(p.price)}`).join(' + ') || '0 units'} = ${formatMoney(amount)}` };
}

/** The rule in force for a charge on a date. `null` means the contract never mentions the charge. */
export function ruleOn(rules: Rule[], charge: string, date: string | null): Rule | 'not_in_force' | 'conflict' | null {
  const all = rules.filter(r => r.charge === charge);
  if (!all.length) return null;
  const live = all.filter(r => !date || ((r.effectiveFrom ?? '') <= date && date <= (r.effectiveTo ?? '9999')));
  if (!live.length) return 'not_in_force';
  const newest = live.reduce((a, b) => ((b.effectiveFrom ?? '') > (a.effectiveFrom ?? '') ? b : a));
  return live.some(r => r !== newest && (r.effectiveFrom ?? '') === (newest.effectiveFrom ?? '')) ? 'conflict' : newest;
}

/**
 * What the order data says should have been billed. `orders` maps an order to its item count, or is null when none was given.
 * Counts the order data cannot confirm, such as pallets, are taken from the bill.
 */
export function actualQuantity(rule: Rule | null, line: { orderId?: string | null; billedQuantity: number }, orders: ReadonlyMap<string, number> | null): number | null {
  if (!rule || !line.orderId || !orders) return line.billedQuantity;
  const items = orders.get(line.orderId);
  if (items === undefined) return null;
  if (rule.type === 'first_plus_additional') return items;
  if (rule.type === 'per_unit' || rule.type === 'tiered') {
    if (/^(items?|units?|pieces?|picks?)$/i.test(rule.unit)) return items;
    if (/^(orders?|shipments?|labels?|parcels?)$/i.test(rule.unit)) return 1;
  }
  return line.billedQuantity;
}

const list = (keys: string[]) => (keys.length ? keys.map(k => k.replaceAll('_', ' ')).join(', ') : 'all other charges');

/** A rule in one short phrase, for lists and emails. */
export function describeTerms(t: Terms): string {
  switch (t.type) {
    case 'flat': return `${formatRate(t.amount)} fixed`;
    case 'per_unit': return `${formatRate(t.unitPrice)} per ${t.unit}`;
    case 'first_plus_additional': return `${formatRate(t.firstPrice)} for the first item, then ${formatRate(t.additionalPrice)} each`;
    case 'tiered': return t.tiers.map((tier, i) => `${formatRate(tier.unitPrice)} ${tier.upTo === null ? `above ${count(t.tiers[i - 1]?.upTo ?? 0)}` : `up to ${count(tier.upTo)}`}`).join(', ') + ` per ${t.unit}${t.tierMode === 'all_units' ? ', one price for the whole month' : ''}`;
    case 'percentage': return `${t.rate / 100}% of ${list(t.appliesTo)}`;
    case 'minimum': return `At least ${formatRate(t.amount)} a month across ${list(t.appliesTo)}`;
  }
}
