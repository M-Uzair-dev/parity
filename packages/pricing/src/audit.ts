import { roundToCents, type Money } from './money';
import { explainPrice, priceFor, type Rule } from './rules';

export type BillLine = {
  lineId: string;
  label: string;
  charge: string;
  orderId?: string;
  billedQuantity: number;
  /** What the order data shows, or null when it is missing. */
  actualQuantity: number | null;
  billedTotal: Money;
};

export type Reason = 'wrong_price' | 'wrong_quantity' | 'duplicate' | 'no_contract_basis' | 'cannot_check';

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

export type Audit = { findings: Finding[]; overcharged: Money; needsReview: number };

export function auditLines(lines: BillLine[], rules: Rule[]): Audit {
  const seen = new Set<string>();
  const findings: Finding[] = [];

  for (const line of lines) {
    const rule = rules.find(r => r.charge === line.charge);
    const base = { lineId: line.lineId, ruleId: rule?.id ?? null, billedAmount: line.billedTotal };
    const review = (reason: Reason, calculation: string) =>
      findings.push({ ...base, reason, expectedAmount: null, difference: null, calculation });

    if (!rule) { review('no_contract_basis', 'No rule in the contract covers this charge'); continue; }

    const key = line.orderId && `${line.orderId}|${line.charge}`;
    if (key && seen.has(key)) {
      findings.push({ ...base, reason: 'duplicate', expectedAmount: 0, difference: line.billedTotal, calculation: `Order ${line.orderId} was already billed for this` });
      continue;
    }
    if (key) seen.add(key);

    if (line.actualQuantity === null) { review('cannot_check', 'The order data for this line is missing'); continue; }

    const expected = roundToCents(priceFor(rule, line.actualQuantity));
    const difference = line.billedTotal - expected;
    if (difference === 0) continue;
    findings.push({
      ...base,
      reason: line.billedQuantity === line.actualQuantity ? 'wrong_price' : 'wrong_quantity',
      expectedAmount: expected,
      difference,
      calculation: explainPrice(rule, line.actualQuantity),
    });
  }

  return {
    findings,
    overcharged: findings.reduce((sum, f) => sum + Math.max(f.difference ?? 0, 0), 0),
    needsReview: findings.filter(f => f.difference === null).length,
  };
}
