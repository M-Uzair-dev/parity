import {
  currencyIn,
  CURRENCY_NAME,
  parseMoney,
  type Currency,
  type Money,
  type Terms,
  type Tier,
} from "../pricing";
import { isDate } from "../dates";
import { digitsOnly, hasNumber, limitWording } from "./quote-checks";
import type { PricedForm } from "./rule-form";

/** A price that can be calculated, and the dates it applies. */
export type PricedTerms = {
  terms: Terms;
  effectiveFrom: string | null;
  effectiveTo: string | null;
};

/** Why a filled form cannot become a price rule. The message is shown to the user. */
export class BadRule extends Error {}

type Contract = {
  /** The keys of every charge in the contract. */
  charges: string[];
  currency: Currency;
  /** The clause the form was read from. When given, every number must appear in it as a fixed price. */
  quote?: string;
};

/** Turns a filled form into a rule that can be calculated, or throws BadRule. */
export function buildTerms(form: PricedForm, contract: Contract): PricedTerms {
  const terms = termsFrom(form, contract);
  const effectiveFrom = readDate(form.effectiveFrom);
  const effectiveTo = readDate(form.effectiveTo);
  if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) {
    throw new BadRule("The start date is after the end date");
  }
  return { terms, effectiveFrom, effectiveTo };
}

function termsFrom(form: PricedForm, contract: Contract): Terms {
  switch (form.type) {
    case "flat":
      return {
        type: "flat",
        amount: readPrice(form.price, "price", contract),
      };
    case "per_unit":
      return {
        type: "per_unit",
        unitPrice: readPrice(form.price, "price", contract),
        unit: required(form.unit, "unit"),
      };
    case "first_plus_additional":
      return {
        type: "first_plus_additional",
        firstPrice: readPrice(form.price, "first price", contract),
        additionalPrice: readPrice(
          form.additionalPrice,
          "additional price",
          contract,
        ),
      };
    case "tiered": {
      const tiers = readTiers(form, contract);
      if (!form.tierMode) {
        throw new BadRule(
          "It is not clear whether the lower price covers every unit or only the extra ones",
        );
      }
      return {
        type: "tiered",
        tierMode: form.tierMode,
        tiers,
        unit: required(form.unit, "unit"),
      };
    }
    case "percentage":
      return {
        type: "percentage",
        rate: readPercentage(form.percent, contract),
        appliesTo: readAppliesTo(form, contract),
      };
    case "minimum":
      return {
        type: "minimum",
        amount: readPrice(form.price, "amount", contract),
        appliesTo: readAppliesTo(form, contract),
      };
    case "unsupported":
      throw new BadRule("This clause does not fit any price type");
  }
}

function required(value: string | null, what: string): string {
  const text = value?.trim();
  if (!text) throw new BadRule(`The ${what} is missing`);
  return text;
}

function readPrice(
  value: string | null,
  what: string,
  contract: Contract,
): Money {
  const text = required(value, what);
  const amount = parseMoney(text);
  if (amount === null) throw new BadRule(`"${text}" is not a price`);

  const currency = currencyIn(text);
  if (currency && currency !== contract.currency) {
    const expected = CURRENCY_NAME[contract.currency];
    throw new BadRule(
      `"${text}" is not in ${expected}, the currency of this contract`,
    );
  }

  if (!isInQuote(digitsOnly(text), contract.quote)) {
    throw new BadRule(`The price ${text} does not appear in the quoted clause`);
  }
  return amount;
}

function readTiers(form: PricedForm, contract: Contract): Tier[] {
  const tiers = (form.tiers ?? []).map((tier) => ({
    upTo: tier.upTo,
    unitPrice: readPrice(tier.price, "price", contract),
  }));
  if (tiers.length < 2) {
    throw new BadRule("A tiered price needs at least two tiers");
  }

  const limits = tiers.slice(0, -1).map((tier) => tier.upTo);
  const lastTier = tiers.at(-1)!;
  const isRising = limits.every(
    (limit, i) => limit !== null && (i === 0 || limit > limits[i - 1]!),
  );
  if (!isRising || lastTier.upTo !== null) {
    throw new BadRule(
      "The tiers must go from lowest to highest, and the last one has no upper limit",
    );
  }
  return tiers;
}

/** "12.5%" becomes 1250, in hundredths of a percent. */
function readPercentage(value: string | null, contract: Contract): number {
  const text = required(value, "percentage").replace(/%$/, "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) {
    throw new BadRule(`"${text}" is not a percentage`);
  }
  if (!isInQuote(text, contract.quote)) {
    throw new BadRule(
      `The percentage ${text}% does not appear in the quoted clause`,
    );
  }
  return Math.round(Number(text) * 100);
}

/** The charges a percentage or minimum is based on. Each one needs a rule of its own. */
function readAppliesTo(form: PricedForm, contract: Contract): string[] {
  const charges = form.appliesTo ?? [];
  const unknown = charges.find((charge) => !contract.charges.includes(charge));
  if (unknown) {
    const name = unknown.replaceAll("_", " ");
    throw new BadRule(`It is based on "${name}", which has no rule here`);
  }
  return charges;
}

function readDate(value: string | null): string | null {
  if (!value) return null;
  if (!isDate(value)) throw new BadRule("One of the dates is not valid");
  return value;
}

/** Prices typed by the user have no quote to check against. */
function isInQuote(number: string, quote: string | undefined): boolean {
  if (quote === undefined) return true;

  const limit = limitWording(quote, number);
  if (limit) {
    throw new BadRule(
      `The contract only gives a limit, "${limit}", and no fixed price`,
    );
  }
  return hasNumber(quote, number);
}
