import {
  guessColumns,
  headerRow,
  type BILL_COLUMNS,
  type ORDER_COLUMNS,
} from "@/pricing";

export type FileColumn = {
  name: string;
  /** A column needs a name of its own to be chosen. */ usable: boolean;
  cells: string[];
};
export type Table = {
  /** What is sent to be checked: the file itself, or a plain CSV made from it. */
  file: File;
  /** The file as chosen, when a CSV had to be made from it. */
  original?: File;
  preview: FileColumn[];
};

const MARKS = [",", ";", "\t"];
/** Rows of a CSV file. Quoted commas and line breaks stay in their cell, and empty rows are left out. */
function csvRows(text: string, mark: string, limit = Infinity): string[][] {
  const rows: string[][] = [];
  let row = [""],
    quoted = false;
  const finish = () => {
    if (row.some((c) => c.trim())) rows.push(row.map((c) => c.trim()));
    row = [""];
  };
  for (let i = 0; i < text.length && rows.length < limit; i++) {
    const c = text[i]!;
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        row[row.length - 1] += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === mark && !quoted) row.push("");
    else if ((c === "\n" || c === "\r") && !quoted) finish();
    else row[row.length - 1] += c;
  }
  if (rows.length < limit) finish();
  return rows;
}

/** Excel on Windows still saves CSV files in an older alphabet, where a pound sign would otherwise be lost. */
function decode(bytes: ArrayBuffer): { text: string; plain: boolean } {
  try {
    return {
      text: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      plain: true,
    };
  } catch {
    return {
      text: new TextDecoder("windows-1252").decode(bytes),
      plain: false,
    };
  }
}

/** The separator that splits the first line best. */
const usualMark = (text: string) => {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  return MARKS.reduce((a, b) =>
    first.split(b).length > first.split(a).length ? b : a,
  );
};

/** Every row of a table from `readTable`, with the column names first. */
export async function allRows(file: File): Promise<string[][]> {
  const { text } = decode(await file.arrayBuffer());
  return csvRows(text, usualMark(text));
}

/** Excel keeps 0.35 x 3 as 1.0499999999999998, so numbers are cut to the four decimals money can have. */
const cell = (value: unknown) =>
  value == null
    ? ""
    : value instanceof Date
      ? value.toISOString().slice(0, 10)
      : typeof value === "number"
        ? String(Number(value.toFixed(4)))
        : String(value).trim();

/** Reads an Excel or CSV file, finds the row with the column names and shows its first three rows. */
export async function readTable(
  file: File,
  spec: typeof BILL_COLUMNS | typeof ORDER_COLUMNS,
): Promise<Table> {
  const known = (rows: string[][]) =>
    Object.keys(guessColumns(spec, rows[headerRow(rows, spec)] ?? [])).length;
  let rows: string[][],
    same = false;
  if (/\.xls[xm]$/i.test(file.name)) {
    const { default: readExcel } =
      await import("read-excel-file/universal-single-thread");
    const sheets = (await readExcel(file)).map((s) =>
      s.data.map((r) => r.map(cell)).filter((r) => r.some(Boolean)),
    );
    rows = sheets.reduce(
      (a, b) => (known(b) > known(a) ? b : a),
      sheets[0] ?? [],
    );
  } else {
    const { text, plain } = decode(await file.arrayBuffer());
    // the first line shows the separator, unless it is only a title
    const usual = usualMark(text),
      top = (m: string) => csvRows(text, m, 45);
    const mark = MARKS.reduce(
      (a, b) => (known(top(b)) > known(top(a)) ? b : a),
      usual,
    );
    same = plain && mark === usual && headerRow(top(mark), spec) === 0;
    rows = same ? top(mark) : csvRows(text, mark);
  }
  const [names = [], ...data] = rows.slice(headerRow(rows, spec));
  // When a name is used twice, the check reads the last one.
  const preview = names.map((name, i) => ({
    name,
    usable: !!name && names.lastIndexOf(name) === i,
    cells: data.slice(0, 3).map((r) => r[i] ?? ""),
  }));
  if (same) return { file, preview };
  const csv = [names, ...data]
    .map((r) =>
      names.map((_, i) => `"${(r[i] ?? "").replaceAll('"', '""')}"`).join(","),
    )
    .join("\n");
  return {
    file: new File([csv], file.name, { type: "text/csv" }),
    original: file,
    preview,
  };
}
