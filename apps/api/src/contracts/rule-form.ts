import {
  currencyIn,
  CURRENCY_NAME,
  parseMoney,
  type Currency,
  type Money,
  type Terms,
} from "../pricing";
import { z } from "zod";

/** The fixed form the AI fills in. Prices stay as text: code turns them into money. */
const type = z.enum([
  "flat",
  "per_unit",
  "first_plus_additional",
  "tiered",
  "percentage",
  "minimum",
  "unsupported",
]);
const tiers = z.array(
  z.object({
    upTo: z
      .number()
      .int()
      .nullable()
      .describe("Last unit this price covers. Null for the final tier"),
    price: z.string(),
  }),
);
const tierMode = z
  .enum(["marginal", "all_units"])
  .describe(
    "marginal: each unit pays the price of its own band. all_units: the monthly total decides one price for every unit",
  );

const Priced = z.object({
  type,
  price: z
    .string()
    .nullable()
    .describe(
      'Copied exactly with its currency sign, such as "$2.50" or "£2.50". For first_plus_additional this is the first item. Null for tiered and percentage',
    ),
  additionalPrice: z
    .string()
    .nullable()
    .describe("Only for first_plus_additional: the price of each further item"),
  unit: z
    .string()
    .nullable()
    .describe(
      'Singular: item, order, return, pallet, carton, hour, label. Keep a word that narrows it, such as "returned item". For per_unit and tiered',
    ),
  tiers: tiers.nullable().describe("Only for tiered, lowest first"),
  tierMode: tierMode.nullable(),
  percent: z
    .string()
    .nullable()
    .describe('Only for percentage, such as "12.5"'),
  appliesTo: z
    .array(z.string())
    .nullable()
    .describe(
      "For percentage and minimum: the `charge` keys it is based on. Empty when it covers all other charges",
    ),
  effectiveFrom: z
    .string()
    .nullable()
    .describe("YYYY-MM-DD, only if the text gives a start date for this price"),
  effectiveTo: z
    .string()
    .nullable()
    .describe("YYYY-MM-DD, only if the text gives an end date for this price"),
});
export type PricedForm = z.infer<typeof Priced>;

export const RuleForm = Priced.extend({
  charge: z
    .string()
    .describe(
      "Short snake_case key for the service, such as pick_pack, storage_pallet, returns, receiving, account_management, fuel_surcharge, monthly_minimum",
    ),
  name: z
    .string()
    .describe('Plain name of the service, such as "Pick and pack"'),
  sourceQuote: z
    .string()
    .describe(
      "The clause or whole table row, copied word for word, including its prices",
    ),
  page: z.number().int(),
  problem: z
    .string()
    .nullable()
    .describe("Only for unsupported: one plain sentence on why no type fits"),
  question: z
    .object({
      text: z
        .string()
        .describe("One short plain question about the unclear point"),
      options: z.array(
        z.object({
          label: z.string(),
          rule: Priced.describe("The whole rule if this option is chosen"),
        }),
      ),
    })
    .nullable()
    .describe(
      "Only when the clause can fairly be read in more than one way that changes the price",
    ),
});
export const ContractForm = z.object({ rules: z.array(RuleForm) });
export type RuleFormValue = z.infer<typeof RuleForm>;

export type Built = {
  terms: Terms;
  effectiveFrom: string | null;
  effectiveTo: string | null;
};
export type Question = { text: string; options: ({ label: string } & Built)[] };
export class BadRule extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (s: string) =>
  DATE.test(s) &&
  !Number.isNaN(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s);
const day = (value: string | null) => {
  if (!value) return null;
  if (!isDate(value)) throw new BadRule("One of the dates is not valid");
  return value;
};

/** Turns a filled form into a rule that can be calculated, or says what is wrong. `seen` checks each number against the contract. */
export function buildTerms(
  form: PricedForm,
  charges: string[],
  currency: Currency = "USD",
  seen: (number: string) => boolean = () => true,
): Built {
  const need = (value: string | null | undefined, what: string) => {
    if (!value?.trim()) throw new BadRule(`The ${what} is missing`);
    return value.trim();
  };
  const money = (value: string | null, what: string): Money => {
    const text = need(value, what),
      amount = parseMoney(text),
      named = currencyIn(text);
    if (amount === null) throw new BadRule(`"${text}" is not a price`);
    if (named && named !== currency)
      throw new BadRule(
        `"${text}" is not in ${CURRENCY_NAME[currency]}, the currency of this contract`,
      );
    if (!seen(text.replace(/[^\d.]/g, "")))
      throw new BadRule(
        `The price ${text} does not appear in the quoted clause`,
      );
    return amount;
  };
  const others = () => {
    const keys = form.appliesTo ?? [],
      unknown = keys.find((k) => !charges.includes(k));
    if (unknown)
      throw new BadRule(
        `It is based on "${unknown.replaceAll("_", " ")}", which has no rule here`,
      );
    return keys;
  };
  const terms = (): Terms => {
    switch (form.type) {
      case "flat":
        return { type: "flat", amount: money(form.price, "price") };
      case "per_unit":
        return {
          type: "per_unit",
          unitPrice: money(form.price, "price"),
          unit: need(form.unit, "unit"),
        };
      case "first_plus_additional":
        return {
          type: "first_plus_additional",
          firstPrice: money(form.price, "first price"),
          additionalPrice: money(form.additionalPrice, "additional price"),
        };
      case "tiered": {
        const list = (form.tiers ?? []).map((t) => ({
          upTo: t.upTo,
          unitPrice: money(t.price, "price"),
        }));
        if (list.length < 2)
          throw new BadRule("A tiered price needs at least two tiers");
        list.forEach((t, i) => {
          if (
            (t.upTo === null) !== (i === list.length - 1) ||
            (i > 0 && t.upTo !== null && t.upTo <= list[i - 1]!.upTo!)
          )
            throw new BadRule(
              "The tiers must go from lowest to highest, and the last one has no upper limit",
            );
        });
        if (!form.tierMode)
          throw new BadRule(
            "It is not clear whether the lower price covers every unit or only the extra ones",
          );
        return {
          type: "tiered",
          tierMode: form.tierMode,
          tiers: list,
          unit: need(form.unit, "unit"),
        };
      }
      case "percentage": {
        const text = need(form.percent, "percentage").replace(/%$/, "").trim();
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(text))
          throw new BadRule(`"${text}" is not a percentage`);
        if (!seen(text))
          throw new BadRule(
            `The percentage ${text}% does not appear in the quoted clause`,
          );
        return {
          type: "percentage",
          rate: Math.round(Number(text) * 100),
          appliesTo: others(),
        };
      }
      case "minimum":
        return {
          type: "minimum",
          amount: money(form.price, "amount"),
          appliesTo: others(),
        };
      case "unsupported":
        throw new BadRule("This clause does not fit any price type");
    }
  };
  const built = {
    terms: terms(),
    effectiveFrom: day(form.effectiveFrom),
    effectiveTo: day(form.effectiveTo),
  };
  if (
    built.effectiveFrom &&
    built.effectiveTo &&
    built.effectiveFrom > built.effectiveTo
  )
    throw new BadRule("The start date is after the end date");
  return built;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9.%]/g, "");
/** The page a quote is really on, or null when it is nowhere in the document. Spacing and punctuation do not matter. */
export function findQuote(
  quote: string,
  pages: string[],
  claimed: number,
): number | null {
  const wanted = plain(quote);
  if (wanted.length < 6) return null;
  const has = (n: number) => plain(pages[n - 1] ?? "").includes(wanted);
  if (has(claimed)) return claimed;
  const at = pages.findIndex((_, i) => has(i + 1));
  return at < 0 ? null : at + 1;
}
/** Whether a number stands on its own in a text: 2.50 is not found in 12.50, but 2.5 matches 2.50. */
export function hasNumber(text: string, number: string): boolean {
  return (
    text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []
  ).some((n) => Number(n) === Number(number));
}

const AT_MOST =
  /(?:up to|not (?:to )?exceed(?:ing)?|not? more than|at most|max(?:imum)?(?: of)?|capped at|cap of|limited to)[^\d.;,|]{0,40}$/i;
/** The words around a number that is only a limit, such as "up to £95". Null when the text gives it as a fixed price at least once. */
export function onlyLimit(quote: string, number: string): string | null {
  const text = quote.replace(/(\d),(?=\d{3})/g, "$1").replace(/\s+/g, " ");
  const spots = [...text.matchAll(/\d+(?:\.\d+)?/g)]
    .filter((m) => Number(m[0]) === Number(number))
    .map((m) => {
      const before = AT_MOST.exec(text.slice(0, m.index)),
        after =
          /^ ?(?:%|per ?cent)?( ?(?:or less|at most|max(?:imum)?\b|cap\b))?/i.exec(
            text.slice(m.index + m[0].length),
          )!;
      return before || after[1]
        ? (before?.[0] ?? /[^\w\s]?$/.exec(text.slice(0, m.index))![0]) +
            m[0] +
            after[0]
        : null;
    });
  return spots.length && spots.every((s) => s) ? spots[0]!.trim() : null;
}

/** The heaviest parcel a price covers, from words such as "per parcel up to 2 kg". */
export const weightLimit = (quote: string) =>
  /\bup to (\d+(?:\.\d+)?\s*(?:kg|kilos?|kilograms?|g|grams?|lbs?|pounds?|oz|ounces?))\b/i.exec(
    quote.replace(/\s+/g, " "),
  )?.[1] ?? null;

const THING =
  "((?:[a-z-]+ )?)(order|shipment|parcel|item|unit|piece|carton|pallet|line|sku)s?";
const EITHER = new RegExp(
  `\\b(?:per|each|every) ${THING} or (?:per |each |every )?${THING}\\b`,
  "i",
);
/** Two different things one price could count, such as "per affected order or item". The narrowing word stays with items: only the vendor knows how many were affected. */
export function eitherUnit(quote: string): [string, string] | null {
  const m = EITHER.exec(quote.replace(/\s+/g, " ").toLowerCase());
  if (!m) return null;
  const [, narrow = "", one = "", narrowToo = "", two = ""] = m,
    kind = (u: string) =>
      /order|shipment|parcel/.test(u)
        ? "order"
        : /item|unit|piece|sku/.test(u)
          ? "item"
          : u;
  const name = (u: string, word: string) => (kind(u) === "item" ? word + u : u);
  return kind(one) === kind(two)
    ? null
    : [name(one, narrow), name(two, narrowToo || narrow)];
}

/** Table rows for the first and the extra items often stand below each other. Adds the neighbouring row that holds the missing price. */
export function withNeighbour(
  quote: string,
  page: string,
  numbers: string[],
): string {
  if (numbers.every((n) => hasNumber(quote, n))) return quote;
  const lines = page.split("\n"),
    wanted = plain(quote),
    missing = numbers.filter((n) => !hasNumber(quote, n));
  const at = lines.findIndex((l) => plain(l).includes(wanted));
  if (at < 0) return quote;
  const near = [1, -1, 2, -2, 3, -3]
    .map((d) => at + d)
    .find(
      (i) =>
        lines[i] &&
        /\b(additional|extra|further|subsequent|first|each other)\b/i.test(
          lines[i],
        ) &&
        missing.every((n) => hasNumber(lines[i]!, n)),
    );
  return near === undefined
    ? quote
    : [at, near]
        .sort((a, b) => a - b)
        .map((i) => lines[i])
        .join("; ");
}
