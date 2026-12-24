import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";

export type Block =
  | { heading: string }
  | { text: string }
  | { small: string }
  | { table: string[][]; widths: number[] }
  | { pageBreak: true };

const WIDTH = 595;
const HEIGHT = 842;
const MARGIN = 64;
const INK = rgb(0.1, 0.08, 0.17);
const LINE_SPACING = 1.45;
const TABLE = { size: 10.5, lineHeight: 14 };

/** Lays out a simple contract, with real tables, so the reader is tested on the thing PDFs lose most easily. */
export async function makePdf(
  title: string,
  blocks: Block[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const body = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(title);

  let page: PDFPage;
  /** Where the next thing goes. PDF positions count up from the bottom of the page. */
  let y: number;
  const startPage = () => {
    page = pdf.addPage([WIDTH, HEIGHT]);
    y = HEIGHT - MARGIN;
  };
  const makeRoom = (height: number) => {
    if (y - height < MARGIN) startPage();
  };

  const write = (text: string, font: PDFFont, size: number, after: number) => {
    for (const line of wrap(text, font, size, WIDTH - 2 * MARGIN)) {
      makeRoom(size * LINE_SPACING);
      page.drawText(line, { x: MARGIN, y: y - size, size, font, color: INK });
      y -= size * LINE_SPACING;
    }
    y -= after;
  };

  const drawRow = (row: string[], widths: number[], isHead: boolean) => {
    const font = isHead ? bold : body;
    const cells = row.map((cell, column) =>
      wrap(cell, font, TABLE.size, widths[column]! - 12),
    );
    const mostLines = Math.max(...cells.map((lines) => lines.length));
    const height = mostLines * TABLE.lineHeight + 9;
    makeRoom(height);

    let x = MARGIN;
    cells.forEach((lines, column) => {
      lines.forEach((line, index) =>
        page.drawText(line, {
          x: x + 4,
          y: y - TABLE.lineHeight - index * TABLE.lineHeight,
          size: TABLE.size,
          font,
          color: INK,
        }),
      );
      x += widths[column]!;
    });
    y -= height;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: WIDTH - MARGIN, y },
      thickness: isHead ? 1 : 0.4,
      color: INK,
    });
  };

  startPage();
  write(title, bold, 19, 14);
  for (const block of blocks) {
    if ("pageBreak" in block) {
      startPage();
    } else if ("heading" in block) {
      makeRoom(60);
      y! -= 8;
      write(block.heading, bold, 12.5, 4);
    } else if ("text" in block) {
      write(block.text, body, 11.5, 8);
    } else if ("small" in block) {
      write(block.small, body, 9, 5);
    } else {
      block.table.forEach((row, index) =>
        drawRow(row, block.widths, index === 0),
      );
      y! -= 14;
    }
  }

  const pages = pdf.getPages();
  pages.forEach((numbered, index) =>
    numbered.drawText(`Page ${index + 1} of ${pages.length}`, {
      x: WIDTH / 2 - 24,
      y: 34,
      size: 8.5,
      font: body,
      color: INK,
    }),
  );
  return pdf.save();
}

/** Breaks text into lines that fit the width. */
function wrap(
  text: string,
  font: PDFFont,
  size: number,
  width: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(longer, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  lines.push(line);
  return lines;
}
