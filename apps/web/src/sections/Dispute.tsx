"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle, Clip, Copy, Undo } from "@/components/icons";
import { useReady } from "@/components/use-ready";
import { DRAFTS, TOTAL, hasUnknownAmount, type Tone } from "@/content/drafts";
import { SAMPLE_INVOICE } from "@/content/sample-bill";

const TONES: Tone[] = ["Simpler", "Shorter", "Firmer", "Friendlier"];

export function Dispute() {
  const [text, setText] = useState(DRAFTS.Original);
  const [tone, setTone] = useState<Tone | null>(null);
  const [past, setPast] = useState<{ text: string; tone: Tone | null }[]>([]);
  const [copied, setCopied] = useState<"no" | "yes" | "refused">("no");
  const box = useRef<HTMLTextAreaElement>(null);
  const ready = useReady();

  useEffect(() => {
    if (copied !== "yes") return;
    const timer = setTimeout(() => setCopied("no"), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const rewrite = (next: Tone) => {
    if (DRAFTS[next] === text) return;
    setPast((p) => [...p, { text, tone }]);
    setText(DRAFTS[next]);
    setTone(next);
    setCopied("no");
  };
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    setText(last.text);
    setTone(last.tone);
    setPast((p) => p.slice(0, -1));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      box.current?.focus();
      box.current?.select();
      setCopied("refused");
    }
  };

  return (
    <section className="py-20 lg:py-28">
      <div className="relative mx-auto w-[min(1408px,100%-1.5rem)] overflow-hidden rounded-[40px] bg-[radial-gradient(60%_80%_at_8%_0%,#b8acfb,transparent_70%),radial-gradient(60%_90%_at_100%_10%,#86d0fd,transparent_70%),radial-gradient(70%_70%_at_45%_110%,#ffbf93,transparent_70%)] bg-[#d3dcfa] px-5 py-14 sm:px-10 lg:px-16 lg:py-20">
        <div className="grid items-center gap-12 lg:grid-cols-[5fr_7fr] lg:gap-16">
          <div>
            <h2 className="text-heading">
              The email is written. You decide when it goes.
            </h2>
            <p className="text-lead mt-5 max-w-[26em]">
              Ask for a change, edit it yourself, then send it from your own
              inbox.
            </p>
            <div
              className="mt-8 flex flex-wrap gap-2.5"
              role="group"
              aria-label="Rewrite the email"
            >
              {TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tone === t}
                  onClick={() => rewrite(t)}
                  className="h-11 rounded-full bg-paper px-5 text-[15px] font-medium transition-colors hover:bg-[#ece9ff] aria-pressed:bg-ink aria-pressed:text-white"
                >
                  {t}
                </button>
              ))}
            </div>
            <p className="mt-6 text-sm">
              Prepared example. In the app you can ask for any change in your
              own words.
            </p>
          </div>

          <div className="rounded-[24px] bg-paper p-5 shadow-[0_50px_90px_-40px_rgb(50_40_130/0.6)] sm:p-7">
            <div>
              <div className="flex min-h-11 items-center justify-between gap-4 border-b border-line pb-3">
                <p className="font-semibold">
                  Invoice {SAMPLE_INVOICE.number}: {TOTAL} overcharged
                </p>
                {past.length > 0 && (
                  <button
                    type="button"
                    onClick={undo}
                    className="flex h-11 items-center gap-1.5 rounded-full px-3 text-[15px] font-medium hover:bg-mist"
                  >
                    <Undo className="size-4.5" />
                    Undo
                  </button>
                )}
              </div>
              <textarea
                ref={box}
                aria-label="Dispute email"
                value={text}
                readOnly={!ready}
                spellCheck={false}
                onChange={(e) => {
                  setText(e.target.value);
                  setTone(null);
                  setCopied("no");
                }}
                className="mt-4 field-sizing-content block max-h-[36rem] min-h-[24rem] w-full resize-none rounded-lg text-[16px] leading-relaxed"
              />
              {hasUnknownAmount(text) && (
                <p
                  role="status"
                  className="mt-3 rounded-xl bg-review-wash px-4 py-3 text-sm text-[#6d4700]"
                >
                  This doesn&rsquo;t match your findings ({TOTAL}).
                </p>
              )}
              <ul
                aria-label="Attachments"
                className="mt-5 flex flex-wrap gap-2 text-sm"
              >
                {["Evidence CSV", "Original bill", "Contract, page 4"].map(
                  (f) => (
                    <li
                      key={f}
                      className="flex items-center gap-1.5 rounded-lg bg-mist px-3 py-2"
                    >
                      <Clip className="size-4" />
                      {f}
                    </li>
                  ),
                )}
              </ul>
              <div className="mt-5 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={copy}
                  className="flex h-12 items-center gap-2.5 rounded-full bg-ink px-6 font-medium text-white transition-colors hover:bg-[#2c2450]"
                >
                  {copied === "yes" ? (
                    <>
                      <CheckCircle className="size-5 text-[#3bbf83]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-5" />
                      Copy email
                    </>
                  )}
                </button>
                <p role="status" className="text-sm">
                  {copied === "refused" && "Press Ctrl+C to copy"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
