import { getDocumentProxy } from "unpdf";

/** A problem the user can act on. Trying again will not help. */
export class UnreadableFile extends Error {}

const MAX_PAGES = 60;
/** A file with fewer characters than this is most likely a scan. */
const MIN_CHARACTERS = 80;

/** A bit of text and where it stands on the page. */
type Piece = {
  text: string;
  x: number;
  /** Height on the page. In a PDF it grows upwards. */
  y: number;
  width: number;
  fontSize: number;
};

/**
 * The text of each page, line by line. A PDF only stores pieces of text with a position,
 * so lines are rebuilt from them. Wide gaps become " | ", which keeps a price in a table beside its service.
 */
export async function readPages(data: Uint8Array): Promise<string[]> {
  const pdf = await openPdf(data);
  if (pdf.numPages > MAX_PAGES) {
    throw new UnreadableFile(
      `This PDF has more than ${MAX_PAGES} pages. Upload only the pages about prices.`,
    );
  }

  const pages: string[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const pieces = await readPieces(page);
    const lines = groupIntoLines(pieces);
    pages.push(lines.map(joinLine).join("\n"));
  }

  const characters = pages.join("").replace(/\s/g, "").length;
  if (characters < MIN_CHARACTERS) {
    throw new UnreadableFile(
      "This looks like a scan, so there is no text to read. Upload the original PDF instead.",
    );
  }
  return pages;
}

type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;
type Page = Awaited<ReturnType<Pdf["getPage"]>>;

async function openPdf(data: Uint8Array): Promise<Pdf> {
  try {
    return await getDocumentProxy(new Uint8Array(data));
  } catch (e) {
    if (e instanceof Error && /password/i.test(e.name + e.message)) {
      throw new UnreadableFile(
        "This PDF is locked with a password. Save a copy without the password and upload that.",
      );
    }
    throw new UnreadableFile("This file could not be opened as a PDF.");
  }
}

async function readPieces(page: Page): Promise<Piece[]> {
  const { items } = await page.getTextContent();
  const pieces: Piece[] = [];
  for (const item of items) {
    if (!("str" in item) || !item.str.trim()) continue;

    // Six numbers describe the position. The last two are x and y, the fourth is the height of the text.
    const [, , , height, x, y] = item.transform;
    pieces.push({
      text: item.str,
      x,
      y,
      width: item.width,
      fontSize: Math.abs(height) || 10,
    });
  }
  return pieces;
}

/** Pieces at almost the same height belong to one line. */
function groupIntoLines(pieces: Piece[]): Piece[][] {
  const topToBottom = pieces.toSorted((a, b) => b.y - a.y || a.x - b.x);
  const lines: Piece[][] = [];
  for (const piece of topToBottom) {
    const line = lines.at(-1);
    const isSameLine =
      line && Math.abs(line[0]!.y - piece.y) < piece.fontSize * 0.4;
    if (isSameLine) line.push(piece);
    else lines.push([piece]);
  }
  return lines;
}

function joinLine(line: Piece[]): string {
  let text = "";
  let previous: Piece | undefined;
  for (const piece of line.toSorted((a, b) => a.x - b.x)) {
    if (previous) text += separator(previous, piece);
    text += piece.text.trim();
    previous = piece;
  }
  return text;
}

/** What belongs between two pieces: a new column, a new word, or nothing when they are parts of one word. */
function separator(left: Piece, right: Piece): string {
  const gap = right.x - (left.x + left.width);
  if (gap > right.fontSize * 1.6) return " | ";

  const hasOwnSpace = /\s$/.test(left.text) || /^\s/.test(right.text);
  if (gap > right.fontSize * 0.12 || hasOwnSpace) return " ";
  return "";
}
