import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";

export type Block =
  | { heading: string }
  | { text: string }
  | { small: string }
  | { table: string[][]; widths: number[] }
  | { pageBreak: true };

/** Lays out a simple contract, with real tables, so the reader is tested on the thing PDFs lose most easily. */
export async function makePdf(
  title: string,
  blocks: Block[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(),
    body = await pdf.embedFont(StandardFonts.TimesRoman),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.08, 0.17),
    W = 595,
    H = 842,
    M = 64;
  pdf.setTitle(title);
  let page = pdf.addPage([W, H]),
    y = H - M;
  const next = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const room = (h: number) => {
    if (y - h < M) next();
  };
  const wrap = (text: string, font: PDFFont, size: number, width: number) =>
    text.split(" ").reduce<string[]>((lines, word) => {
      const last = lines.at(-1),
        joined = last ? `${last} ${word}` : word;
      if (last !== undefined && font.widthOfTextAtSize(joined, size) <= width)
        lines[lines.length - 1] = joined;
      else lines.push(word);
      return lines;
    }, []);
  const write = (text: string, font: PDFFont, size: number, after: number) => {
    for (const line of wrap(text, font, size, W - 2 * M)) {
      room(size * 1.45);
      page.drawText(line, { x: M, y: y - size, size, font, color: ink });
      y -= size * 1.45;
    }
    y -= after;
  };
  write(title, bold, 19, 14);
  for (const b of blocks) {
    if ("pageBreak" in b) next();
    else if ("heading" in b) {
      room(60);
      y -= 8;
      write(b.heading, bold, 12.5, 4);
    } else if ("text" in b) write(b.text, body, 11.5, 8);
    else if ("small" in b) write(b.small, body, 9, 5);
    else
      b.table.forEach((row, i) => {
        const cells = row.map((c, k) =>
            wrap(c, i ? body : bold, 10.5, b.widths[k]! - 12),
          ),
          h = Math.max(...cells.map((c) => c.length)) * 14 + 9;
        room(h);
        let x = M;
        cells.forEach((lines, k) => {
          lines.forEach((l, n) =>
            page.drawText(l, {
              x: x + 4,
              y: y - 14 - n * 14,
              size: 10.5,
              font: i ? body : bold,
              color: ink,
            }),
          );
          x += b.widths[k]!;
        });
        y -= h;
        page.drawLine({
          start: { x: M, y },
          end: { x: W - M, y },
          thickness: i ? 0.4 : 1,
          color: ink,
        });
        if (i === b.table.length - 1) y -= 14;
      });
  }
  pdf
    .getPages()
    .forEach((p, i, all) =>
      p.drawText(`Page ${i + 1} of ${all.length}`, {
        x: W / 2 - 24,
        y: 34,
        size: 8.5,
        font: body,
        color: ink,
      }),
    );
  return pdf.save();
}
