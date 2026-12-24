import { expect, test } from "vitest";
import { formatMoney, parseMoney, roundToCents } from "../../src/pricing";

test.each([
  ["3.30", 33000],
  ["$1,234.50", 12345000],
  ["0.125", 1250],
  ["0", 0],
  [" 7 ", 70000],
  ["1234.5", 12345000],
])("parses %s", (text, money) => expect(parseMoney(text)).toBe(money));

test.each([
  "",
  " ",
  "abc",
  "-5",
  "1.23456",
  "1,23",
  "NaN",
  "1.2.3",
  ".",
  "1e3",
  "99999999999999",
])('rejects "%s"', (text) => expect(parseMoney(text)).toBeNull());

test.each([
  [33000, "$3.30"],
  [12345000, "$1,234.50"],
  [0, "$0.00"],
  [-2500, "-$0.25"],
  [1250, "$0.13"],
])("formats %d", (money, text) => expect(formatMoney(money)).toBe(text));

test("rounds half a cent up", () => {
  expect(roundToCents(1250)).toBe(1300);
  expect(roundToCents(1249)).toBe(1200);
});
