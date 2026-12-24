import { getDocumentProxy } from "unpdf";

/** A problem the user can act on. Trying again will not help. */
export class UnreadableFile extends Error {}

type Piece = {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
};

/**
 * Text of each page, line by line. Pieces on the same height become one line and wide gaps become " | ",
 * so a price in a table stays beside the service it belongs to.
 */
export async function readPages(data: Uint8Array): Promise<string[]> {
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(data));
  } catch (e) {
    if (e instanceof Error && /password/i.test(e.name + e.message))
      throw new UnreadableFile(
        "This PDF is locked with a password. Save a copy without the password and upload that.",
      );
    throw new UnreadableFile("This file could not be opened as a PDF.");
  }
  if (pdf.numPages > 60)
    throw new UnreadableFile(
      "This PDF has more than 60 pages. Upload only the pages about prices.",
    );

  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    const pieces = items.flatMap((i): Piece[] =>
      "str" in i && i.str.trim()
        ? [
            {
              text: i.str,
              x: i.transform[4],
              y: i.transform[5],
              width: i.width,
              size: Math.abs(i.transform[3]) || 10,
            },
          ]
        : [],
    );
    const lines: Piece[][] = [];
    for (const p of pieces.sort((a, b) => b.y - a.y || a.x - b.x)) {
      const line = lines.at(-1);
      if (line && Math.abs(line[0]!.y - p.y) < p.size * 0.4) line.push(p);
      else lines.push([p]);
    }
    pages.push(
      lines
        .map((line) =>
          line
            .sort((a, b) => a.x - b.x)
            .reduce((text, p, i) => {
              const before = line[i - 1];
              if (!before) return p.text.trim();
              const gap = p.x - (before.x + before.width);
              return (
                text +
                (gap > p.size * 1.6
                  ? " | "
                  : gap > p.size * 0.12 ||
                      /\s$/.test(before.text) ||
                      /^\s/.test(p.text)
                    ? " "
                    : "") +
                p.text.trim()
              );
            }, ""),
        )
        .join("\n"),
    );
  }
  if (pages.join("").replace(/\s/g, "").length < 80)
    throw new UnreadableFile(
      "This looks like a scan, so there is no text to read. Upload the original PDF instead.",
    );
  return pages;
}
