/** A whole number of 1/10,000 dollar, so $3.30 is 33000. Never a fraction. */
export type Money = number;

const CENT = 100;

/** Reads an amount as typed, digit by digit. Returns null when it is not a valid, non-negative amount. */
export function parseMoney(text: string): Money | null {
  const match = /^\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,4}))?$/.exec(text.trim());
  if (!match) return null;
  const whole = match[1]!.replaceAll(',', '');
  if (whole.length > 10) return null;
  return Number(whole + (match[2] ?? '').padEnd(4, '0'));
}

/** Rounds to the nearest cent, half a cent away from zero. */
export function roundToCents(money: Money): Money {
  return Math.sign(money) * Math.floor((Math.abs(money) + CENT / 2) / CENT) * CENT || 0;
}

export function formatMoney(money: Money): string {
  const cents = Math.abs(roundToCents(money)) / CENT;
  const whole = Math.floor(cents / 100).toLocaleString('en-US');
  return `${money < 0 && cents > 0 ? '-' : ''}$${whole}.${String(cents % 100).padStart(2, '0')}`;
}
