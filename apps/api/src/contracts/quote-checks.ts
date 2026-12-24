/**
 * Checks on the exact words of a contract. The AI copies a clause as a quote,
 * and these functions find out whether the quote is real and what it says.
 */

const NUMBER = /\d+(?:\.\d+)?/g;

/** Keeps only what matters for comparing, so spacing and punctuation make no difference. */
const simplify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9.%]/g, "");

const oneLine = (text: string) => text.replace(/\s+/g, " ");

/** "1,250.00" becomes "1250.00". */
const withoutThousandsCommas = (text: string) =>
  text.replace(/(\d),(?=\d{3})/g, "$1");

/** "$1,250.00" becomes "1250.00". */
export const digitsOnly = (price: string | null) =>
  (price ?? "").replace(/[^\d.]/g, "");

/** The page a quote is really on, or null when it is nowhere in the contract. */
export function findQuotePage(
  quote: string,
  pages: string[],
  claimedPage: number,
): number | null {
  const wanted = simplify(quote);
  if (wanted.length < 6) return null;

  const isOnPage = (page: number) =>
    simplify(pages[page - 1] ?? "").includes(wanted);
  if (isOnPage(claimedPage)) return claimedPage;

  for (let page = 1; page <= pages.length; page++) {
    if (isOnPage(page)) return page;
  }
  return null;
}

/** Whether a number stands on its own in a text: 2.50 is not found in 12.50, but 2.5 matches 2.50. */
export function hasNumber(text: string, number: string): boolean {
  const numbers = withoutThousandsCommas(text).match(NUMBER) ?? [];
  return numbers.some((found) => Number(found) === Number(number));
}

const LIMIT_BEFORE =
  /(?:up to|not (?:to )?exceed(?:ing)?|not? more than|at most|max(?:imum)?(?: of)?|capped at|cap of|limited to)[^\d.;,|]{0,40}$/i;
const LIMIT_AFTER =
  /^ ?(?:%|per ?cent)?( ?(?:or less|at most|max(?:imum)?\b|cap\b))?/i;

/**
 * The words around a number that is only a limit, such as "up to £95".
 * Null when the text gives it as a fixed price at least once.
 */
export function limitWording(quote: string, number: string): string | null {
  const text = oneLine(withoutThousandsCommas(quote));
  let firstLimit: string | null = null;

  for (const mention of text.matchAll(NUMBER)) {
    if (Number(mention[0]) !== Number(number)) continue;

    const before = text.slice(0, mention.index);
    const after = text.slice(mention.index + mention[0].length);
    const limitBefore = LIMIT_BEFORE.exec(before)?.[0];
    const [wordsAfter, limitAfter] = LIMIT_AFTER.exec(after)!;
    if (!limitBefore && !limitAfter) return null;

    const currencySign = /[^\w\s]?$/.exec(before)![0];
    firstLimit ??= `${limitBefore ?? currencySign}${mention[0]}${wordsAfter}`;
  }
  return firstLimit && firstLimit.trim();
}

const UP_TO_WEIGHT =
  /\bup to (\d+(?:\.\d+)?\s*(?:kg|kilos?|kilograms?|g|grams?|lbs?|pounds?|oz|ounces?))\b/i;

/** The heaviest parcel a price covers, from words such as "per parcel up to 2 kg". */
export const weightLimit = (quote: string): string | null =>
  UP_TO_WEIGHT.exec(oneLine(quote))?.[1] ?? null;

const UNIT =
  "((?:[a-z-]+ )?)(order|shipment|parcel|item|unit|piece|carton|pallet|line|sku)s?";
const EITHER_UNIT = new RegExp(
  `\\b(?:per|each|every) ${UNIT} or (?:per |each |every )?${UNIT}\\b`,
  "i",
);

/**
 * Two different things one price could count, such as "per affected order or item".
 * Null when the clause names one thing, or two words for the same thing.
 */
export function eitherUnit(quote: string): [string, string] | null {
  const match = EITHER_UNIT.exec(oneLine(quote).toLowerCase());
  if (!match) return null;

  const [, firstWord = "", firstUnit = "", secondWord = "", secondUnit = ""] =
    match;
  if (kindOfUnit(firstUnit) === kindOfUnit(secondUnit)) return null;

  // "affected order or item" means affected items too. The word is only kept with items,
  // because only the vendor knows how many of them were affected.
  const nameOf = (word: string, unit: string) =>
    kindOfUnit(unit) === "item" ? word + unit : unit;
  return [
    nameOf(firstWord, firstUnit),
    nameOf(secondWord || firstWord, secondUnit),
  ];
}

function kindOfUnit(unit: string): string {
  if (["order", "shipment", "parcel"].includes(unit)) return "order";
  if (["item", "unit", "piece", "sku"].includes(unit)) return "item";
  return unit;
}

const FIRST_OR_EXTRA =
  /\b(additional|extra|further|subsequent|first|each other)\b/i;

/**
 * Tables often give the first item and the extra items a row each, and the AI quotes only one of them.
 * This adds the nearby row that holds the missing prices.
 */
export function addMissingRow(
  quote: string,
  pageText: string,
  prices: string[],
): string {
  const missing = prices.filter((price) => !hasNumber(quote, price));
  if (!missing.length) return quote;

  const rows = pageText.split("\n");
  const wanted = simplify(quote);
  const quotedRow = rows.findIndex((row) => simplify(row).includes(wanted));
  if (quotedRow < 0) return quote;

  // The closest rows first, below before above.
  for (const distance of [1, -1, 2, -2, 3, -3]) {
    const row = rows[quotedRow + distance];
    if (!row || !FIRST_OR_EXTRA.test(row)) continue;
    if (!missing.every((price) => hasNumber(row, price))) continue;

    const bothRows =
      distance > 0 ? [rows[quotedRow], row] : [row, rows[quotedRow]];
    return bothRows.join("; ");
  }
  return quote;
}
