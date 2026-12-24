import { describe, expect, test } from "vitest";
import { checkBill, partIn } from "../src/bills/check";
import { BadFile, parseBill, parseDate } from "../src/bills/csv";
import { verifyRule } from "../src/contracts/verify-rule";
import type { RuleFormValue } from "../src/contracts/rule-form";
import { amountsIn, unknownAmounts } from "../src/disputes/email-checks";
import type { Facts } from "../src/disputes/facts";
import {
  currencyIn,
  describeTerms,
  formatMoney,
  parseMoney,
  parseSignedMoney,
  type Terms,
} from "../src/pricing";

const money = (text: string) => parseMoney(text)!;

test("pounds and euros are read and shown", () => {
  expect(
    ["£2.40", "GBP 1,250.00", "€0.35", "2.40 GBP", "£ 3"].map(parseMoney),
  ).toEqual([24000, 12500000, 3500, 24000, 30000]);
  expect(
    ["-£12.00", "£-12.00", "(£12.00)", "\u22125.00"].map(parseSignedMoney),
  ).toEqual([-120000, -120000, -120000, -50000]);
  expect(formatMoney(12345000, "GBP")).toBe("£1,234.50");
  expect(
    [
      "Storage is £0.80",
      "Total (GBP)",
      "US$5 and $6, not £7",
      "Three euro pallets of 20 pounds",
    ].map(currencyIn),
  ).toEqual(["GBP", "GBP", "USD", null]);
});

describe("a contract in pounds", () => {
  const page = `Service | Agreed rate | Basis / notes
Pick and pack – first item | £2.40 | Per dispatched order
Additional item handling | £0.35 | Per additional item in the same order
Standard domestic dispatch | £3.20 | Per parcel up to 2 kg, standard zone
Provider may apply a peak operations adjustment of up to 18% to affected services.
Exceptions may incur a fee of £1.25 per affected order or item, as determined by Provider.
Provider may apply its then-current administration factor, not exceeding 12%, to third-party amounts.
Provider may apply a monthly account servicing charge of up to £95. It may be waived.
Labels cost £1.10 for up to 100 a month.`;
  const read = (over: Partial<RuleFormValue>) =>
    verifyRule(
      {
        charge: "x",
        name: "X",
        type: "per_unit",
        price: null,
        additionalPrice: null,
        unit: null,
        tiers: null,
        tierMode: null,
        percent: null,
        appliesTo: null,
        effectiveFrom: null,
        effectiveTo: null,
        sourceQuote: "",
        page: 1,
        problem: null,
        question: null,
        ...over,
      },
      [page],
      ["x"],
      "GBP",
    );

  test("a price in pounds is ready, and one in dollars is not trusted", () => {
    expect(
      read({
        price: "£1.10",
        unit: "label",
        sourceQuote: "Labels cost £1.10 for up to 100 a month.",
      }),
    ).toMatchObject({ status: "ready", terms: { unitPrice: money("1.10") } });
    expect(
      read({
        price: "$1.10",
        unit: "label",
        sourceQuote: "Labels cost £1.10 for up to 100 a month.",
      }).problem,
    ).toContain("not in pounds");
  });

  test.each<[string, Partial<RuleFormValue>]>([
    [
      "up to £95",
      {
        type: "minimum",
        price: "£95",
        appliesTo: [],
        sourceQuote:
          "Provider may apply a monthly account servicing charge of up to £95.",
      },
    ],
    [
      "not exceeding 12%",
      {
        type: "percentage",
        percent: "12",
        appliesTo: [],
        sourceQuote:
          "Provider may apply its then-current administration factor, not exceeding 12%, to third-party amounts.",
      },
    ],
    [
      "up to 18%",
      {
        type: "percentage",
        percent: "18",
        appliesTo: [],
        sourceQuote:
          "Provider may apply a peak operations adjustment of up to 18% to affected services.",
      },
    ],
  ])('"%s" is a limit, never a price', (words, form) =>
    expect(read(form)).toMatchObject({
      status: "unsupported",
      problem: expect.stringContaining(words),
    }),
  );

  test('"per order or item" becomes a question', () => {
    const rule = read({
      price: "£1.25",
      unit: "order",
      sourceQuote:
        "Exceptions may incur a fee of £1.25 per affected order or item",
    });
    expect(rule.status).toBe("needs_answer");
    expect(rule.question!.options.map((o) => [o.label, o.terms])).toEqual([
      [
        "£1.25 for each order",
        { type: "per_unit", unitPrice: 12500, unit: "order" },
      ],
      [
        "£1.25 for each affected item",
        { type: "per_unit", unitPrice: 12500, unit: "affected item" },
      ],
    ]);
  });

  test("first and extra items on two table rows are one rule", () => {
    const rule = read({
      type: "first_plus_additional",
      price: "£2.40",
      additionalPrice: "£0.35",
      sourceQuote: "Pick and pack – first item | £2.40 | Per dispatched order",
    });
    expect(rule).toMatchObject({
      status: "ready",
      terms: {
        type: "first_plus_additional",
        firstPrice: 24000,
        additionalPrice: 3500,
      },
    });
    expect(rule.sourceQuote).toContain("Additional item handling | £0.35");
  });

  test("a weight limit stays with the price", () => {
    const { terms } = read({
      price: "£3.20",
      unit: "parcel",
      sourceQuote:
        "Standard domestic dispatch | £3.20 | Per parcel up to 2 kg, standard zone",
    });
    expect(describeTerms(terms!, "GBP")).toBe("£3.20 per parcel up to 2 kg");
  });
});

describe("a bill in pounds", () => {
  const rule = (charge: string, terms: Terms) => ({
    id: charge,
    charge,
    name: charge,
    terms: terms as never,
    status: "ready" as const,
    problem: null,
    sourceQuote: "",
    page: 1,
    effectiveFrom: null,
    effectiveTo: null,
  });
  const rules = [
    rule("pick", {
      type: "first_plus_additional",
      firstPrice: money("2.40"),
      additionalPrice: money("0.35"),
    }),
    rule("dispatch", {
      type: "per_unit",
      unitPrice: money("3.20"),
      unit: "parcel",
      limit: "2 kg",
    }),
  ];
  const labels = new Map([
    ["first item", "pick#first"],
    ["additional item", "pick#extra"],
    ["dispatch", "dispatch"],
    ["pick", "pick"],
  ]);
  const orders = new Map([
    ["A", 1],
    ["B", 3],
  ]);
  const check = (...lines: [string, string, number, string][]) =>
    checkBill({
      lines: lines.map(([label, orderId, quantity, total], i) => ({
        id: String(i),
        label,
        orderId,
        serviceDate: null,
        quantity,
        total: BigInt(money(total)),
      })),
      rules,
      labels,
      orders,
      date: "2026-11-30",
      currency: "GBP",
    }).findings.map((f) => [f.lineId, f.reason, f.difference, f.calculation]);

  test("first and extra items on two lines are checked separately", () => {
    expect(
      check(
        ["First item", "B", 1, "2.40"],
        ["Additional item", "B", 2, "0.70"],
      ),
    ).toEqual([]);
    expect(
      check(
        ["First item", "A", 1, "2.40"],
        ["Additional item", "A", 1, "0.35"],
      ),
    ).toEqual([["1", "wrong_quantity", 3500, "0 x £0.35 = £0.00"]]);
    expect(
      check(["First item", "B", 1, "2.40"], ["First item", "B", 1, "2.40"]).map(
        (f) => f.slice(0, 3),
      ),
    ).toEqual([["1", "duplicate", 24000]]);
    expect(
      check(["Pick", "B", 3, "3.10"], ["Additional item", "B", 2, "0.70"]).map(
        (f) => f.slice(0, 3),
      ),
    ).toEqual([["1", "duplicate", 7000]]);
  });

  test("a parcel billed above a weight-limited price is for review, not a claim", () => {
    expect(check(["Dispatch", "A", 1, "3.20"])).toEqual([]);
    expect(check(["Dispatch", "A", 1, "4.10"])).toMatchObject([
      ["0", "cannot_check", null, expect.stringContaining("up to 2 kg")],
    ]);
  });

  test("labels say which part they mean", () =>
    expect(
      [
        "Pick and pack – first item",
        "Additional item handling",
        "PCK-ADD",
        "First and additional items",
        "Pick",
      ].map(partIn),
    ).toEqual(["first", "extra", "extra", undefined, undefined]));

  const columns = {
    label: "Item",
    quantity: "Qty",
    total: "Total (£)",
    date: "Date",
  };
  const file = Buffer.from("Item,Qty,Total (£),Date\nPick,1,£2.40,03/11/2026");

  test("dates are read day first", () => {
    expect(parseBill(file, columns, "GBP")).toMatchObject([
      { total: 24000, serviceDate: "2026-11-03" },
    ]);
    expect(parseDate("3 Nov 2026")).toBe("2026-11-03");
  });

  test("a bill in another currency than its contract is refused", () =>
    expect(() => parseBill(file, columns, "USD")).toThrow(BadFile));
});

test("an email in the wrong currency is noticed", () => {
  const facts = {
    currency: "GBP",
    dispute: {
      agreed: null,
      recovered: 0n,
      bill: { billed: 950000n },
      messages: [],
    },
    groups: [],
    total: 3500,
    amounts: [],
  } as unknown as Facts;
  expect(amountsIn("£0.35 and $1,200.50")).toEqual([3500, 12005000]);
  expect(unknownAmounts("You overcharged £0.35.", facts)).toEqual([]);
  expect(unknownAmounts("You overcharged $0.35, plus £9.", facts)).toEqual([
    "$0.35",
    "£9.00",
  ]);
});
