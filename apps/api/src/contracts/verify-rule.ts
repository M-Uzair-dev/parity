import { formatRate, type Currency } from "../pricing";
import { BadRule, buildTerms, type PricedTerms } from "./build-terms";
import {
  addMissingRow,
  digitsOnly,
  eitherUnit,
  findQuotePage,
  weightLimit,
} from "./quote-checks";
import type { PricedForm, RuleFormValue } from "./rule-form";

/** Asked when a clause has more than one meaning. Each option is a complete rule. */
export type Question = {
  text: string;
  options: ({ label: string } & PricedTerms)[];
};

/** A rule as it is saved: ready to use, waiting for an answer, or left for a person. */
export type ReadRule = Partial<PricedTerms> & {
  charge: string;
  name: string;
  sourceQuote: string;
  page: number;
  status: "ready" | "needs_answer" | "unsupported";
  problem: string | null;
  question: Question | null;
};

/** Checks one form the AI filled in against the contract itself. Whatever fails goes to a person. */
export function verifyRule(
  form: RuleFormValue,
  pages: string[],
  charges: string[],
  currency: Currency = "USD",
): ReadRule {
  const page = findQuotePage(form.sourceQuote, pages, form.page);
  const quote =
    page === null ? form.sourceQuote : completeQuote(form, pages[page - 1]!);

  const basics = {
    charge: toChargeKey(form.charge),
    name: form.name.trim().slice(0, 80) || form.charge,
    sourceQuote: quote.trim().replace(/\s*\|\s*/g, " | "),
    page: page ?? nearestPage(form.page, pages.length),
  };
  const checkByHand = (problem: string): ReadRule => ({
    ...basics,
    status: "unsupported",
    problem,
    question: null,
  });

  if (page === null) {
    return checkByHand(
      "This quote could not be found in the contract, so the price is not trusted. Check it by hand.",
    );
  }
  if (form.type === "unsupported" && !form.question) {
    return checkByHand(
      form.problem?.trim() || "This clause does not fit any price type.",
    );
  }

  const price = (priced: PricedForm) =>
    priceFromQuote(priced, { quote, charges, currency });
  try {
    const question =
      askWhichUnit(form, quote, currency, price) ??
      askWhichMeaning(form, price);
    if (question) {
      return { ...basics, status: "needs_answer", problem: null, question };
    }
    return {
      ...basics,
      ...price(form),
      status: "ready",
      problem: null,
      question: null,
    };
  } catch (e) {
    if (e instanceof BadRule) {
      return checkByHand(`${e.message}. Check it by hand.`);
    }
    throw e;
  }
}

/** "Pick & Pack" becomes "pick_pack". */
export function toChargeKey(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60);
  return key || "other";
}

const nearestPage = (page: number, pageCount: number) =>
  Math.min(Math.max(page, 1), pageCount);

/** First-item and extra-item prices are often on two table rows. The quote needs both. */
function completeQuote(form: RuleFormValue, pageText: string): string {
  if (form.type !== "first_plus_additional") return form.sourceQuote;

  const prices = [form.price, form.additionalPrice].map(digitsOnly);
  return addMissingRow(form.sourceQuote, pageText, prices);
}

/** Builds the price and checks that every number in it comes from the quote. */
function priceFromQuote(
  form: PricedForm,
  contract: { quote: string; charges: string[]; currency: Currency },
): PricedTerms {
  const appliesTo = form.appliesTo?.map(toChargeKey) ?? null;
  const priced = buildTerms({ ...form, appliesTo }, contract);

  const limit = weightLimit(contract.quote);
  if (limit && priced.terms.type === "per_unit") {
    return { ...priced, terms: { ...priced.terms, limit } };
  }
  return priced;
}

/** "per order or item" could mean either, so the user decides. */
function askWhichUnit(
  form: RuleFormValue,
  quote: string,
  currency: Currency,
  price: (form: PricedForm) => PricedTerms,
): Question | null {
  const units = eitherUnit(quote);
  if (!units) return null;

  const perUnitForm =
    form.type === "per_unit"
      ? form
      : form.question?.options.find((o) => o.rule.type === "per_unit")?.rule;
  if (!perUnitForm) return null;

  const options = units.map((unit) => {
    const priced = price({ ...perUnitForm, unit });
    const unitPrice =
      priced.terms.type === "per_unit"
        ? formatRate(priced.terms.unitPrice, currency)
        : "";
    return { label: `${unitPrice} for each ${unit}`, ...priced };
  });
  return {
    text: `Is this charged for each ${units[0]} or for each ${units[1]}?`,
    options,
  };
}

/** Keeps the AI's question only when its options really lead to different prices. */
function askWhichMeaning(
  form: RuleFormValue,
  price: (form: PricedForm) => PricedTerms,
): Question | null {
  if (!form.question) return null;

  const options = form.question.options.map((option) => ({
    label: plainLabel(option.label),
    ...price(option.rule),
  }));
  const differentPrices = new Set(
    options.map((o) =>
      JSON.stringify([o.terms, o.effectiveFrom, o.effectiveTo]),
    ),
  );
  if (options.length < 2 || differentPrices.size < options.length) return null;
  return { text: form.question.text.trim(), options };
}

const TECHNICAL_START =
  /^(marginal|all[ _]units|tiered|incremental)\s*(\([^)]*\))?\s*[:-]\s*/i;

/** "Marginal: first 100 cost $1.10" becomes "First 100 cost $1.10". */
function plainLabel(label: string): string {
  const text = label.trim().replace(TECHNICAL_START, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
