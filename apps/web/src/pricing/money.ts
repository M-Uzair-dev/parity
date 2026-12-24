/** A whole number of 1/10,000 dollar, pound or euro, so $3.30 is 33000. Never a fraction. */
export type Money = number;
export type Currency = "USD" | "GBP" | "EUR";
export const SIGN: Record<Currency, string> = { USD: "$", GBP: "£", EUR: "€" };
export const CURRENCY_NAME: Record<Currency, string> = {
  USD: "dollars",
  GBP: "pounds",
  EUR: "euros",
};

const NAMES: Record<Currency, RegExp> = {
  USD: /\$|\bUSD\b|\bUS dollars\b/gi,
  GBP: /£|\bGBP\b|\bpounds sterling\b/gi,
  EUR: /€|\bEUR\b|\beuros\b/gi,
};
/** The currency a text mentions most, or null when it names none. */
export function currencyIn(text: string): Currency | null {
  const counts = (Object.keys(NAMES) as Currency[])
    .map((c) => [c, text.match(NAMES[c])?.length ?? 0] as const)
    .sort((a, b) => b[1] - a[1]);
  return counts[0]![1] ? counts[0]![0] : null;
}

const CENT = 100;

/** Reads an amount as typed, digit by digit. Returns null when it is not a valid, non-negative amount. */
export function parseMoney(text: string): Money | null {
  const match =
    /^(?:US\$|USD|GBP|EUR|[$£€])?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?\s*(?:USD|GBP|EUR)?$/i.exec(
      text.trim(),
    );
  if (!match) return null;
  const whole = match[1]!.replaceAll(",", "");
  if (whole.length > 10) return null;
  return Number(whole + (match[2] ?? "").padEnd(4, "0"));
}

/** Rounds to the nearest cent, half a cent away from zero. */
export function roundToCents(money: Money): Money {
  return (
    Math.sign(money) * Math.floor((Math.abs(money) + CENT / 2) / CENT) * CENT ||
    0
  );
}

export function formatMoney(money: Money, currency: Currency = "USD"): string {
  const cents = Math.abs(roundToCents(money)) / CENT;
  const whole = Math.floor(cents / 100).toLocaleString("en-US");
  return `${money < 0 && cents > 0 ? "-" : ""}${SIGN[currency]}${whole}.${String(cents % 100).padStart(2, "0")}`;
}

/** A unit price in full, so $0.125 is not shown as $0.13. */
export function formatRate(money: Money, currency: Currency = "USD"): string {
  if (money % CENT === 0) return formatMoney(money, currency);
  const digits = String(Math.abs(money)).padStart(5, "0");
  return `${money < 0 ? "-" : ""}${SIGN[currency]}${Number(digits.slice(0, -4)).toLocaleString("en-US")}.${digits.slice(-4).replace(/0+$/, "")}`;
}

/** Like parseMoney, but also reads credits written as -12.00, $-12.00 or (12.00). */
export function parseSignedMoney(text: string): Money | null {
  const t = text.trim().replace("\u2212", "-");
  const negative = /^\(.+\)$/.test(t) || /^\D*-/.test(t);
  const money = parseMoney(negative ? t.replace(/[()-]/g, "") : t);
  return money === null ? null : negative ? -money || 0 : money;
}
