export type FileColumn = { name: string; /** A column needs a name of its own to be chosen. */ usable: boolean; cells: string[] };

/** The columns of a CSV file in their real order, with their first three rows. Quoted commas and line breaks stay in their cell. */
export async function readPreview(file: File): Promise<FileColumn[]> {
  const text = (await file.slice(0, 64_000).text()).replace(/^\uFEFF/, ''), first = text.split(/\r?\n/).find(l => l.trim()) ?? '';
  const mark = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = [];
  let row = [''], quoted = false;
  const finish = () => { if (row.some(c => c.trim())) rows.push(row.map(c => c.trim())); row = ['']; };
  for (let i = 0; i < text.length && rows.length < 4; i++) {
    const c = text[i]!;
    if (c === '"') { if (quoted && text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = !quoted; }
    else if (c === mark && !quoted) row.push('');
    else if ((c === '\n' || c === '\r') && !quoted) finish();
    else row[row.length - 1] += c;
  }
  if (rows.length < 4) finish();
  const [names = [], ...data] = rows;
  // When a name is used twice, the check reads the last one.
  return names.map((name, i) => ({ name, usable: !!name && names.lastIndexOf(name) === i, cells: data.map(r => r[i] ?? '') }));
}
