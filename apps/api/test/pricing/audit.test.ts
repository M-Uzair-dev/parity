import { expect, test } from "vitest";
import {
  auditLines,
  priceFor,
  type BillLine,
  type Rule,
} from "../../src/pricing";

const pick: Rule = {
  id: "r1",
  charge: "pick_pack",
  type: "first_plus_additional",
  firstPrice: 25000,
  additionalPrice: 4000,
  sourceQuote: "q",
  page: 4,
};
const storage: Rule = {
  id: "r2",
  charge: "storage",
  type: "per_unit",
  unitPrice: 150000,
  unit: "pallet",
  sourceQuote: "q",
  page: 4,
};
const line = (over: Partial<BillLine>): BillLine => ({
  lineId: "a",
  label: "x",
  charge: "pick_pack",
  billedQuantity: 3,
  actualQuantity: 3,
  billedTotal: 33000,
  ...over,
});

test("prices each rule type", () => {
  expect([0, 1, 3].map((n) => priceFor(pick, n))).toEqual([0, 25000, 33000]);
  expect(priceFor(storage, 42)).toBe(6300000);
  expect(
    priceFor(
      {
        id: "r3",
        charge: "returns",
        type: "flat",
        amount: 57500,
        sourceQuote: "q",
        page: 5,
      },
      1,
    ),
  ).toBe(57500);
});

test("a correct line has no finding", () =>
  expect(auditLines([line({})], [pick])).toEqual({
    findings: [],
    overcharged: 0,
    undercharged: 0,
    needsReview: 0,
  }));

test("a wrong price shows its working", () => {
  const r = auditLines(
    [
      line({
        charge: "storage",
        billedQuantity: 42,
        actualQuantity: 42,
        billedTotal: 7560000,
      }),
    ],
    [storage],
  );
  expect(r.overcharged).toBe(1260000);
  expect(r.findings[0]).toMatchObject({
    reason: "wrong_price",
    ruleId: "r2",
    expectedAmount: 6300000,
    difference: 1260000,
    calculation: "42 x $15.00 = $630.00",
  });
});

test("a wrong quantity is priced on what happened", () =>
  expect(
    auditLines(
      [line({ billedQuantity: 5, actualQuantity: 3, billedTotal: 41000 })],
      [pick],
    ).findings[0],
  ).toMatchObject({
    reason: "wrong_quantity",
    expectedAmount: 33000,
    difference: 8000,
    calculation: "$2.50 + 2 x $0.40 = $3.30",
  }));

test("a repeated order and charge is a duplicate, once", () => {
  const r = auditLines(
    [line({ lineId: "a", orderId: "7" }), line({ lineId: "b", orderId: "7" })],
    [pick],
  );
  expect(r.findings).toHaveLength(1);
  expect(r.findings[0]).toMatchObject({
    lineId: "b",
    reason: "duplicate",
    expectedAmount: 0,
    difference: 33000,
  });
});

test("a fee with no rule is for review, not an overcharge", () =>
  expect(
    auditLines(
      [line({ charge: "account_review", billedTotal: 450000 })],
      [pick],
    ),
  ).toMatchObject({
    overcharged: 0,
    needsReview: 1,
    findings: [
      { reason: "no_contract_basis", expectedAmount: null, difference: null },
    ],
  }));

test("missing order data cannot be checked", () =>
  expect(
    auditLines([line({ actualQuantity: null, billedTotal: 99000 })], [pick]),
  ).toMatchObject({
    overcharged: 0,
    needsReview: 1,
    findings: [{ reason: "cannot_check", difference: null }],
  }));

test("an undercharge is recorded but does not reduce the overcharges", () => {
  const r = auditLines(
    [
      line({ lineId: "a", billedTotal: 30000 }),
      line({ lineId: "b", billedTotal: 35500 }),
    ],
    [pick],
  );
  expect(r.findings.map((f) => f.difference)).toEqual([-3000, 2500]);
  expect(r.overcharged).toBe(2500);
});
