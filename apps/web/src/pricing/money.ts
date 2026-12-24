/** A whole number of 1/10,000 dollar, pound or euro, so $3.30 is 33000. Never a fraction. */
export type Money = number;
export type Currency = "USD" | "GBP" | "EUR";

export const SIGN: Record<Currency, string> = { USD: "$", GBP: "£", EUR: "€" };
export const CURRENCY_NAME: Record<Currency, string> = {
  USD: "dollars",
  GBP: "pounds",
  EUR: "euros",
};

/** How many money units make one cent. */
const CENT = 100;

const CURRENCY_WORDS: Record<Currency, RegExp> = {
  USD: /\$|\bUSD\b|\bUS dollars\b/gi,
  GBP: /£|\bGBP\b|\bpounds sterling\b/gi,
  EUR: /€|\bEUR\b|\beuros\b/gi,
};

/** The currency a text mentions most, or null when it names none. */
export function currencyIn(text: string): Currency | null {
  let winner: Currency | null = null;
  let mostMentions = 0;

  for (const currency of Object.keys(CURRENCY_WORDS) as Currency[]) {
    const mentions = text.match(CURRENCY_WORDS[currency])?.length ?? 0;
    if (mentions > mostMentions) {
      winner = currency;
      mostMentions = mentions;
    }
  }
  return winner;
}

/** An optional currency, then digits with or without thousands commas, then up to four decimals. */
const AMOUNT =
  /^(?:US\$|USD|GBP|EUR|[$£€])?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?\s*(?:USD|GBP|EUR)?$/i;

/** Turns "$1,250.50" into money. Returns null when the text is not a valid, non-negative amount. */
export function parseMoney(text: string): Money | null {
  const match = AMOUNT.exec(text.trim());
  if (!match) return null;

  const whole = match[1]!.replaceAll(",", "");
  const decimals = (match[2] ?? "").padEnd(4, "0");
  if (whole.length > 10) return null;

  // Joining the digits avoids decimal maths: "3" and "3000" become 33000.
  return Number(whole + decimals);
}

/** Like parseMoney, but also reads credits written as -12.00, $-12.00 or (12.00). */
export function parseSignedMoney(text: string): Money | null {
  const cleaned = text.trim().replace("\u2212", "-");
  const isInBrackets = /^\(.+\)$/.test(cleaned);
  const hasMinus = /^\D*-/.test(cleaned);
  if (!isInBrackets && !hasMinus) return parseMoney(cleaned);

  const money = parseMoney(cleaned.replace(/[()-]/g, ""));
  if (money === null || money === 0) return money;
  return -money;
}

/** Rounds to the nearest cent, half a cent away from zero. */
export function roundToCents(money: Money): Money {
  const cents = Math.floor((Math.abs(money) + CENT / 2) / CENT);
  if (cents === 0) return 0;
  return Math.sign(money) * cents * CENT;
}

/** 33000 becomes "$3.30". */
export function formatMoney(money: Money, currency: Currency = "USD"): string {
  const totalCents = Math.abs(roundToCents(money)) / CENT;
  const whole = Math.floor(totalCents / 100).toLocaleString("en-US");
  const cents = String(totalCents % 100).padStart(2, "0");
  const minus = money < 0 && totalCents > 0 ? "-" : "";
  return `${minus}${SIGN[currency]}${whole}.${cents}`;
}

/** A unit price in full, so $0.125 is not shown as $0.13. */
export function formatRate(money: Money, currency: Currency = "USD"): string {
  if (money % CENT === 0) return formatMoney(money, currency);

  const digits = String(Math.abs(money)).padStart(5, "0");
  const whole = Number(digits.slice(0, -4)).toLocaleString("en-US");
  const decimals = digits.slice(-4).replace(/0+$/, "");
  const minus = money < 0 ? "-" : "";
  return `${minus}${SIGN[currency]}${whole}.${decimals}`;
}
