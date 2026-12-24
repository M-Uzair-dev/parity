import { expect, test } from "vitest";
import type { Terms } from "../src/pricing";
import { withoutRepeats } from "../src/contracts/reader";
import type { ReadRule } from "../src/contracts/verify-rule";

const TIERS: Terms = {
  type: "tiered",
  tierMode: "all_units",
  unit: "label",
  tiers: [
    { upTo: 100, unitPrice: 22000 },
    { upTo: null, unitPrice: 19500 },
  ],
};
const rule = (
  charge: string,
  sourceQuote: string,
  terms: Terms | null,
  more: Partial<ReadRule> = {},
): ReadRule => ({
  charge,
  name: charge,
  sourceQuote,
  page: 2,
  status: "ready",
  problem: null,
  question: null,
  effectiveFrom: null,
  effectiveTo: null,
  ...(terms && { terms }),
  ...more,
});
const QUOTE =
  "Shipping labels cost $2.20 each. In any month with more than 100 labels, every label is charged at $1.95.";

test("a volume price listed a second time as a plain price is dropped", () => {
  const tiered = rule("labels", QUOTE, TIERS),
    plain = rule("labels_base", "Shipping labels cost $2.20 each.", {
      type: "per_unit",
      unitPrice: 22000,
      unit: "label",
    });
  expect(withoutRepeats([plain, tiered])).toEqual([tiered]);
  const asked = rule("labels", QUOTE, null, {
    status: "needs_answer",
    question: {
      text: "?",
      options: [
        { label: "a", terms: TIERS, effectiveFrom: null, effectiveTo: null },
      ],
    },
  });
  expect(withoutRepeats([plain, asked])).toEqual([asked]);
});
test("other prices from the same clause or at the same rate are kept", () => {
  const rules = [
    rule("labels", QUOTE, TIERS),
    rule("returns", "Returns cost $2.20 each.", {
      type: "per_unit",
      unitPrice: 22000,
      unit: "return",
    }),
    rule("insurance", QUOTE, {
      type: "per_unit",
      unitPrice: 5000,
      unit: "label",
    }),
  ];
  expect(withoutRepeats(rules)).toEqual(rules);
});
