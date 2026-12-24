/** Which columns a bill or order file needs, and the names warehouses usually give them. */
export const BILL_COLUMNS = {
  label: {
    title: "Description",
    required: true,
    names: [
      "description",
      "service",
      "charge",
      "item",
      "line item",
      "charge type",
      "service code",
      "code",
    ],
  },
  quantity: {
    title: "Quantity",
    required: true,
    names: ["quantity", "qty", "units", "count"],
  },
  total: {
    title: "Line total",
    required: true,
    names: [
      "total",
      "amount",
      "line total",
      "total amount",
      "charge amount",
      "extended",
      "net",
    ],
  },
  orderId: {
    title: "Order number",
    required: false,
    names: [
      "order id",
      "order number",
      "order",
      "order no",
      "order ref",
      "reference",
    ],
  },
  date: {
    title: "Date",
    required: false,
    names: ["date", "service date", "ship date", "shipped", "transaction date"],
  },
} as const;

export const ORDER_COLUMNS = {
  orderId: {
    title: "Order number",
    required: true,
    names: ["order id", "order number", "order", "order no", "name", "id"],
  },
  items: {
    title: "Item count",
    required: true,
    names: [
      "items",
      "item count",
      "quantity",
      "qty",
      "units",
      "lineitem quantity",
      "total items",
    ],
  },
} as const;

type Spec = Record<
  string,
  { title: string; required: boolean; names: readonly string[] }
>;
/** The header chosen for each field. */
export type Columns<S extends Spec> = { [K in keyof S]?: string };

/** Columns that hold neither a line total nor a count, whatever else their name says. */
const NEVER_A_TOTAL = /\b(tax|vat|discount|rate|price|each)\b/;

/** "Order_ID " and "order id" are the same header. */
const plain = (header: string) =>
  header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Picks the likeliest header for each field. Earlier names win, and a header is used once. */
export function guessColumns<S extends Spec>(
  spec: S,
  headers: string[],
  saved: Columns<S> = {},
): Columns<S> {
  const chosen: Columns<S> = {};
  const unused = new Set(headers);
  const fields = Object.entries(spec);

  const choose = (field: keyof S, header: string | undefined) => {
    if (!header || !unused.has(header) || chosen[field]) return;
    chosen[field] = header;
    unused.delete(header);
  };
  const findUnused = (matches: (header: string) => boolean) =>
    headers.find((header) => unused.has(header) && matches(plain(header)));

  // First, what the user chose last time.
  for (const [field] of fields) choose(field, saved[field]);

  // Then headers that are exactly one of the usual names.
  for (const [field, { names }] of fields) {
    for (const name of names) {
      choose(
        field,
        findUnused((header) => header === name),
      );
    }
  }

  // Then longer headers around a usual name, such as "Order Number / Reference".
  for (const [field, { names }] of fields) {
    for (const name of names) {
      if (!isClearInsideOthers(name)) continue;
      choose(
        field,
        findUnused(
          (header) =>
            ` ${header} `.includes(` ${name} `) && !NEVER_A_TOTAL.test(header),
        ),
      );
    }
  }
  return chosen;
}

/** A short name such as "item" could be part of any header, so it must match exactly. */
const isClearInsideOthers = (name: string) =>
  name.includes(" ") || name === "description" || name === "quantity";

/** The row with the column names. Many exports put a title and invoice details above it. */
export function headerRow(rows: string[][], spec: Spec): number {
  const top = rows.slice(0, 40);

  const recognised = top.map(
    (row) => Object.keys(guessColumns(spec, row)).length,
  );
  const mostRecognised = Math.max(0, ...recognised);
  if (mostRecognised >= 2) return recognised.indexOf(mostRecognised);

  // No familiar names, so take the first row that is at least half as wide as the widest one.
  const filled = top.map((row) => row.filter((cell) => cell.trim()).length);
  const widest = Math.max(0, ...filled);
  const first = filled.findIndex((n) => n >= 2 && n >= widest / 2);
  return Math.max(first, 0);
}

/** Titles of the required fields that have no column yet. */
export function missingColumns<S extends Spec>(
  spec: S,
  columns: Columns<S>,
): string[] {
  return Object.entries(spec)
    .filter(([field, { required }]) => required && !columns[field])
    .map(([, { title }]) => title);
}
