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
import { parse } from "csv-parse/sync";

export class BadFile extends Error {}
export type ParsedLine = {
  label: string;
  orderId: string | null;
  serviceDate: string | null;
  quantity: number;
  total: Money;
};
const MAX_ROWS = 20_000;

function rows(data: Buffer, what: string): Record<string, string>[] {
  let out: Record<string, string>[];
  const first =
    data
      .subarray(0, 64_000)
      .toString("utf8")
      .split(/\r?\n/)
      .find((l) => l.trim()) ?? "";
  const delimiter = [",", ";", "\t"].reduce((a, b) =>
    first.split(b).length > first.split(a).length ? b : a,
  );
  try {
    out = parse(data, {
      columns: (h: string[]) => h.map((x) => x.trim()),
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_quotes: true,
      delimiter,
    });
  } catch (e) {
    throw new BadFile(
      `The ${what} is not a readable CSV file. ${e instanceof Error ? e.message : ""}`.trim(),
    );
  }
  if (!out.length) throw new BadFile(`The ${what} has no rows`);
  if (out.length > MAX_ROWS)
    throw new BadFile(
      `The ${what} has more than ${MAX_ROWS.toLocaleString("en-US")} rows`,
    );
  return out;
}

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
/** Reads YYYY-MM-DD, 3 Nov 2026, and slashed dates: month first in the US, day first elsewhere, unless only one order is possible. */
export function parseDate(text: string, dayFirst = false): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text),
    slashed = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(text),
    named = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4})\b/i.exec(text);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (slashed) {
    [m, d, y] = [Number(slashed[1]), Number(slashed[2]), Number(slashed[3])];
    if (dayFirst) [m, d] = [d, m];
    if (m > 12) [m, d] = [d, m];
  } else if (named)
    [y, m, d] = [
      Number(named[3]),
      MONTHS.indexOf(named[2]!.toLowerCase()) + 1,
      Number(named[1]),
    ];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? date.toISOString().slice(0, 10)
    : null;
}
const parseQuantity = (text: string) => {
  const t = text.replace(/,(?=\d{3})/g, "");
  return /^-?\d+(\.\d{1,3})?$/.test(t) ? Number(t) : null;
};

/** Nothing is skipped silently: a row that cannot be read stops the upload and is named. */
export function parseBill(
  data: Buffer,
  columns: Columns<typeof BILL_COLUMNS>,
  currency: Currency = "USD",
): ParsedLine[] {
  const table = rows(data, "bill");
  const missing = missingColumns(BILL_COLUMNS, columns);
  if (missing.length)
    throw new BadFile(`Choose the column for: ${missing.join(", ")}`);
  for (const c of Object.values(columns))
    if (c && !(c in table[0]!))
      throw new BadFile(`The bill has no column called "${c}"`);
  const named = currencyIn(
    `${columns.total} ${table.map((r) => r[columns.total!]).join(" ")}`,
  );
  if (named && named !== currency)
    throw new BadFile(
      `This bill is in ${CURRENCY_NAME[named]}, but the contract is in ${CURRENCY_NAME[currency]}. Choose the contract that belongs to it`,
    );

  const problems: string[] = [],
    lines: ParsedLine[] = [];
  table.forEach((row, i) => {
    const at = `Row ${i + 2}`,
      get = (k: keyof typeof BILL_COLUMNS) =>
        columns[k] ? (row[columns[k]] ?? "") : "";
    const label = get("label"),
      total = parseSignedMoney(get("total")),
      quantityText = get("quantity"),
      dateText = get("date");
    // most bills end with a total row, which is not a charge
    if (/^(sub|grand )?\s*total\b/i.test(label) || (!label && !quantityText))
      return;
    const quantity =
        quantityText === "" && total !== null && total < 0
          ? 1
          : parseQuantity(quantityText),
      date = dateText ? parseDate(dateText, currency !== "USD") : null;
    if (!label) problems.push(`${at} has no description`);
    else if (total === null)
      problems.push(`${at}: "${get("total")}" is not an amount`);
    else if (quantity === null || (quantity < 0 && total >= 0))
      problems.push(`${at}: "${quantityText}" is not a quantity`);
    else if (dateText && !date)
      problems.push(`${at}: "${dateText}" is not a date`);
    else
      lines.push({
        label: label.slice(0, 200),
        orderId: get("orderId") || null,
        serviceDate: date,
        quantity: Math.abs(quantity),
        total,
      });
  });
  if (problems.length)
    throw new BadFile(
      problems.slice(0, 3).join(". ") +
        (problems.length > 3 ? `. And ${problems.length - 3} more` : ""),
    );
  if (!lines.length) throw new BadFile("The bill has no charges");
  return lines;
}

/** Item count per order. Exports with one row per product are added up. */
export function parseOrders(
  data: Buffer,
  columns: Columns<typeof ORDER_COLUMNS>,
): Map<string, number> {
  const table = rows(data, "order file"),
    missing = missingColumns(ORDER_COLUMNS, columns),
    orders = new Map<string, number>();
  if (missing.length)
    throw new BadFile(
      `Order file: choose the column for ${missing.join(", ")}`,
    );
  table.forEach((row, i) => {
    const id = row[columns.orderId!] ?? "",
      items = parseQuantity(row[columns.items!] ?? "");
    if (!id) return;
    if (items === null || items < 0 || !Number.isInteger(items))
      throw new BadFile(
        `Order file, row ${i + 2}: "${row[columns.items!] ?? ""}" is not an item count`,
      );
    orders.set(id, (orders.get(id) ?? 0) + items);
  });
  if (!orders.size) throw new BadFile("The order file has no orders");
  return orders;
}

/** Text that starts like a formula is quoted, so opening the file in Excel cannot run it. */
export const csvText = (rowsOut: (string | number | null)[][]) =>
  "\uFEFF" +
  rowsOut
    .map((r) =>
      r
        .map((cell) => {
          let s = cell === null ? "" : String(cell);
          if (typeof cell === "string" && /^[=+@\t\r]|^-(?!\$?\d)/.test(s))
            s = `'${s}`;
          return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
        })
        .join(","),
    )
    .join("\r\n") +
  "\r\n";
