/** Whether a text is a real calendar day written as YYYY-MM-DD. "2026-02-30" is not. */
export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  if (Number.isNaN(Date.parse(text))) return false;
  // JavaScript turns 30 February into 2 March, so the day must survive the round trip.
  return new Date(text).toISOString().startsWith(text);
}

/** The day before a YYYY-MM-DD date. */
export function dayBefore(date: string): string {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
