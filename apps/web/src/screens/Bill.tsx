"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { describeTerms, formatMoney, type Currency } from "@/pricing";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Download,
  Search,
} from "@/components/icons";
import { DomGlass } from "@/glass/DomGlass";
import {
  api,
  useAction,
  useLoad,
  type BillDetail,
  type LinePage,
  type LineRow,
} from "@/lib/api";
import { clause, count, day } from "@/lib/words";
import { CountUp, Slide, toast } from "@/ui/motion";
import {
  Clear,
  Confirm,
  Glass,
  Heading,
  Loading,
  Problem,
  Tray,
  Working,
} from "@/ui/kit";

export function Bill() {
  const { id } = useParams<{ id: string }>(),
    router = useRouter(),
    [deleting, setDeleting] = useState(false);
  const { data, error } = useLoad<BillDetail>(
    `/bills/${id}`,
    (b) => b.status === "checking",
  );
  const dispute = useAction(
    () => api<{ id: string }>("POST", `/bills/${id}/dispute`),
    (d) => router.push(`/app/disputes/${d.id}`),
  );
  const again = useAction((how: "recheck" | "rematch") =>
    api("POST", `/bills/${id}/${how}`),
  );
  const remove = useAction(
    () => api("DELETE", `/bills/${id}`),
    () => {
      toast("Bill deleted");
      router.push("/app/bills");
    },
  );
  if (!data) return <Loading error={error} />;
  const head = {
      back: { href: "/app/bills", label: "Bills" },
      title: `Bill ${data.number}`,
    },
    about = `${data.vendor}, ${day(data.date)}. ${count(data.lines, "line")}, ${formatMoney(data.billed, data.currency)} billed.`;
  if (data.status === "checking")
    return (
      <>
        <Heading {...head} lead={about} />
        <Working title="Checking your bill">
          Finding out what each label on the bill stands for.
        </Working>
      </>
    );
  if (data.status === "needs_labels")
    return (
      <>
        <Heading {...head} lead={about} />
        <Labels bill={data} />
      </>
    );

  const claim =
    data.overcharged > 0 ||
    data.reasons.some((r) => r.reason === "no_contract_basis");
  return (
    <>
      <Heading {...head} lead={about}>
        {claim && (
          <Clear>
            <a href={`/api/bills/${id}/evidence.csv`} className="btn btn-clear">
              <Download className="size-4.5" />
              Evidence file
            </a>
          </Clear>
        )}
        {data.dispute ? (
          <Link
            href={`/app/disputes/${data.dispute.id}`}
            className="btn btn-ink"
          >
            Open the dispute
          </Link>
        ) : (
          claim && (
            <button
              type="button"
              className="btn btn-ink"
              disabled={dispute.isPending}
              onClick={() => dispute.mutate()}
            >
              Write the dispute email
            </button>
          )
        )}
      </Heading>
      <Problem>{dispute.error?.message ?? again.error?.message}</Problem>
      <section className="mt-2">
        <Glass className="p-6 sm:p-9">
          {data.overcharged ? (
            <>
              <h2 className="text-[#3f395c]">
                Overcharged on {count(data.over, "line")}
              </h2>
              <p className="mt-1 text-[clamp(3rem,6vw,4.5rem)] leading-none font-semibold tracking-[-0.045em]">
                <CountUp
                  id={id}
                  value={data.overcharged}
                  currency={data.currency}
                />
              </p>
            </>
          ) : (
            <h2 className="flex items-center gap-3 text-[2rem] leading-tight font-medium tracking-tight">
              <CheckCircle className="size-8 text-match" />
              No overcharges on this bill
            </h2>
          )}
          <dl className="mt-7 flex flex-wrap gap-x-12 gap-y-4">
            {data.reasons.map((r) => (
              <div key={r.reason}>
                <dt className="text-[15px] text-[#3f395c]">{r.title}</dt>
                <dd className="text-xl font-medium tracking-tight">
                  {count(r.count, "line")}
                  {r.difference !== null && (
                    <span className="font-normal text-[#3f395c]">
                      , {formatMoney(r.difference, data.currency)}
                    </span>
                  )}
                </dd>
              </div>
            ))}
            {data.credits.count > 0 && (
              <div>
                <dt className="text-[15px] text-[#3f395c]">
                  Credits given back
                </dt>
                <dd className="text-xl font-medium tracking-tight">
                  {formatMoney(-data.credits.total, data.currency)}
                </dd>
              </div>
            )}
          </dl>
          {!data.ordersName && (
            <p className="mt-6 rounded-2xl bg-review-wash px-4 py-3 text-[15px] text-[#5e3d00]">
              No order file was added, so wrong quantities could not be found.
            </p>
          )}
        </Glass>
      </section>
      <Lines bill={data} />
      <div className="mt-6 flex flex-wrap gap-2">
        {!data.dispute && (
          <>
            <button
              type="button"
              className="btn btn-small btn-plain"
              disabled={again.isPending || !data.contractReady}
              onClick={() => again.mutate("recheck")}
            >
              Check again
            </button>
            <button
              type="button"
              className="btn btn-small btn-plain"
              disabled={again.isPending}
              onClick={() => again.mutate("rematch")}
            >
              Change label matches
            </button>
          </>
        )}
        <button
          type="button"
          className="btn btn-small btn-plain"
          onClick={() => setDeleting(true)}
        >
          Delete bill
        </button>
      </div>
      <Confirm
        open={deleting}
        title={`Delete bill ${data.number}?`}
        action="Delete bill"
        busy={remove.isPending}
        error={remove.error?.message}
        onClose={() => setDeleting(false)}
        onYes={() => remove.mutate()}
      >
        Its results{data.dispute ? " and its dispute" : ""} are deleted too.
        This cannot be undone.
      </Confirm>
    </>
  );
}

const NONE = "-";
function Labels({ bill }: { bill: BillDetail }) {
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(bill.labels.map((l) => [l.label, l.suggestion ?? NONE])),
  );
  const save = useAction(() =>
    api("POST", `/bills/${bill.id}/labels`, {
      labels: Object.fromEntries(
        Object.entries(chosen).map(([l, c]) => [l, c === NONE ? null : c]),
      ),
    }),
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="panel p-5 sm:p-9"
    >
      <h2 className="text-title">What do these labels mean?</h2>
      <p className="mt-1.5 max-w-[42em] text-soft">
        We suggested a match for each one. Check them once, and they are
        remembered for every later bill from {bill.vendor}.
      </p>
      <ul className="enter mt-6 divide-y divide-line [--after:80ms]">
        {bill.labels.map((l, i) => (
          <li
            key={l.label}
            className="grid items-center gap-x-8 gap-y-3 py-4 sm:grid-cols-[1fr_minmax(0,20rem)]"
          >
            <div className="min-w-0">
              <label
                htmlFor={`label-${i}`}
                className="block font-medium break-words"
              >
                {l.label}
              </label>
              <span className="text-[15px] text-soft">
                {count(l.count, "line")}, {formatMoney(l.total, bill.currency)}
              </span>
            </div>
            <select
              id={`label-${i}`}
              className="field"
              value={chosen[l.label]}
              onChange={(e) =>
                setChosen((c) => ({ ...c, [l.label]: e.target.value }))
              }
            >
              {bill.services.map((s) => (
                <option key={s.charge} value={s.charge}>
                  {s.name}
                </option>
              ))}
              <option value={NONE}>Not in the contract</option>
            </select>
          </li>
        ))}
      </ul>
      <Problem>{save.error?.message}</Problem>
      <Tray>
        <button className="btn btn-ink" disabled={save.isPending}>
          {save.isPending ? "Checking" : "Confirm and check the bill"}
        </button>
      </Tray>
    </form>
  );
}

type Filter = "over" | "review" | "under" | "ok" | "all";
function Lines({ bill }: { bill: BillDetail }) {
  const [filter, setFilter] = useState<Filter>(
      bill.over ? "over" : bill.needsReview ? "review" : "all",
    ),
    [page, setPage] = useState(0),
    [typed, setTyped] = useState(""),
    [search, setSearch] = useState(""),
    [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed);
      setPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const path = `/bills/${bill.id}/lines?${new URLSearchParams({ filter, page: String(page), search })}`;
  const { data, error } = useQuery<LinePage>({
    queryKey: [path],
    queryFn: () => api<LinePage>("GET", path),
    placeholderData: keepPreviousData,
  });
  const tabs = (
    [
      ["over", "Overcharged", bill.over],
      ["review", "To review", bill.needsReview],
      ["under", "Undercharged", bill.undercharged],
      ["ok", "Correct", 1],
      ["all", "All lines", 1],
    ] as const
  ).filter((t) => t[2]);
  /** The arrow keys walk through the lines, and the proof follows. */
  const move = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key],
      rows = [
        ...e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-row]"),
      ],
      at = rows.indexOf(e.target as HTMLButtonElement);
    if (!step || at < 0) return;
    e.preventDefault();
    rows[at + step]?.focus();
    rows[at + step]?.click();
  };
  const line = data?.rows.find((r) => r.id === picked) ?? data?.rows[0];

  return (
    <section className="mt-9 grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
      <div className="min-w-0">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <DomGlass shine tint radius={28}>
            <div
              role="group"
              aria-label="Show"
              className="relative flex flex-wrap gap-1 p-1.5"
            >
              <Slide on={filter} className="rounded-full bg-ink" />
              {tabs.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => {
                    setFilter(key);
                    setPage(0);
                  }}
                  className="relative h-10 rounded-full px-4 text-[15px] font-medium transition-colors duration-200 hover:bg-white/50 aria-pressed:bg-transparent aria-pressed:text-white"
                >
                  {label}
                </button>
              ))}
            </div>
          </DomGlass>
          <label className="relative">
            <span className="sr-only">Search lines</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-soft" />
            <input
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Label or order"
              className="field min-h-10! w-44 py-1! pl-10! text-[15px]!"
            />
          </label>
        </div>
        <div className="panel p-3 sm:p-5">
          {error && <Problem>{error.message}</Problem>}
          <ul aria-label="Bill lines" onKeyDown={move} className="enter">
            {data?.rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                on={row.id === line?.id}
                currency={bill.currency}
                pick={() => setPicked(row.id)}
              >
                {row.id === line?.id && <Proof line={row} bill={bill} />}
              </Row>
            ))}
          </ul>
          {data && !data.rows.length && (
            <p className="px-3 py-8 text-soft">
              {search ? `No lines match "${search}".` : "No lines here."}
            </p>
          )}
          {data && data.pages > 1 && (
            <div className="mt-4 flex items-center justify-between px-2">
              <p className="text-[15px] text-soft">
                Page {page + 1} of {data.pages}, {count(data.total, "line")}
              </p>
              <div className="flex gap-1">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={!page}
                  onClick={() => setPage((p) => p - 1)}
                  className="tap grid size-11 place-items-center rounded-full hover:bg-mist disabled:opacity-30"
                >
                  <ArrowLeft className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={page + 1 >= data.pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="tap grid size-11 place-items-center rounded-full hover:bg-mist disabled:opacity-30"
                >
                  <ArrowRight className="size-5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {/* Beside the list when there is room, otherwise under the chosen line. */}
      <div className="max-lg:hidden lg:contents">
        {line && <Proof line={line} bill={bill} />}
      </div>
    </section>
  );
}

const difference = (line: LineRow, currency: Currency) => {
  const d = line.finding?.difference;
  return line.total < 0
    ? "Credit"
    : !line.finding
      ? "Correct"
      : d == null
        ? "Review"
        : d > 0
          ? `+${formatMoney(d, currency)}`
          : `${formatMoney(-d, currency)} under`;
};
const colour = (line: LineRow) => {
  const d = line.finding?.difference;
  return !line.finding
    ? "text-match"
    : d == null
      ? "text-review"
      : d > 0
        ? "font-medium text-over"
        : "text-[#1c66a3]";
};

function Row({
  row,
  on,
  currency,
  pick,
  children,
}: {
  row: LineRow;
  on: boolean;
  currency: Currency;
  pick: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        data-row
        aria-pressed={on}
        onClick={pick}
        className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-mist aria-pressed:bg-[#f3f4ff] aria-pressed:inset-ring-[1.5px] aria-pressed:inset-ring-[#b5abf6] sm:grid-cols-[1fr_6rem_7rem]"
      >
        <span className="min-w-0">
          <span className="block truncate leading-tight font-medium">
            {row.label}
          </span>
          <span className="text-sm text-soft">
            Line {row.position}
            {row.orderId && `, order ${row.orderId}`}
          </span>
        </span>
        <span className="amount text-right text-sm max-sm:hidden">
          {formatMoney(row.total, currency)}
        </span>
        <span className={`amount text-right text-sm ${colour(row)}`}>
          {difference(row, currency)}
        </span>
      </button>
      {children && <div className="mt-2 mb-4 lg:hidden">{children}</div>}
    </li>
  );
}

function Proof({
  line,
  bill: { contractId, currency },
}: {
  line: LineRow;
  bill: BillDetail;
}) {
  const { finding: f, rule } = line,
    credit = line.total < 0,
    over = (f?.difference ?? 0) > 0,
    tone = !f
      ? "text-[#0f5c38]"
      : f.difference === null
        ? "text-[#6d4700]"
        : over
          ? "text-[#a3101d]"
          : "text-[#134e80]";
  return (
    <aside
      aria-label="Proof"
      data-testid="line-proof"
      className="rounded-[28px] bg-[radial-gradient(100%_70%_at_100%_0%,#a7dcfd,transparent_70%),radial-gradient(90%_60%_at_0%_10%,#cbc2ff,transparent_70%)] bg-[#e3eafb] p-5 sm:p-7 lg:sticky lg:top-6"
    >
      <div key={line.id} className="swap">
        <p className={`flex items-center gap-2.5 font-semibold ${tone}`}>
          {f ? (
            <AlertCircle className="size-5.5" />
          ) : (
            <CheckCircle className="size-5.5" />
          )}
          {credit
            ? "Credit from the warehouse"
            : !f
              ? "Matches the contract"
              : f.difference !== null && !over
                ? "Billed less than agreed"
                : f.title}
        </p>
        <h3 className="text-title mt-2 break-words">{line.label}</h3>
        <p className="text-[15px] text-[#3f395c]">
          {[
            rule?.name,
            `line ${line.position}`,
            line.orderId && `order ${line.orderId}`,
            line.serviceDate && day(line.serviceDate),
            `quantity ${line.quantity.toLocaleString("en-US")}`,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {!credit &&
          (rule ? (
            <blockquote className="mt-5 rounded-sm bg-paper p-5 shadow-[0_24px_50px_-28px_rgb(60_60_140/0.6)]">
              <p className="text-lg leading-snug">
                {clause(rule.quote) ||
                  (rule.terms && describeTerms(rule.terms, currency))}
              </p>
              <footer className="mt-2.5 text-sm text-soft">
                {rule.page > 0 && rule.fileId ? (
                  <a
                    href={`/api/contracts/${contractId}/files/${rule.fileId}#page=${rule.page}`}
                    target="_blank"
                    rel="noreferrer"
                    className="link"
                  >
                    Page {rule.page} of the contract
                  </a>
                ) : (
                  "A price you added"
                )}
              </footer>
            </blockquote>
          ) : (
            <p className="mt-5 rounded-sm border-[1.5px] border-dashed border-[#b98a22] bg-review-wash p-5 leading-snug">
              No clause in the contract mentions this charge. Ask the warehouse
              where it comes from before you pay it.
            </p>
          ))}
        <div className="mt-6">
          <Glass still radius={24}>
            <dl className="grid grid-cols-[1fr_auto] gap-y-2.5 p-5">
              {f && rule && (
                <>
                  <dt className="col-span-2 text-sm text-[#3f395c]">
                    How it was worked out
                  </dt>
                  <dd className="amount col-span-2 mb-2 text-[15px] leading-relaxed">
                    {f.calculation}
                  </dd>
                </>
              )}
              <dt>{credit ? "Given back" : "Billed"}</dt>
              <dd className="amount text-right">
                {formatMoney(Math.abs(line.total), currency)}
              </dd>
              {f?.expected != null && (
                <>
                  <dt>Agreed</dt>
                  <dd className="amount text-right">
                    {formatMoney(f.expected, currency)}
                  </dd>
                  <dt className="border-t border-ink/20 pt-2.5 font-semibold">
                    Difference
                  </dt>
                  <dd className="amount border-t border-ink/20 pt-2.5 text-right font-semibold">
                    {formatMoney(Math.abs(f.difference!), currency)}
                    {!over && " under"}
                  </dd>
                </>
              )}
            </dl>
          </Glass>
        </div>
      </div>
    </aside>
  );
}
