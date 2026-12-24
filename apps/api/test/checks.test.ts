import { parseMoney } from "../src/pricing";
import { describe, expect, test } from "vitest";
import {
  BadFile,
  csvText,
  parseBill,
  parseDate,
  parseOrders,
} from "../src/bills/csv";
import { verifyRule } from "../src/contracts/verify-rule";
import { hasNumber } from "../src/contracts/quote-checks";
import type { RuleFormValue } from "../src/contracts/rule-form";
import { unknownAmounts } from "../src/disputes/email-checks";
import { chargeTotals, type Facts } from "../src/disputes/facts";
import { judge } from "../src/disputes/judge";
import { templateEmail } from "../src/disputes/template-email";

const $ = (t: string) => parseMoney(t)!;

describe("what the AI reads is checked against the contract", () => {
  const pages = [
    "Terms",
    "Storage is $15.00 per pallet per month.\nLabels cost $1.10 up to 100 a month, then $0.95.",
  ];
  const form = (over: Partial<RuleFormValue>): RuleFormValue => ({
    charge: "Storage",
    name: "Storage",
    type: "per_unit",
    price: "$15.00",
    additionalPrice: null,
    unit: "pallet",
    tiers: null,
    tierMode: null,
    percent: null,
    appliesTo: null,
    effectiveFrom: null,
    effectiveTo: null,
    sourceQuote: "Storage is $15.00 per pallet per month.",
    page: 2,
    problem: null,
    question: null,
    ...over,
  });
  const read = (over: Partial<RuleFormValue>) =>
    verifyRule(form(over), pages, ["storage"]);

  test("a correct rule is ready, and a wrong page number is corrected", () =>
    expect(read({ page: 1 })).toMatchObject({
      status: "ready",
      page: 2,
      charge: "storage",
      terms: { type: "per_unit", unitPrice: $("15"), unit: "pallet" },
    }));
  test("an invented quote is not trusted", () =>
    expect(read({ sourceQuote: "Storage is $15.00 per shelf." }).status).toBe(
      "unsupported",
    ));
  test("a price that is not in the quote is not trusted", () =>
    expect(read({ price: "$18.00" })).toMatchObject({
      status: "unsupported",
      problem: expect.stringContaining("$18.00"),
    }));
  test("a percentage of a missing charge is not trusted", () =>
    expect(
      read({ type: "percentage", percent: "15", appliesTo: ["freight"] })
        .status,
    ).toBe("unsupported"));
  test("an unclear tier becomes a question whose options are complete rules", () => {
    const tiers = [
        { upTo: 100, price: "$1.10" },
        { upTo: null, price: "$0.95" },
      ],
      {
        problem: _p,
        question: _q,
        charge: _c,
        name: _n,
        sourceQuote: _s,
        page: _g,
        ...priced
      } = form({ type: "tiered", price: null, unit: "label", tiers });
    const rule = read({
      ...priced,
      sourceQuote: "Labels cost $1.10 up to 100 a month, then $0.95.",
      question: {
        text: "Which?",
        options: [
          {
            label: "Marginal: only the extra ones",
            rule: { ...priced, tierMode: "marginal" },
          },
          { label: "All", rule: { ...priced, tierMode: "all_units" } },
        ],
      },
    });
    expect(rule.status).toBe("needs_answer");
    expect(rule.question!.options[0]!.label).toBe("Only the extra ones");
    expect(
      rule.question!.options.map(
        (o) => o.terms.type === "tiered" && o.terms.tierMode,
      ),
    ).toEqual(["marginal", "all_units"]);
  });
  test("numbers are matched whole", () =>
    expect([
      hasNumber("$12.50", "2.50"),
      hasNumber("$1,250.00", "1250"),
      hasNumber("$2.5", "2.50"),
    ]).toEqual([false, true, true]));
});

describe("bill files", () => {
  test("only the separator of the first row splits the columns", () => {
    expect(
      parseBill(Buffer.from("Item,Qty,Total\nPick; pack,1,2.95"), {
        label: "Item",
        quantity: "Qty",
        total: "Total",
      })[0],
    ).toMatchObject({ label: "Pick; pack", total: $("2.95") });
  });
  const columns = {
      label: "Item",
      quantity: "Qty",
      total: "Total",
      date: "Date",
    },
    bill = (...rows: string[]) =>
      Buffer.from(["Item,Qty,Total,Date", ...rows].join("\n"));
  test("credits, thousands and total rows are understood", () =>
    expect(
      parseBill(
        bill(
          'Storage,42,"$1,756.00",3/31/2026',
          "Credit note,,-20.00,",
          "Total,,1736.00,",
        ),
        columns,
      ),
    ).toMatchObject([
      { quantity: 42, total: $("1756"), serviceDate: "2026-03-31" },
      { total: -$("20") },
    ]));
  test("a bad row is named, never skipped", () =>
    expect(() => parseBill(bill("Storage,42,abc,"), columns)).toThrow(
      new BadFile('Row 2: "abc" is not an amount'),
    ));
  test("dates are read month first, and impossible ones refused", () =>
    expect(
      ["03/04/2026", "25/04/2026", "2026-02-30", "soon"].map((d) =>
        parseDate(d),
      ),
    ).toEqual(["2026-03-04", "2026-04-25", null, null]));
  test("orders with one row per product are added up", () =>
    expect(
      parseOrders(Buffer.from("Order,Qty\nA,2\nA,1\nB,1"), {
        orderId: "Order",
        items: "Qty",
      }),
    ).toEqual(
      new Map([
        ["A", 3],
        ["B", 1],
      ]),
    ));
  test("text that looks like a formula cannot run in Excel", () =>
    expect(csvText([['=HYPERLINK("x")', "-5 note", "ok", -5]])).toContain(
      '"\'=HYPERLINK(""x"")",-5 note,ok,-5',
    ));
});

describe("the agent cannot hand in something untrue", () => {
  const facts = {
    dispute: {
      agreed: null,
      recovered: 0n,
      bill: { number: "20931", billed: BigInt($("1000")) },
      user: { isGuest: true, name: "Guest" },
      messages: [{ id: "m", kind: "reply", body: "We will credit $126.00." }],
      drafts: [],
    },
    groups: [
      {
        number: 1,
        charge: "Storage",
        reason: "wrong_price",
        findingIds: ["f1"],
        excluded: false,
        lines: 1,
        billed: $("756"),
        agreed: $("630"),
        difference: $("126"),
        rule: {
          terms: "$15.00 per pallet",
          quote: "Storage is $15.00 per pallet",
          page: 2,
        },
        examples: [],
      },
      {
        number: 2,
        charge: "Fuel",
        reason: "wrong_price",
        findingIds: ["f2"],
        excluded: false,
        lines: 1,
        billed: $("15"),
        agreed: $("12"),
        difference: $("3"),
        rule: null,
        examples: [],
      },
    ],
    claims: [],
    questions: [],
    total: $("129"),
    amounts: [],
    lineNumbers: new Set([160]),
  } as unknown as Facts;
  Object.assign(facts, { claims: facts.groups });
  const draft = (body: string) =>
    judge(
      "hand_in_draft",
      { subject: "Invoice 20931", body, attachments: ["evidence"] },
      facts,
      { eventId: "e", type: "created" },
    );
  test("a true email is accepted", () =>
    expect(
      draft(
        "Hello, storage on line 160 was billed at $756.00 instead of $630.00 (page 2). In total we were charged $129.00 too much.",
      ),
    ).toMatchObject({ kind: "draft" }));
  test.each([
    [
      "an invented amount",
      "Hello, we were charged $129.00 too much, plus $40.00 in bank fees.",
      "$40.00",
    ],
    [
      "a missing total",
      "Hello, storage was billed at $756.00 instead of the agreed $630.00.",
      "$129.00",
    ],
    [
      "a wrong line",
      "Hello, the mistake is on line 42. We were charged $129.00 too much.",
      "line 42",
    ],
    [
      "a wrong page",
      "Hello, see page 9. We were charged $129.00 too much on this bill.",
      "page 9",
    ],
    [
      "a placeholder",
      "Hello [Vendor Name], we were charged $129.00 too much on this bill.",
      "placeholder",
    ],
  ])("%s is sent back", (_, body, reason) =>
    expect(draft(body)).toContain(reason),
  );

  const reading = (r: object) =>
    judge(
      "hand_in_reading",
      {
        summary: "ok",
        amount: null,
        answer: {
          subject: "Re",
          body: "Thank you. Please also look at the fuel surcharge on this bill.",
        },
        ...r,
      },
      facts,
      { eventId: "e", type: "reply", messageId: "m" },
    );
  test('"accepted" for less than the total is only part', () =>
    expect(reading({ outcome: "accepted", amount: "$126.00" })).toMatchObject({
      outcome: "partly_accepted",
      amount: $("126"),
    }));
  test("a credit the vendor never named is sent back", () =>
    expect(
      reading({ outcome: "partly_accepted", amount: "$120.00" }),
    ).toContain("does not appear"));
  test("line breaks the AI wrote as text become real ones, in first emails and in answers", () => {
    expect(
      draft(
        "Hello,\\n\\nWe were charged $129.00 too much on this bill.\\nThanks",
      ),
    ).toMatchObject({
      body: "Hello,\n\nWe were charged $129.00 too much on this bill.\nThanks",
    });
    expect(
      reading({
        outcome: "refused",
        answer: {
          subject: "Re",
          body: "Hello,\\r\\n\\r\\nPlease look at the storage charge on this bill again.",
        },
      }),
    ).toMatchObject({
      answer: {
        body: "Hello,\n\nPlease look at the storage charge on this bill again.",
      },
    });
  });
  test("the total of one kind of charge may be used, even when it has several findings", () => {
    const more = {
      ...facts,
      groups: [
        ...facts.groups.filter((g) => !g.excluded),
        {
          ...facts.groups[0]!,
          number: 9,
          reason: "duplicate",
          difference: $("5"),
        },
      ],
    } as unknown as Facts;
    expect(chargeTotals(more.groups)).toContainEqual({
      charge: "Storage",
      total: $("131"),
    });
    expect(
      unknownAmounts("Storage was $131.00 too much, not $132.00.", more),
    ).toEqual(["$132.00"]);
  });
  test("dropping a charge is only ever suggested", () =>
    expect(
      judge("suggest_leaving_out", { groups: [2] }, facts, {
        eventId: "e",
        type: "rewrite",
        note: "x",
      }),
    ).toEqual({ kind: "leave_out", findingIds: ["f2"], amount: $("3") }));
  test("the plain email passes the same checks", () => {
    const t = templateEmail(facts, "created");
    expect(
      judge("hand_in_draft", t, facts, { eventId: "e", type: "created" }),
    ).toMatchObject({ kind: "draft" });
  });
});
