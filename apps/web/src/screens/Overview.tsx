"use client";

import Link from "next/link";
import { formatMoney } from "@/pricing";
import { ArrowRight } from "@/components/icons";
import { useLoad, type Dashboard } from "@/lib/api";
import { ago, count, day } from "@/lib/words";
import { Clear, Glass, Heading, Loading } from "@/ui/kit";
import { CountUp } from "@/ui/motion";
import { BillTable } from "./Bills";

type Todo = {
  key: string;
  title: string;
  detail: string;
  href: string;
  action: string;
};

/** Everything that waits for the user, most urgent first. */
function todos({ contracts, bills, disputes }: Dashboard): Todo[] {
  const list: Todo[] = [];
  for (const d of disputes) {
    const bill = `${d.bill.vendor.name}, bill ${d.bill.number}`;
    if (d.status === "draft_ready")
      list.push({
        key: d.id,
        title: "An email is ready to send",
        detail: bill,
        href: `/app/disputes/${d.id}`,
        action: "Read it",
      });
    if (d.status === "waiting_for_vendor")
      list.push({
        key: d.id,
        title: "Waiting for a reply",
        detail: `${bill}. Follow-up on ${d.remindAt ? day(d.remindAt) : "request"}`,
        href: `/app/disputes/${d.id}`,
        action: "Add the reply",
      });
  }
  for (const c of contracts) {
    if (c.status === "needs_review")
      list.push({
        key: c.id,
        title: c.questions
          ? `${count(c.questions, "clause")} ${c.questions === 1 ? "needs" : "need"} your answer`
          : "Check the prices we read",
        detail: `${c.vendor.name} contract`,
        href: `/app/contracts/${c.id}`,
        action: "Check rules",
      });
    if (c.status === "failed")
      list.push({
        key: c.id,
        title: "A contract could not be read",
        detail: c.vendor.name,
        href: `/app/contracts/${c.id}`,
        action: "See why",
      });
  }
  for (const b of bills) {
    const bill = `${b.vendor.name}, bill ${b.number}`;
    if (b.status === "needs_labels")
      list.push({
        key: b.id,
        title: "Match the labels on a bill",
        detail: bill,
        href: `/app/bills/${b.id}`,
        action: "Match labels",
      });
    if (b.status === "ready" && b.overcharged > 0 && !b.dispute)
      list.push({
        key: b.id,
        title: `${formatMoney(b.overcharged, b.contract.currency)} overcharged and not disputed yet`,
        detail: bill,
        href: `/app/bills/${b.id}`,
        action: "See the proof",
      });
  }
  return list;
}

const busy = (d: Dashboard) =>
  d.contracts.some((c) => c.status === "reading") ||
  d.bills.some((b) => b.status === "checking") ||
  d.disputes.some(
    (x) => x.status === "drafting" || x.status === "reviewing_reply",
  );

export function Overview() {
  const { data, error } = useLoad<Dashboard>("/dashboard", busy);
  if (!data) return <Loading error={error} />;
  const ready = data.contracts.some((c) => c.status === "active");
  if (!data.contracts.length) return <Start />;

  const next = todos(data);
  return (
    <>
      <Heading title="Overview">
        <Clear>
          <Link href="/app/contracts/new" className="btn btn-clear">
            Add a contract
          </Link>
        </Clear>
        {ready && (
          <Link href="/app/bills/new" className="btn btn-ink">
            Check a bill
          </Link>
        )}
      </Heading>
      <div className="grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
        <section className="grid gap-6">
          {data.totals.map((t) => (
            <Totals key={t.currency} {...t} />
          ))}
        </section>
        <section className="rounded-[28px] bg-[radial-gradient(100%_70%_at_100%_0%,#a7dcfd,transparent_70%),radial-gradient(90%_60%_at_0%_10%,#cbc2ff,transparent_70%)] bg-[#e3eafb] p-6 sm:p-8">
          <h2 className="text-title">
            {next.length ? "Your next steps" : "Nothing is waiting for you"}
          </h2>
          {next.length ? (
            <ul className="enter mt-5 grid gap-4 [--after:120ms]">
              {next.slice(0, 5).map((t) => (
                <li key={t.key}>
                  <Link href={t.href} className="group block rounded-[24px]">
                    <Glass
                      still
                      radius={24}
                      className="flex items-center justify-between gap-4 px-5 py-4"
                    >
                      <span className="min-w-0">
                        <span className="block leading-snug font-medium">
                          {t.title}
                        </span>
                        <span className="block text-[15px] text-[#3f395c]">
                          {t.detail}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-medium max-sm:hidden">
                        {t.action}
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </Glass>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2">
              {ready
                ? "Upload the next bill when it arrives."
                : "Your contract is still being read."}
            </p>
          )}
        </section>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
        <section className="panel p-4 sm:p-6">
          <div className="flex items-center justify-between px-2 pb-2">
            <h2 className="text-title">Latest bills</h2>
            {data.bills.length > 0 && (
              <Link href="/app/bills" className="link text-[15px]">
                All bills
              </Link>
            )}
          </div>
          {data.bills.length ? (
            <BillTable bills={data.bills.slice(0, 6)} />
          ) : (
            <p className="px-2 pb-3 text-soft">
              {ready ? (
                <>
                  No bills yet.{" "}
                  <Link href="/app/bills/new" className="link">
                    Check your first one
                  </Link>
                  .
                </>
              ) : (
                "You can check a bill once the contract rules are confirmed."
              )}
            </p>
          )}
        </section>
        <section className="px-2 py-4 sm:px-6">
          <h2 className="text-title">What happened</h2>
          <ol className="enter mt-3 grid gap-3 [--after:160ms]">
            {data.events.map((e) => (
              <li
                key={e.id}
                className="flex items-baseline justify-between gap-5 text-[15px]"
              >
                {e.href ? (
                  <Link href={e.href} className="leading-snug hover:underline">
                    {e.text}
                  </Link>
                ) : (
                  <span className="leading-snug">{e.text}</span>
                )}
                <time
                  dateTime={e.createdAt}
                  className="shrink-0 text-sm text-soft"
                >
                  {ago(e.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

function Totals({
  currency,
  billsChecked,
  overcharged,
  recovered,
  open,
}: Dashboard["totals"][number]) {
  const parts = [
    { label: "Recovered", value: recovered, color: "bg-[#2f9e69]" },
    { label: "In dispute", value: open, color: "bg-ink" },
    {
      label: "Not disputed",
      value: Math.max(overcharged - recovered - open, 0),
      color: "bg-[#ec6a72]",
    },
  ];
  return (
    <Glass className="p-6 sm:p-9">
      <h2 className="text-[#3f395c]">
        Overcharged on {count(billsChecked, "checked bill")}
      </h2>
      <p className="mt-1 text-[clamp(3rem,6vw,4.75rem)] leading-none font-semibold tracking-[-0.045em]">
        <CountUp
          id={`overview-${currency}`}
          value={overcharged}
          currency={currency}
        />
      </p>
      <div
        aria-hidden
        className="grow mt-9 flex h-4 gap-1 overflow-hidden rounded-full bg-white/70"
      >
        {parts.map(
          (p) =>
            p.value > 0 && (
              <span
                key={p.label}
                className={`${p.color} min-w-2 rounded-[3px] first:rounded-l-full last:rounded-r-full`}
                style={{ flexGrow: p.value, flexBasis: 0 }}
              />
            ),
        )}
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-3">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="flex items-center gap-2 text-[15px] text-[#3f395c]">
              <span
                aria-hidden
                className={`size-2.5 rounded-full ${p.color}`}
              />
              {p.label}
            </dt>
            <dd className="text-xl font-medium tracking-tight">
              {formatMoney(p.value, currency)}
            </dd>
          </div>
        ))}
      </dl>
    </Glass>
  );
}

function Start() {
  const steps = [
    [
      "Add your contract",
      "Parity reads the prices and shows you each one beside its clause.",
    ],
    [
      "Check the prices",
      "You confirm them once. If a clause is unclear, you decide what it means.",
    ],
    [
      "Add a bill",
      "Every line is checked, and the dispute email is written for you.",
    ],
  ];
  return (
    <>
      <Heading
        title="Start with your warehouse contract"
        lead="No contract at hand? Use the sample files to see how everything works."
      />
      <Glass className="grid gap-10 p-7 sm:p-11 lg:grid-cols-[7fr_5fr] lg:items-end">
        <ol className="enter grid gap-7 [--after:120ms]">
          {steps.map(([title, text], i) => (
            <li key={title} className="flex gap-5">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-full bg-paper font-semibold"
              >
                {i + 1}
              </span>
              <div>
                <h2 className="text-title">{title}</h2>
                <p className="mt-1 max-w-[30em] text-[#3f395c]">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-3 lg:justify-end">
          <Link href="/app/contracts/new?sample" className="btn">
            Use the sample contract
          </Link>
          <Link href="/app/contracts/new" className="btn btn-ink">
            Add your contract
          </Link>
        </div>
      </Glass>
    </>
  );
}
