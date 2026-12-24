"use client";

import { useEffect, useState } from "react";
import { allRows } from "@/lib/preview";
import { Problem } from "./kit";

const MOST = 2000;
const amount = /^[-(]?[$£€]?\d[\d,]*(\.\d+)?\)?$/;

/** What is in a chosen file, before it is uploaded: the pages of a PDF, or all rows of a table. */
export const FileView = ({ file }: { file: File }) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? (
    <Pages file={file} />
  ) : (
    <Rows file={file} />
  );

function Pages({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  if (!url) return null;
  // Phones cannot show a PDF inside a page, whatever they say, so they get the link alone.
  const inside =
    navigator.pdfViewerEnabled && matchMedia("(pointer: fine)").matches;
  return (
    <>
      {inside ? (
        <iframe
          src={`${url}#navpanes=0&view=FitH`}
          title={file.name}
          className="mb-4 h-[68svh] w-full rounded-xl border border-line bg-mist"
        />
      ) : (
        <p className="mb-5 text-soft">
          This device shows PDF files in its own reader.
        </p>
      )}
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={inside ? "link" : "btn btn-ink"}
      >
        Open in a new tab
      </a>
    </>
  );
}

function Rows({ file }: { file: File }) {
  const [rows, setRows] = useState<string[][] | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let left = false;
    allRows(file).then(
      (r) => left || setRows(r),
      () => left || setFailed(true),
    );
    return () => {
      left = true;
    };
  }, [file]);
  if (failed) return <Problem>This file could not be opened.</Problem>;
  if (!rows)
    return (
      <div
        role="status"
        aria-label="Loading"
        className="working mx-auto my-20 w-40"
      />
    );
  const [names = [], ...data] = rows,
    right = names.map(
      (_, i) =>
        data.some((r) => r[i]) &&
        data.every((r) => !r[i] || amount.test(r[i]!)),
    );
  return (
    <>
      <div
        tabIndex={0}
        role="region"
        aria-label={file.name}
        data-scrolls
        className="max-h-[68svh] overflow-auto rounded-xl border border-line"
      >
        <table className="w-full border-separate border-spacing-0 text-left text-[15px]">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 w-px border-b border-line bg-mist px-3 py-2.5 text-right font-normal text-soft"
              >
                Row
              </th>
              {names.map((n, i) => (
                <th
                  key={i}
                  scope="col"
                  className={`sticky top-0 border-b border-line bg-mist px-3 py-2.5 font-medium whitespace-nowrap ${right[i] ? "text-right" : ""}`}
                >
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.slice(0, MOST).map((r, n) => (
              <tr key={n} className="hover:bg-[#f7f6ff]">
                <td className="border-b border-line px-3 py-2 text-right text-soft tabular-nums">
                  {n + 1}
                </td>
                {names.map((_, i) => (
                  <td
                    key={i}
                    className={`border-b border-line px-3 py-2 whitespace-nowrap ${right[i] ? "text-right tabular-nums" : ""}`}
                  >
                    {r[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[15px] text-soft">
        {data.length > MOST
          ? `The first ${MOST.toLocaleString("en-US")} of ${data.length.toLocaleString("en-US")} rows`
          : `${data.length} ${data.length === 1 ? "row" : "rows"}`}
      </p>
    </>
  );
}
