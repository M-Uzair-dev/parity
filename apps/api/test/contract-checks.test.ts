import { describe, expect, test } from "vitest";
import { hasNumber } from "../src/contracts/quote-checks";
import type { RuleFormValue } from "../src/contracts/rule-form";
import { verifyRule } from "../src/contracts/verify-rule";
import { parseMoney } from "../src/pricing";

const money = (text: string) => parseMoney(text)!;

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
      terms: { type: "per_unit", unitPrice: money("15"), unit: "pallet" },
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
    ];
    // An option holds only the price, not where it was found.
    const {
      problem: _problem,
      question: _question,
      charge: _charge,
      name: _name,
      sourceQuote: _sourceQuote,
      page: _page,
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
