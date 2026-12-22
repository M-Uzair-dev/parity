import { expect, test } from 'vitest';
import { auditLines, formatMoney } from '@parity/pricing';
import { SAMPLE_LINES, SAMPLE_RULES } from './sample-bill';

test('the sample bill has the totals the page promises', () => {
  const r = auditLines(SAMPLE_LINES, SAMPLE_RULES);
  expect(formatMoney(r.overcharged)).toBe('$129.40');
  expect(r.needsReview).toBe(1);
  expect(r.findings.filter(f => (f.difference ?? 0) > 0)).toHaveLength(4);
});
