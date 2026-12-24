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
export type Columns<S extends Spec> = { [K in keyof S]?: string };

/** Columns that hold neither a line total nor a count, whatever else their name says. */
const OTHER = /\b(tax|vat|discount|rate|price|each)\b/;
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Picks the likeliest header for each field. Earlier names win, and a header is used once. */
export function guessColumns<S extends Spec>(
  spec: S,
  headers: string[],
  saved: Columns<S> = {},
): Columns<S> {
  const free = new Set(headers),
    out: Columns<S> = {};
  const take = (key: keyof S, header: string | undefined) => {
    if (header && free.has(header) && !out[key]) {
      out[key] = header;
      free.delete(header);
    }
  };
  for (const key of Object.keys(spec)) take(key, saved[key]);
  for (const [key, { names }] of Object.entries(spec))
    for (const name of names)
      take(
        key,
        headers.find((h) => free.has(h) && plain(h) === name),
      );
  // then longer names around a known one, such as "Order Number / Reference"
  const around = (name: string) =>
    name.includes(" ") || name === "description" || name === "quantity";
  for (const [key, { names }] of Object.entries(spec))
    for (const name of names.filter(around))
      take(
        key,
        headers.find(
          (h) =>
            free.has(h) &&
            ` ${plain(h)} `.includes(` ${name} `) &&
            !OTHER.test(plain(h)),
        ),
      );
  return out;
}

/** The row with the column names. Many exports put a title and invoice details above it. */
export function headerRow(rows: string[][], spec: Spec): number {
  const top = rows.slice(0, 40),
    scores = top.map((r) => Object.keys(guessColumns(spec, r)).length),
    best = Math.max(0, ...scores);
  if (best >= 2) return scores.indexOf(best);
  const filled = top.map((r) => r.filter((c) => c.trim()).length),
    widest = Math.max(0, ...filled);
  return Math.max(
    filled.findIndex((n) => n >= 2 && n >= widest / 2),
    0,
  );
}
export const missingColumns = <S extends Spec>(spec: S, columns: Columns<S>) =>
  Object.entries(spec)
    .filter(([k, s]) => s.required && !columns[k])
    .map(([, s]) => s.title);
