import { describe, expect, test } from "vitest";
import {
  ORDER_COLUMNS,
  BILL_COLUMNS,
  actualQuantity,
  auditLines,
  describeTerms,
  formatRate,
  guessColumns,
  missingColumns,
  parseSignedMoney,
  type BillLine,
  type Rule,
  type Terms,
} from "../../src/pricing/index";

const $ = (n: number) => Math.round(n * 10_000);
const rule = (charge: string, terms: Terms, extra: Partial<Rule> = {}) =>
  ({
    id: `${charge}${extra.effectiveFrom ?? ""}`,
    charge,
    sourceQuote: "",
    page: 1,
    ...terms,
    ...extra,
  }) as Rule;
const line = (
  lineId: string,
  charge: string,
  quantity: number,
  total: number,
  extra: Partial<BillLine> = {},
): BillLine => ({
  lineId,
  label: charge,
  charge,
  billedQuantity: quantity,
  actualQuantity: quantity,
  billedTotal: $(total),
  ...extra,
});
const tiers = [
  { upTo: 1000, unitPrice: $(2.5) },
  { upTo: null, unitPrice: $(2.2) },
];

describe("tiers", () => {
  test("1,200 orders cost $2,940 when each band keeps its price, and $2,640 when one price covers all", () => {
    for (const [tierMode, right] of [
      ["marginal", 2940],
      ["all_units", 2640],
    ] as const) {
      const rules = [
        rule("orders", { type: "tiered", tierMode, tiers, unit: "order" }),
      ];
      expect(
        auditLines([line("1", "orders", 1200, right)], rules).findings,
      ).toEqual([]);
      expect(
        auditLines([line("1", "orders", 1200, 3000)], rules).overcharged,
      ).toBe($(3000 - right));
    }
  });
  test("bands carry on across lines of the same month and start again the next", () => {
    const rules = [
      rule("orders", {
        type: "tiered",
        tierMode: "marginal",
        tiers,
        unit: "order",
      }),
    ];
    const lines = [
      line("1", "orders", 900, 2250, { serviceDate: "2026-03-10" }),
      line("2", "orders", 300, 250 + 440, { serviceDate: "2026-03-20" }),
      line("3", "orders", 10, 25, { serviceDate: "2026-04-01" }),
    ];
    expect(auditLines(lines, rules).findings).toEqual([]);
  });
});

describe("percentages and minimums", () => {
  const pick = rule("pick", {
    type: "per_unit",
    unitPrice: $(2),
    unit: "order",
  });
  test("a percentage uses what the charges should have cost, not what was billed", () => {
    const audit = auditLines(
      [line("1", "fuel", 1, 36), line("2", "pick", 100, 300)],
      [
        pick,
        rule("fuel", { type: "percentage", rate: 1200, appliesTo: ["pick"] }),
      ],
    );
    expect(audit.findings.map((f) => [f.lineId, f.expectedAmount])).toEqual([
      ["1", $(24)],
      ["2", $(200)],
    ]);
    expect(audit.findings[0]!.calculation).toBe("12% of $200.00 = $24.00");
  });
  test("a percentage of something unknown is not guessed", () => {
    const audit = auditLines(
      [
        line("1", "fuel", 1, 36),
        line("2", "pick", 100, 200, { actualQuantity: null }),
      ],
      [pick, rule("fuel", { type: "percentage", rate: 1200, appliesTo: [] })],
    );
    expect(audit.findings.map((f) => f.reason)).toEqual([
      "cannot_check",
      "cannot_check",
    ]);
    expect(audit.overcharged).toBe(0);
  });
  test("a minimum only tops up the gap", () => {
    const min = rule("minimum", {
      type: "minimum",
      amount: $(500),
      appliesTo: [],
    });
    expect(
      auditLines(
        [line("1", "pick", 200, 400), line("2", "minimum", 1, 100)],
        [pick, min],
      ).findings,
    ).toEqual([]);
    expect(
      auditLines(
        [line("1", "pick", 300, 600), line("2", "minimum", 1, 100)],
        [pick, min],
      ).overcharged,
    ).toBe($(100));
  });
});

test("the price in force on the service date is used", () => {
  const rules = [
    rule(
      "storage",
      { type: "per_unit", unitPrice: $(15), unit: "pallet" },
      { effectiveTo: "2026-03-31" },
    ),
    rule(
      "storage",
      { type: "per_unit", unitPrice: $(16), unit: "pallet" },
      { effectiveFrom: "2026-04-01" },
    ),
  ];
  expect(
    auditLines(
      [
        line("1", "storage", 1, 15, { serviceDate: "2026-03-31" }),
        line("2", "storage", 1, 16, { serviceDate: "2026-04-01" }),
      ],
      rules,
    ).findings,
  ).toEqual([]);
  const late = [
    rule(
      "storage",
      { type: "per_unit", unitPrice: $(15), unit: "pallet" },
      { effectiveFrom: "2026-05-01" },
    ),
  ];
  expect(
    auditLines([line("1", "storage", 1, 15)], late, { date: "2026-04-01" })
      .findings[0]!.reason,
  ).toBe("cannot_check");
});

test("an unclear clause is never priced", () => {
  const audit = auditLines([line("1", "pick", 1, 99)], [], {
    unclear: { pick: "Not answered yet" },
  });
  expect(audit).toMatchObject({
    overcharged: 0,
    needsReview: 1,
    findings: [{ reason: "cannot_check", calculation: "Not answered yet" }],
  });
});

test("a fixed fee billed twice is a duplicate", () => {
  const audit = auditLines(
    [line("1", "account", 1, 200), line("2", "account", 1, 200)],
    [rule("account", { type: "flat", amount: $(200) })],
  );
  expect(audit.findings).toMatchObject([
    { lineId: "2", reason: "duplicate", difference: $(200) },
  ]);
});

test("order data replaces the billed quantity only where it can", () => {
  const orders = new Map([["A", 3]]);
  const perItem = rule("x", { type: "per_unit", unitPrice: 1, unit: "item" });
  const perOrder = rule("x", { type: "per_unit", unitPrice: 1, unit: "order" });
  const perPallet = rule("x", {
    type: "per_unit",
    unitPrice: 1,
    unit: "pallet",
  });
  const billed = { orderId: "A", billedQuantity: 5 };
  expect(
    [perItem, perOrder, perPallet].map((r) =>
      actualQuantity(r, billed, orders),
    ),
  ).toEqual([3, 1, 5]);
  expect(
    actualQuantity(perItem, { orderId: "B", billedQuantity: 5 }, orders),
  ).toBeNull();
  expect(actualQuantity(perItem, billed, null)).toBe(5);
});

test("small rates and credits are read and shown exactly", () => {
  expect([1250, 25000, 12_345_678].map((m) => formatRate(m))).toEqual([
    "$0.125",
    "$2.50",
    "$1,234.5678",
  ]);
  expect(
    ["-12.00", "($1,200.50)", "$-3", "4.10", "x"].map(parseSignedMoney),
  ).toEqual([$(-12), $(-1200.5), $(-3), $(4.1), null]);
  expect(
    describeTerms({
      type: "tiered",
      tierMode: "marginal",
      tiers,
      unit: "order",
    }),
  ).toBe("$2.50 up to 1,000, $2.20 above 1,000 per order");
});

test("columns are guessed, and saved choices win", () => {
  const headers = ["Line", "Service Code", "Order #", "Qty", "Amount", "Net"];
  expect(guessColumns(BILL_COLUMNS, headers)).toEqual({
    label: "Service Code",
    quantity: "Qty",
    total: "Amount",
    orderId: "Order #",
  });
  expect(guessColumns(BILL_COLUMNS, headers, { total: "Net" }).total).toBe(
    "Net",
  );
  expect(
    missingColumns(
      ORDER_COLUMNS,
      guessColumns(ORDER_COLUMNS, ["Order ID", "Weight"]),
    ),
  ).toEqual(["Item count"]);
});
