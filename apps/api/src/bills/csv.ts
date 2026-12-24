import { parse } from "csv-parse/sync";
import {
  BILL_COLUMNS,
  currencyIn,
  CURRENCY_NAME,
  missingColumns,
  ORDER_COLUMNS,
  parseSignedMoney,
  type Columns,
  type Currency,
  type Money,
} from "../pricing";

/** A problem with an uploaded file. The message is shown to the user. */
export class BadFile extends Error {}

export type ParsedLine = {
  label: string;
  orderId: string | null;
  serviceDate: string | null;
  quantity: number;
  total: Money;
};

type Row = Record<string, string>;
type BillColumns = Columns<typeof BILL_COLUMNS>;
type OrderColumns = Columns<typeof ORDER_COLUMNS>;

const MAX_ROWS = 20_000;

/** Nothing is skipped silently: a row that cannot be read stops the upload and is named. */
export function parseBill(
  data: Buffer,
  columns: BillColumns,
  currency: Currency = "USD",
): ParsedLine[] {
  const rows = readRows(data, "bill");
  checkColumns(rows, columns);
  checkCurrency(rows, columns.total!, currency);

  const lines: ParsedLine[] = [];
  const problems: string[] = [];
  rows.forEach((row, i) => {
    if (isTotalRow(row, columns)) return;
    const result = readLine(row, columns, currency);
    // Row 1 holds the column names, and people count from 1.
    if (typeof result === "string") problems.push(`Row ${i + 2}${result}`);
    else lines.push(result);
  });

  if (problems.length) throw new BadFile(summarise(problems));
  if (!lines.length) throw new BadFile("The bill has no charges");
  return lines;
}

/** Item count per order. Exports with one row per product are added up. */
export function parseOrders(
  data: Buffer,
  columns: OrderColumns,
): Map<string, number> {
  const rows = readRows(data, "order file");
  const missing = missingColumns(ORDER_COLUMNS, columns);
  if (missing.length) {
    throw new BadFile(
      `Order file: choose the column for ${missing.join(", ")}`,
    );
  }

  const orders = new Map<string, number>();
  rows.forEach((row, i) => {
    const orderId = row[columns.orderId!] ?? "";
    if (!orderId) return;

    const text = row[columns.items!] ?? "";
    const items = parseQuantity(text);
    if (items === null || items < 0 || !Number.isInteger(items)) {
      throw new BadFile(
        `Order file, row ${i + 2}: "${text}" is not an item count`,
      );
    }
    orders.set(orderId, (orders.get(orderId) ?? 0) + items);
  });
  if (!orders.size) throw new BadFile("The order file has no orders");
  return orders;
}

function readRows(data: Buffer, what: string): Row[] {
  let rows: Row[];
  try {
    rows = parse(data, {
      columns: (headers: string[]) => headers.map((h) => h.trim()),
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_quotes: true,
      delimiter: findDelimiter(data),
    });
  } catch (e) {
    const reason = e instanceof Error ? e.message : "";
    throw new BadFile(
      `The ${what} is not a readable CSV file. ${reason}`.trim(),
    );
  }
  if (!rows.length) throw new BadFile(`The ${what} has no rows`);
  if (rows.length > MAX_ROWS) {
    const limit = MAX_ROWS.toLocaleString("en-US");
    throw new BadFile(`The ${what} has more than ${limit} rows`);
  }
  return rows;
}

/** Excel saves CSV files with a comma, a semicolon or a tab, depending on the country. */
function findDelimiter(data: Buffer): string {
  const start = data.subarray(0, 64_000).toString("utf8");
  const firstLine = start.split(/\r?\n/).find((line) => line.trim()) ?? "";

  let best = ",";
  for (const candidate of [";", "\t"]) {
    const columns = firstLine.split(candidate).length;
    if (columns > firstLine.split(best).length) best = candidate;
  }
  return best;
}

function checkColumns(rows: Row[], columns: BillColumns) {
  const missing = missingColumns(BILL_COLUMNS, columns);
  if (missing.length) {
    throw new BadFile(`Choose the column for: ${missing.join(", ")}`);
  }
  for (const column of Object.values(columns)) {
    if (column && !(column in rows[0]!)) {
      throw new BadFile(`The bill has no column called "${column}"`);
    }
  }
}

function checkCurrency(rows: Row[], totalColumn: string, currency: Currency) {
  const totals = rows.map((row) => row[totalColumn]).join(" ");
  const found = currencyIn(`${totalColumn} ${totals}`);
  if (found && found !== currency) {
    throw new BadFile(
      `This bill is in ${CURRENCY_NAME[found]}, but the contract is in ${CURRENCY_NAME[currency]}. Choose the contract that belongs to it`,
    );
  }
}

const cell = (row: Row, column: string | undefined) =>
  (column && row[column]) || "";

/** Most bills end with a total row, which is not a charge. */
function isTotalRow(row: Row, columns: BillColumns): boolean {
  const label = cell(row, columns.label);
  if (/^(sub|grand )?\s*total\b/i.test(label)) return true;
  return !label && !cell(row, columns.quantity);
}

/** The line, or what is wrong with it as the end of a sentence that starts with "Row 5". */
function readLine(
  row: Row,
  columns: BillColumns,
  currency: Currency,
): ParsedLine | string {
  const label = cell(row, columns.label);
  if (!label) return " has no description";

  const totalText = cell(row, columns.total);
  const total = parseSignedMoney(totalText);
  if (total === null) return `: "${totalText}" is not an amount`;
  const isCredit = total < 0;

  const quantityText = cell(row, columns.quantity);
  const quantity = isCredit && !quantityText ? 1 : parseQuantity(quantityText);
  if (quantity === null || (quantity < 0 && !isCredit)) {
    return `: "${quantityText}" is not a quantity`;
  }

  const dateText = cell(row, columns.date);
  const serviceDate = parseDate(dateText, currency !== "USD");
  if (dateText && !serviceDate) return `: "${dateText}" is not a date`;

  return {
    label: label.slice(0, 200),
    orderId: cell(row, columns.orderId) || null,
    serviceDate,
    quantity: Math.abs(quantity),
    total,
  };
}

/** Names the first three problems and counts the others. */
function summarise(problems: string[]): string {
  const shown = problems.slice(0, 3).join(". ");
  const hidden = problems.length - 3;
  return hidden > 0 ? `${shown}. And ${hidden} more` : shown;
}

/** A number with at most three decimals, such as 1,250 or 6.5. */
function parseQuantity(text: string): number | null {
  const digits = text.replace(/,(?=\d{3})/g, "");
  return /^-?\d+(\.\d{1,3})?$/.test(digits) ? Number(digits) : null;
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/**
 * Reads 2026-11-03, 3 Nov 2026 and 11/03/2026 as YYYY-MM-DD.
 * With slashes the month comes first in the US and the day elsewhere, unless only one order is possible.
 */
export function parseDate(text: string, dayFirst = false): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (iso) return toDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const slashed = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(text);
  if (slashed) {
    const [first, second, year] = slashed.slice(1).map(Number) as [
      number,
      number,
      number,
    ];
    const [day, month] = dayFirst ? [first, second] : [second, first];
    return month > 12 ? toDate(year, day, month) : toDate(year, month, day);
  }

  const named = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4})\b/i.exec(text);
  if (named) {
    const month = MONTHS.indexOf(named[2]!.toLowerCase()) + 1;
    return toDate(Number(named[3]), month, Number(named[1]));
  }
  return null;
}

/** Null when there is no such day. JavaScript would turn 30 February into 2 March. */
function toDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealDay =
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isRealDay ? date.toISOString().slice(0, 10) : null;
}

type Cell = string | number | null;

/** Rows as a CSV file that Excel opens with the right characters. */
export function csvText(rows: Cell[][]): string {
  const byteOrderMark = "\uFEFF";
  const lines = rows.map((row) => row.map(csvCell).join(","));
  return `${byteOrderMark}${lines.join("\r\n")}\r\n`;
}

function csvCell(value: Cell): string {
  let text = value === null ? "" : String(value);
  // Text that starts like a formula gets a quote in front, so opening the file in Excel cannot run it.
  const looksLikeFormula = /^[=+@\t\r]|^-(?!\$?\d)/.test(text);
  if (typeof value === "string" && looksLikeFormula) text = `'${text}`;

  const needsQuotes = /[",\r\n]/.test(text);
  return needsQuotes ? `"${text.replaceAll('"', '""')}"` : text;
}
