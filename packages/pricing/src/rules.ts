import { formatMoney, type Money } from './money';

export type Rule = { id: string; charge: string; sourceQuote: string; page: number } & (
  | { type: 'flat'; amount: Money }
  | { type: 'per_unit'; unitPrice: Money; unit: string }
  | { type: 'first_plus_additional'; firstPrice: Money; additionalPrice: Money }
);

export function priceFor(rule: Rule, quantity: number): Money {
  if (quantity <= 0) return 0;
  switch (rule.type) {
    case 'flat': return rule.amount;
    case 'per_unit': return quantity * rule.unitPrice;
    case 'first_plus_additional': return rule.firstPrice + (quantity - 1) * rule.additionalPrice;
  }
}

/** The working behind a price, as a person would write it. */
export function explainPrice(rule: Rule, quantity: number): string {
  const total = formatMoney(priceFor(rule, quantity));
  switch (rule.type) {
    case 'flat': return `Fixed price = ${total}`;
    case 'per_unit': return `${quantity} x ${formatMoney(rule.unitPrice)} = ${total}`;
    case 'first_plus_additional':
      return quantity <= 1
        ? `First item = ${total}`
        : `${formatMoney(rule.firstPrice)} + ${quantity - 1} x ${formatMoney(rule.additionalPrice)} = ${total}`;
  }
}
