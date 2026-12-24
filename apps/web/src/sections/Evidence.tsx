"use client";

import { useEffect, useMemo, useState } from "react";
import {
  auditLines,
  explainPrice,
  formatMoney,
  parseMoney,
  priceFor,
  type BillLine,
  type Finding,
} from "@/pricing";
import { AlertCircle, CheckCircle, Undo } from "@/components/icons";
import { useReady } from "@/components/use-ready";
import { SAMPLE_LINES, SAMPLE_RULES } from "@/content/sample-bill";

const asTyped = (line: BillLine) => formatMoney(line.billedTotal).slice(1);
const START = Object.fromEntries(
  SAMPLE_LINES.map((l) => [l.lineId, asTyped(l)]),
);

type Status = "over" | "under" | "match" | "review";
const statusOf = (f?: Finding): Status =>
  !f
    ? "match"
    : f.difference === null
      ? "review"
      : f.difference > 0
        ? "over"
        : "under";
const resultOf = (f?: Finding) =>
  !f
    ? "Matches"
    : f.difference === null
      ? "Review"
      : f.difference > 0
        ? `+${formatMoney(f.difference)}`
        : `${formatMoney(-f.difference)} under`;

export function Evidence() {
  const [typed, setTyped] = useState(START);
  const [lines, setLines] = useState(SAMPLE_LINES);
  const [selected, setSelected] = useState("2");
  const ready = useReady();
  // a field may already have focus by the time the page can respond
  useEffect(() => {
    const id = document.activeElement?.id;
    if (id?.startsWith("line-")) setSelected(id.slice(5));
  }, []);

  const audit = useMemo(() => auditLines(lines, SAMPLE_RULES), [lines]);
  const findingFor = (id: string) =>
    audit.findings.find((f) => f.lineId === id);
  const overs = audit.findings.filter((f) => (f.difference ?? 0) > 0).length;

  const change = (id: string, text: string) => {
    setSelected(id);
    setTyped((t) => ({ ...t, [id]: text }));
    const money = parseMoney(text);
    if (money !== null)
      setLines((all) =>
        all.map((l) => (l.lineId === id ? { ...l, billedTotal: money } : l)),
      );
  };
  const reset = () => {
    setTyped(START);
    setLines(SAMPLE_LINES);
    setSelected("2");
  };

  return (
    <section id="evidence" className="py-20 lg:py-28">
      <div className="shell">
        <div>
          <h2 className="text-heading">Change a number. See the proof.</h2>
          <p className="text-lead mt-4 max-w-[32em] text-soft">
            This sample bill is checked in your browser as you type. Try
            correcting a price, or make one worse.
          </p>
        </div>

        <div className="mt-12 grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
          <div className="rounded-[28px] bg-paper p-4 shadow-[0_40px_80px_-50px_rgb(60_60_140/0.5)] sm:p-7">
            <div>
              <div className="flex flex-wrap items-end justify-between gap-4 px-2">
                <div data-testid="evidence-total" aria-live="polite">
                  <p className="text-sm text-soft">
                    Overcharged on {overs} of {lines.length} lines
                  </p>
                  <p className="text-[2.75rem] leading-none font-semibold tracking-tight">
                    {formatMoney(audit.overcharged)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={reset}
                  className="flex h-11 items-center gap-2 rounded-full border border-line px-5 text-[15px] font-medium transition-colors hover:bg-mist"
                >
                  <Undo className="size-4.5" />
                  Reset
                </button>
              </div>
              <div aria-hidden className="mt-5 flex gap-1.5 px-2">
                {lines.map((l) => (
                  <span
                    key={l.lineId}
                    className={`h-7 flex-1 rounded-[4px] transition-colors duration-300 ${{ over: "bg-over", under: "bg-sky", match: "bg-[#dbe1ee]", review: "bg-amber" }[statusOf(findingFor(l.lineId))]}`}
                  />
                ))}
              </div>

              <ul className="mt-6">
                {lines.map((line, i) => {
                  const finding = findingFor(line.lineId),
                    status = statusOf(finding),
                    text = typed[line.lineId]!;
                  const bad = parseMoney(text) === null,
                    on = selected === line.lineId,
                    id = `line-${line.lineId}`;
                  return (
                    <li
                      key={line.lineId}
                      onClick={() => setSelected(line.lineId)}
                      data-on={on}
                      className="grid cursor-pointer grid-cols-[1fr_6.75rem] items-center gap-x-3 rounded-xl px-2 py-1.5 transition-colors data-[on=true]:bg-mist sm:grid-cols-[1fr_7.5rem_6.5rem] sm:px-3"
                    >
                      <label
                        htmlFor={id}
                        className="cursor-pointer leading-tight"
                      >
                        {line.label}
                        <span className="block text-sm text-soft sm:hidden">
                          {resultOf(finding)}
                        </span>
                      </label>
                      <span className="relative">
                        <span
                          aria-hidden
                          className="amount pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-sm text-soft"
                        >
                          $
                        </span>
                        <input
                          id={id}
                          aria-label={`Billed amount for line ${i + 1}`}
                          aria-invalid={bad || undefined}
                          aria-describedby={bad ? `${id}-help` : undefined}
                          inputMode="decimal"
                          autoComplete="off"
                          value={text}
                          readOnly={!ready}
                          onFocus={() => setSelected(line.lineId)}
                          onChange={(e) => change(line.lineId, e.target.value)}
                          className="amount h-11 w-full rounded-lg border border-[#8b87a0] bg-paper pr-3 pl-6 text-right text-sm aria-invalid:border-over"
                        />
                      </span>
                      <span
                        className={`amount text-right text-sm max-sm:hidden ${{ over: "font-medium text-over", under: "text-[#1c66a3]", match: "text-match", review: "text-review" }[status]}`}
                      >
                        {resultOf(finding)}
                      </span>
                      {bad && (
                        <p
                          id={`${id}-help`}
                          className="col-span-full pt-1.5 text-right text-sm text-over"
                        >
                          Enter an amount such as 3.30
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
          <Proof
            line={lines.find((l) => l.lineId === selected)!}
            finding={findingFor(selected)}
          />
        </div>
      </div>
    </section>
  );
}

function Proof({
  line,
  finding,
}: {
  line: BillLine;
  finding: Finding | undefined;
}) {
  const rule = SAMPLE_RULES.find((r) => r.charge === line.charge);
  const status = statusOf(finding);
  const heading =
    finding?.reason === "duplicate"
      ? "Billed twice"
      : {
          over: "Overcharged",
          under: "Undercharged",
          match: "Matches the contract",
          review: "No contract basis",
        }[status];
  const expected = finding
    ? finding.expectedAmount
    : rule
      ? priceFor(rule, line.actualQuantity ?? 0)
      : null;

  return (
    <div
      data-testid="proof"
      className="rounded-[28px] bg-[radial-gradient(100%_70%_at_100%_0%,#a7dcfd,transparent_70%),radial-gradient(90%_60%_at_0%_10%,#cbc2ff,transparent_70%)] bg-[#e3eafb] p-5 sm:p-7 lg:sticky lg:top-8"
    >
      <div>
        <p
          className={`flex items-center gap-2.5 font-semibold ${{ over: "text-[#a3101d]", under: "text-[#134e80]", match: "text-[#0f5c38]", review: "text-[#6d4700]" }[status]}`}
        >
          {status === "match" ? (
            <CheckCircle className="size-5.5" />
          ) : (
            <AlertCircle className="size-5.5" />
          )}
          {heading}
        </p>
        <h3 className="text-title mt-2">{line.label}</h3>

        {rule ? (
          <blockquote className="relative mt-6 rounded-sm bg-paper p-6 shadow-[0_24px_50px_-28px_rgb(60_60_140/0.6)]">
            <p className="text-lg leading-snug">
              &ldquo;{rule.sourceQuote}&rdquo;
            </p>
            <footer className="mt-3 text-sm text-soft">
              Page {rule.page} of the contract
            </footer>
          </blockquote>
        ) : (
          <p className="mt-6 rounded-sm border-[1.5px] border-dashed border-[#b98a22] bg-review-wash p-6 leading-snug">
            No clause in the contract mentions this fee. Ask the warehouse where
            it comes from before you pay it.
          </p>
        )}

        <dl className="mt-6 grid grid-cols-[1fr_auto] gap-y-2.5">
          {rule && (
            <>
              <dt className="col-span-2 text-sm text-soft">
                How it was worked out
              </dt>
              <dd className="amount col-span-2 mb-2 text-[15px]">
                {finding?.calculation ??
                  explainPrice(rule, line.actualQuantity ?? 0)}
              </dd>
            </>
          )}
          <dt>Billed</dt>
          <dd className="amount text-right">{formatMoney(line.billedTotal)}</dd>
          {expected !== null && (
            <>
              <dt>Agreed</dt>
              <dd className="amount text-right">{formatMoney(expected)}</dd>
            </>
          )}
          {finding?.difference != null && (
            <>
              <dt className="border-t border-ink/20 pt-2.5 font-semibold">
                Difference
              </dt>
              <dd className="amount border-t border-ink/20 pt-2.5 text-right font-semibold">
                {finding.difference > 0
                  ? formatMoney(finding.difference)
                  : `${formatMoney(-finding.difference)} under`}
              </dd>
            </>
          )}
        </dl>
      </div>
    </div>
  );
}
