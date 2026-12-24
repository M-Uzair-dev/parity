import { fillForm } from "../ai";
import { currencyIn, type Terms } from "../pricing";
import { amendmentInstructions, INSTRUCTIONS } from "./prompt";
import { ContractForm } from "./rule-form";
import { toChargeKey, verifyRule, type ReadRule } from "./verify-rule";

/**
 * Reads the price rules from a contract: the AI fills in a form for each price, then code checks every form.
 * `existing` holds the known charges when the document changes an earlier contract.
 */
export async function readRules(
  pages: string[],
  existing: { charge: string; name: string }[] = [],
  currency = currencyIn(pages.join("\n")) ?? "USD",
): Promise<ReadRule[]> {
  const document = pages
    .map((text, i) => `--- Page ${i + 1} ---\n${text}`)
    .join("\n\n");
  const { rules: forms } = await fillForm(
    ContractForm,
    "contract_rules",
    INSTRUCTIONS + amendmentInstructions(existing),
    document,
  );

  const charges = [
    ...existing.map((e) => e.charge),
    ...forms.map((form) => toChargeKey(form.charge)),
  ];
  const rules = forms.map((form) => verifyRule(form, pages, charges, currency));
  return withoutRepeats(rules);
}

/**
 * The AI sometimes lists one step of a volume price again as a plain price.
 * A charge could then be matched to the wrong rule, so the plain one is removed.
 */
export function withoutRepeats(rules: ReadRule[]): ReadRule[] {
  return rules.filter((rule) => {
    if (rule.terms?.type !== "per_unit") return true;

    const { unitPrice } = rule.terms;
    const repeatsATier = rules.some(
      (other) =>
        other !== rule &&
        quotesSameClause(other, rule) &&
        possibleTerms(other).some((terms) => hasTierPrice(terms, unitPrice)),
    );
    return !repeatsATier;
  });
}

function quotesSameClause(a: ReadRule, b: ReadRule): boolean {
  if (a.page !== b.page) return false;

  const simplify = (quote: string) =>
    quote
      .toLowerCase()
      .replace(/[^a-z0-9.]/g, "")
      .replace(/\.+$/, "");
  const quoteA = simplify(a.sourceQuote);
  const quoteB = simplify(b.sourceQuote);
  return quoteA.includes(quoteB) || quoteB.includes(quoteA);
}

/** The terms of a rule, and those of every answer to its question. */
function possibleTerms(rule: ReadRule): Terms[] {
  const fromQuestion = rule.question?.options.map((o) => o.terms) ?? [];
  return rule.terms ? [rule.terms, ...fromQuestion] : fromQuestion;
}

const hasTierPrice = (terms: Terms, price: number) =>
  terms.type === "tiered" &&
  terms.tiers.some((tier) => tier.unitPrice === price);
