"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatMoney } from "@/pricing";
import { AlertCircle, CheckCircle, Clip, FileText } from "@/components/icons";
import { SAMPLE_RULES } from "@/content/sample-bill";
import { ROWS, SAMPLE_AUDIT } from "./hero-paint";

const STEPS: { title: string; text: string; screen: ReactNode }[] = [
  {
    title: "Upload the contract",
    text: "Add the PDF once for each warehouse. AI finds every pricing clause and keeps the page it came from.",
    screen: <ContractScreen />,
  },
  {
    title: "Approve the rules",
    text: "See each rule beside its clause. If the wording is unclear, Parity asks you once and remembers the answer.",
    screen: <RulesScreen />,
  },
  {
    title: "Check the bill",
    text: "Upload the bill, and your order export if you have it. Code recalculates every line, so the same bill always gives the same result.",
    screen: <BillScreen />,
  },
  {
    title: "Send the dispute",
    text: "Copy the email, attach the evidence and send it yourself. Paste the reply, and Parity drafts the follow-up.",
    screen: <DisputeScreen />,
  },
];

export function HowItWorks() {
  const [step, setStep] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const items = [...list.current!.children];
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setStep(items.indexOf(e.target));
      },
      { rootMargin: "-48% 0px -48% 0px" },
    );
    items.forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, []);

  return (
    <section id="how" className="shell py-20 lg:py-28">
      <h2 className="text-heading max-w-[12em]">
        From contract to credit in four steps.
      </h2>
      <div className="mt-12 lg:grid lg:grid-cols-[5fr_7fr] lg:gap-20">
        <ol ref={list}>
          {STEPS.map(({ title, text, screen }, i) => (
            <li
              key={title}
              aria-current={step === i ? "step" : undefined}
              className="group flex flex-col justify-center py-8 lg:min-h-[68vh] lg:py-0"
            >
              <div className="flex gap-5">
                <span
                  aria-hidden
                  className="text-title w-7 shrink-0 tabular-nums transition-colors duration-300 lg:text-soft lg:group-aria-[current=step]:text-ink"
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-title transition-colors duration-300 lg:text-soft lg:group-aria-[current=step]:text-ink">
                    {title}
                  </h3>
                  <p className="mt-2 max-w-[30em] text-soft">{text}</p>
                </div>
              </div>
              <div data-inline-screen aria-hidden className="mt-6 lg:hidden">
                <Stage>
                  <div className="grid place-items-center">{screen}</div>
                </Stage>
              </div>
            </li>
          ))}
        </ol>
        <div aria-hidden className="max-lg:hidden">
          <div className="sticky top-[calc(50vh-17.5rem)]">
            <Stage className="h-[35rem]">
              {STEPS.map(({ screen }, i) => (
                <div
                  key={i}
                  data-screen={i}
                  data-on={step === i}
                  className="absolute inset-0 grid place-items-center p-10 opacity-0 transition-[opacity,translate] duration-500 data-[on=false]:translate-y-5 data-[on=true]:opacity-100"
                >
                  {screen}
                </div>
              ))}
            </Stage>
          </div>
        </div>
      </div>
    </section>
  );
}

function Stage({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-[32px] bg-[radial-gradient(90%_80%_at_12%_8%,#cfc6ff,transparent_70%),radial-gradient(80%_90%_at_95%_20%,#9bdafd,transparent_72%),radial-gradient(80%_70%_at_30%_105%,#ffd2ad,transparent_70%)] bg-[#dfe8fb] max-lg:p-5 ${className}`}
    >
      {children}
    </div>
  );
}

function ContractScreen() {
  return (
    <div className="relative w-full max-w-[27rem]">
      <div className="rounded-sm bg-paper p-8 shadow-[0_34px_70px_-28px_rgb(60_60_140/0.55)]">
        <p className="flex items-center gap-2 text-sm text-soft">
          <FileText className="size-4.5" />
          northdock-contract.pdf
        </p>
        <p className="mt-6 text-lg font-semibold">4. Charges</p>
        <div className="mt-3 space-y-3 text-[15px] leading-relaxed">
          <p>
            <mark className="rounded-sm bg-[#d8d0ff] box-decoration-clone px-1 text-ink">
              {SAMPLE_RULES[0]!.sourceQuote}
            </mark>
          </p>
          <p>
            <mark className="rounded-sm bg-[#d8d0ff] box-decoration-clone px-1 text-ink">
              {SAMPLE_RULES[1]!.sourceQuote}
            </mark>
          </p>
          <p className="text-soft">
            Invoices are issued on the first working day of each month and are
            payable within 30 days.
          </p>
        </div>
      </div>
      <p className="pearl absolute -right-3 -bottom-5 flex items-center gap-2.5 rounded-2xl px-5 py-3 font-medium">
        <CheckCircle className="size-5 text-match" />
        {SAMPLE_RULES.length} pricing rules found
      </p>
    </div>
  );
}

function RulesScreen() {
  return (
    <div className="w-full max-w-[27rem] space-y-4">
      <div className="pearl rounded-3xl p-6">
        <div className="flex items-start justify-between gap-4">
          <p className="font-semibold">Pallet storage</p>
          <span className="flex items-center gap-1.5 text-sm font-medium text-match">
            <CheckCircle className="size-4.5" />
            Approved
          </span>
        </div>
        <p className="mt-3 text-3xl font-semibold tracking-tight">
          $15.00{" "}
          <span className="text-base font-normal tracking-normal text-soft">
            per pallet, per month
          </span>
        </p>
        <p className="mt-3 border-l-2 border-violet pl-3 text-sm text-soft">
          {SAMPLE_RULES[1]!.sourceQuote} Page 4.
        </p>
      </div>
      <div className="pearl rounded-3xl p-6">
        <p className="font-semibold">Pick and pack</p>
        <p className="mt-1">
          What does &ldquo;additional item&rdquo; mean here?
        </p>
        <div className="mt-4 space-y-2 text-[15px]">
          <p className="flex items-center gap-3 rounded-xl bg-ink px-4 py-3 font-medium text-white">
            <span className="grid size-4.5 place-items-center rounded-full border-2 border-white">
              <i className="size-2 rounded-full bg-white" />
            </span>
            Every extra unit in the box
          </p>
          <p className="flex items-center gap-3 rounded-xl border border-line bg-paper px-4 py-3">
            <span className="size-4.5 rounded-full border-2 border-[#a9a4bd]" />
            Every extra kind of product
          </p>
          <p className="flex items-center gap-3 rounded-xl border border-line bg-paper px-4 py-3">
            <span className="size-4.5 rounded-full border-2 border-[#a9a4bd]" />
            Not sure
          </p>
        </div>
      </div>
    </div>
  );
}

function BillScreen() {
  return (
    <div className="pearl w-full max-w-[28rem] rounded-3xl p-6 sm:p-7">
      <div className="flex items-end justify-between">
        <p className="leading-tight font-semibold">
          Invoice 20931
          <br />
          <span className="text-sm font-normal text-soft">
            Northdock Fulfilment
          </span>
        </p>
        <p className="text-right text-3xl leading-none font-semibold tracking-tight text-over">
          {formatMoney(SAMPLE_AUDIT.overcharged)}
        </p>
      </div>
      <ul className="mt-5 text-[15px]">
        {ROWS.map((r) => (
          <li
            key={r.line.lineId}
            className="flex items-center gap-3 border-t border-line py-2"
          >
            {r.status === "match" ? (
              <CheckCircle className="size-4.5 shrink-0 text-match" />
            ) : (
              <AlertCircle
                className={`size-4.5 shrink-0 ${r.status === "over" ? "text-over" : "text-[#b97a00]"}`}
              />
            )}
            <span className="min-w-0 flex-1 truncate">{r.line.label}</span>
            <span
              className={`text-sm ${r.status === "over" ? "amount font-medium text-over" : "text-soft"}`}
            >
              {r.status === "over"
                ? `+${formatMoney(r.finding!.difference!)}`
                : r.status === "review"
                  ? "Review"
                  : "Matches"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DisputeScreen() {
  const track = [
    ["Email sent", true],
    ["Vendor agreed to $126.00", true],
    ["Follow-up drafted for $3.40", false],
  ] as const;
  return (
    <div className="w-full max-w-[27rem] space-y-4">
      <div className="pearl rounded-3xl p-6">
        <p className="text-sm text-soft">Their reply</p>
        <p className="mt-1.5">
          &ldquo;We&rsquo;ll credit the $126.00 for storage. The packing charges
          look right to us.&rdquo;
        </p>
      </div>
      <div className="pearl rounded-3xl p-6">
        <ul className="space-y-3.5">
          {track.map(([label, done]) => (
            <li key={label} className="flex items-center gap-3 font-medium">
              {done ? (
                <CheckCircle className="size-5 text-match" />
              ) : (
                <span className="size-5 rounded-full border-[5px] border-[#9478f5]" />
              )}
              {label}
            </li>
          ))}
        </ul>
        <p className="mt-5 flex items-center gap-2 rounded-xl bg-[#ece9ff] px-4 py-3 text-sm">
          <Clip className="size-4.5" />
          evidence-20931.csv and contract page 4
        </p>
      </div>
    </div>
  );
}
