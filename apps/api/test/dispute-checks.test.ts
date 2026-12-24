import { describe, expect, test } from "vitest";
import { unknownAmounts } from "../src/disputes/email-checks";
import { chargeTotals, type Facts } from "../src/disputes/facts";
import { judge } from "../src/disputes/judge";
import { templateEmail } from "../src/disputes/template-email";
import { parseMoney } from "../src/pricing";

const money = (text: string) => parseMoney(text)!;

describe("the agent cannot hand in something untrue", () => {
  const facts = {
    dispute: {
      agreed: null,
      recovered: 0n,
      bill: { number: "20931", billed: BigInt(money("1000")) },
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
        billed: money("756"),
        agreed: money("630"),
        difference: money("126"),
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
        billed: money("15"),
        agreed: money("12"),
        difference: money("3"),
        rule: null,
        examples: [],
      },
    ],
    claims: [],
    questions: [],
    total: money("129"),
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
      amount: money("126"),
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
          difference: money("5"),
        },
      ],
    } as unknown as Facts;
    expect(chargeTotals(more.groups)).toContainEqual({
      charge: "Storage",
      total: money("131"),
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
    ).toEqual({ kind: "leave_out", findingIds: ["f2"], amount: money("3") }));

  test("the plain email passes the same checks", () => {
    const t = templateEmail(facts, "created");
    expect(
      judge("hand_in_draft", t, facts, { eventId: "e", type: "created" }),
    ).toMatchObject({ kind: "draft" });
  });
});
