"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatMoney, SIGN } from "@/pricing";
import { CheckCircle, Clip, Copy, Undo } from "@/components/icons";
import { api, useAction, useLoad, type DisputeDetail } from "@/lib/api";
import { ago, count, day, DISPUTE, REASON } from "@/lib/words";
import {
  Clear,
  Dialog,
  Field,
  Glass,
  Good,
  Heading,
  Loading,
  Problem,
  Tag,
  Working,
} from "@/ui/kit";
import { toast } from "@/ui/motion";

const working = (d: DisputeDetail) =>
  d.status === "drafting" || d.status === "reviewing_reply";
const STAGES = ["Email written", "Sent", "Credit agreed", "Money back"];
const reached = (d: DisputeDetail) =>
  d.status === "closed"
    ? d.recovered
      ? 4
      : 0
    : d.status === "waiting_for_credit"
      ? 3
      : d.status === "waiting_for_vendor" ||
          d.messages.some((m) => m.kind === "sent")
        ? 2
        : d.drafts.length
          ? 1
          : 0;

export function DisputeDesk() {
  const { id } = useParams<{ id: string }>(),
    { data, error } = useLoad<DisputeDetail>(`/disputes/${id}`, working);
  const [closing, setClosing] = useState(false);
  if (!data) return <Loading error={error} />;
  const { status, bill } = data,
    [label, tone] = DISPUTE[status],
    step = reached(data);
  return (
    <>
      <Heading
        back={{ href: `/app/bills/${bill.id}`, label: `Bill ${bill.number}` }}
        title={`Dispute with ${bill.vendor}`}
        lead={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Tag tone={tone}>{label}</Tag>
            {data.total
              ? `${formatMoney(data.total, data.bill.currency)} claimed`
              : "Question about a charge"}
          </span>
        }
      >
        {!working(data) && status !== "closed" && (
          <Clear>
            <button
              type="button"
              className="btn btn-clear"
              onClick={() => setClosing(true)}
            >
              Close dispute
            </button>
          </Clear>
        )}
      </Heading>
      <div className="mb-8">
        <Glass radius={26}>
          <ol
            className="grid grid-cols-4 gap-2 px-5 py-4 sm:px-7"
            aria-label="Progress"
          >
            {STAGES.map((s, i) => (
              <li
                key={s}
                aria-current={i === step - 1 ? "step" : undefined}
                className={`text-sm sm:text-[15px] ${i < step ? "font-medium" : "text-[#3f395c]"}`}
              >
                <span
                  aria-hidden
                  className="mb-2 block h-1.5 overflow-hidden rounded-full bg-ink/15"
                >
                  {i < step && (
                    <span
                      className="grow block h-full rounded-full bg-ink"
                      style={{ animationDelay: `${150 + i * 160}ms` }}
                    />
                  )}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </Glass>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
        <div className="grid min-w-0 gap-6">
          {data.error && (
            <p
              role="status"
              className="rounded-2xl bg-review-wash px-5 py-3.5 text-[15px] text-[#5e3d00]"
            >
              {data.error}
            </p>
          )}
          {working(data) && (
            <Working
              title={
                status === "drafting"
                  ? "Writing the email"
                  : "Reading the reply"
              }
            >
              {status === "drafting"
                ? "It looks up your findings and the clauses behind them. Every amount is checked before you see it."
                : "It works out what the reply means and prepares your answer."}
            </Working>
          )}
          {status === "draft_ready" && (
            <>
              <LastReply data={data} />
              <Editor data={data} />
            </>
          )}
          {status === "waiting_for_vendor" && <Waiting data={data} />}
          {status === "waiting_for_credit" && <Credit data={data} />}
          {status === "closed" && (
            <section className="panel p-7 sm:p-9">
              <h2 className="text-title">
                {data.recovered
                  ? `${formatMoney(data.recovered, data.bill.currency)} recovered`
                  : "Closed without a credit"}
              </h2>
              {data.closedAt && (
                <p className="mt-1 text-soft">Closed on {day(data.closedAt)}</p>
              )}
            </section>
          )}
          <Thread data={data} />
        </div>
        <div className="grid gap-6">
          <Claim data={data} />
          <section className="px-3 sm:px-6">
            <h2 className="text-title">What happened</h2>
            <ol className="enter mt-3 grid gap-2.5 [--after:120ms]">
              {data.events.map((e) => (
                <li
                  key={e.id}
                  className="flex items-baseline justify-between gap-5 text-[15px]"
                >
                  <span className="leading-snug">{e.text}</span>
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
      </div>
      <CloseDialog
        data={data}
        open={closing}
        onClose={() => setClosing(false)}
      />
    </>
  );
}

const TONES = ["Simpler", "Shorter", "Firmer", "Friendlier"];
const SOURCE = {
  agent: "Written for you",
  rewrite: "Rewritten",
  manual: "Edited by you",
  template: "Plain version",
};

function Editor({ data }: { data: DisputeDetail }) {
  const latest = data.drafts[0],
    [text, setText] = useState({
      subject: latest?.subject ?? "",
      body: latest?.body ?? "",
    }),
    [note, setNote] = useState(""),
    [copied, setCopied] = useState<"no" | "yes" | "refused">("no");
  /** The server's version replaces the text only after something other than typing changed it. */
  const follow = useRef(false),
    box = useRef<HTMLTextAreaElement>(null),
    path = `/disputes/${data.id}`;
  useEffect(() => {
    if (follow.current && latest) {
      follow.current = false;
      setText({ subject: latest.subject, body: latest.body });
    }
  }, [latest?.id]); // eslint-disable-line
  const changed =
    !!latest && (text.subject !== latest.subject || text.body !== latest.body);

  const save = useAction(() => api("PUT", `${path}/draft`, text));
  useEffect(() => {
    if (!changed || !text.subject.trim() || !text.body.trim()) return;
    const timer = setTimeout(() => save.mutate(), 900);
    return () => clearTimeout(timer);
  }, [text.subject, text.body, changed]); // eslint-disable-line
  const rewrite = useAction((change: string) =>
    api("POST", `${path}/rewrite`, { ...text, note: change }),
  );
  const restore = useAction((draftId: string) => {
    follow.current = true;
    return api("POST", `${path}/restore`, { draftId });
  });
  const sent = useAction(
    () => api("POST", `${path}/sent`, text),
    () => toast("Marked as sent"),
  );
  const busy = rewrite.isPending || restore.isPending || sent.isPending,
    type = (change: Partial<typeof text>) => {
      follow.current = false;
      setCopied("no");
      setText((t) => ({ ...t, ...change }));
    };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.body);
      setCopied("yes");
    } catch {
      box.current?.focus();
      box.current?.select();
      setCopied("refused");
    }
  };
  const previous = data.drafts[1],
    proposal = data.proposal?.findingIds.length ? data.proposal : null;

  return (
    <section className="panel p-5 sm:p-8">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 className="text-title">Your email</h2>
        <p className="text-sm text-soft" role="status">
          {changed || save.isPending
            ? "Saving"
            : latest
              ? `${SOURCE[latest.source]}, saved`
              : ""}
        </p>
      </div>
      {proposal && <Proposal data={data} proposal={proposal} />}
      <label className="mt-3 flex items-center gap-3 border-b border-line pb-3">
        <span className="text-soft">Subject</span>
        <input
          className="min-w-0 flex-1 rounded-md py-1 font-medium"
          value={text.subject}
          onChange={(e) => type({ subject: e.target.value })}
        />
      </label>
      <textarea
        ref={box}
        aria-label="Email"
        value={text.body}
        onChange={(e) => type({ body: e.target.value })}
        className="mt-4 field-sizing-content block min-h-72 w-full resize-none rounded-lg text-[16px] leading-relaxed"
      />
      {data.unknown.length > 0 && !changed && (
        <p
          role="status"
          className="mt-3 rounded-2xl bg-review-wash px-4 py-3 text-[15px] text-[#5e3d00]"
        >
          {data.unknown.join(" and ")} {data.unknown.length > 1 ? "do" : "does"}{" "}
          not match your findings. You can still send it.
        </p>
      )}
      {latest && (
        <div className="mt-5">
          <h3 className="text-sm text-soft">Files to attach</h3>
          <ul className="mt-2 flex flex-wrap gap-2 text-[15px]">
            {latest.attachments.map((a) => (
              <li key={a.key}>
                <a
                  href={
                    a.key === "evidence"
                      ? `/api/bills/${data.bill.id}/evidence.csv`
                      : a.key === "bill"
                        ? `/api/bills/${data.bill.id}/original`
                        : `/app/contracts/${data.bill.contractId}`
                  }
                  className="flex min-h-10 items-center gap-1.5 rounded-lg bg-mist px-3 hover:bg-[#e3e9f3]"
                >
                  <Clip className="size-4" />
                  {a.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" className="btn" onClick={copy}>
          {copied === "yes" ? (
            <>
              <CheckCircle className="pop size-5 text-match" />
              Copied
            </>
          ) : (
            <>
              <Copy className="size-5" />
              Copy email
            </>
          )}
        </button>
        <button
          type="button"
          className="btn btn-ink"
          disabled={busy}
          onClick={() => sent.mutate()}
        >
          I&rsquo;ve sent it
        </button>
        {previous && (
          <button
            type="button"
            className="btn btn-plain"
            disabled={busy}
            onClick={() => restore.mutate(previous.id)}
          >
            <Undo className="size-4.5" />
            Undo
          </button>
        )}
        <p role="status" className="text-[15px] text-soft">
          {copied === "refused" && "Press Ctrl+C to copy"}
        </p>
      </div>
      <p className="mt-3 text-sm text-soft">
        Parity never sends email. Copy it, attach the files and send it from
        your own inbox.
      </p>
      <form
        className="mt-7 border-t border-line pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim()) rewrite.mutate(note);
        }}
      >
        <Field label="Ask for a change">
          {(id) => (
            <div className="flex gap-2.5 max-sm:flex-wrap">
              <input
                id={id}
                className="field"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mention that we have been a customer for three years"
              />
              <button className="btn" disabled={busy || !note.trim()}>
                Rewrite
              </button>
            </div>
          )}
        </Field>
        <div
          role="group"
          aria-label="Quick changes"
          className="mt-3 flex flex-wrap gap-2"
        >
          {TONES.map((t) => (
            <button
              key={t}
              type="button"
              className="btn btn-small"
              disabled={busy}
              onClick={() => rewrite.mutate(`Make it ${t.toLowerCase()}`)}
            >
              {t}
            </button>
          ))}
        </div>
      </form>
      <div className="mt-4 empty:hidden">
        <Problem>
          {
            (rewrite.error ?? restore.error ?? sent.error ?? save.error)
              ?.message
          }
        </Problem>
      </div>
    </section>
  );
}

function Proposal({
  data,
  proposal,
}: {
  data: DisputeDetail;
  proposal: NonNullable<DisputeDetail["proposal"]>;
}) {
  const drop = useAction(() =>
      api("POST", `/disputes/${data.id}/charges`, {
        findingIds: proposal.findingIds,
        excluded: true,
      }),
    ),
    keep = useAction(() => api("POST", `/disputes/${data.id}/keep`));
  const names = [
    ...new Set(
      data.groups
        .filter((g) =>
          g.findingIds.some((f) => proposal.findingIds.includes(f)),
        )
        .map((g) => g.charge),
    ),
  ].join(" and ");
  return (
    <div className="my-3 rounded-[20px] bg-[#ebe8ff] p-5">
      <p className="font-medium">Leave {names} out of the claim?</p>
      <p className="mt-1 text-[15px]">
        {proposal.amount
          ? `The claim drops by ${formatMoney(proposal.amount, data.bill.currency)} to ${formatMoney(data.total - proposal.amount, data.bill.currency)}. `
          : ""}
        The email is then updated to match.
      </p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <button
          type="button"
          className="btn btn-ink btn-small"
          disabled={drop.isPending}
          onClick={() => drop.mutate()}
        >
          Leave it out
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={keep.isPending}
          onClick={() => keep.mutate()}
        >
          Keep it
        </button>
      </div>
      <div className="mt-3 empty:hidden">
        <Problem>{(drop.error ?? keep.error)?.message}</Problem>
      </div>
    </div>
  );
}

const OUTCOME = {
  accepted: "They agreed",
  partly_accepted: "They agreed to a part",
  refused: "They refused",
  question: "They need something from you",
};
function LastReply({ data }: { data: DisputeDetail }) {
  const last = data.messages.at(-1),
    accept = useAction(
      (amount: string) =>
        api("POST", `/disputes/${data.id}/accept`, { amount }),
      () => toast("Credit accepted"),
    );
  if (last?.kind !== "reply" || !last.reading) return null;
  const { outcome, amount, summary } = last.reading;
  return (
    <section className="rounded-[28px] bg-[radial-gradient(80%_120%_at_100%_0%,#a7dcfd,transparent_70%)] bg-[#dfe2fb] p-6 sm:p-8">
      <h2 className="text-title">
        {OUTCOME[outcome]}
        {outcome === "partly_accepted" &&
          amount !== null &&
          `: ${formatMoney(amount, data.bill.currency)}`}
      </h2>
      <p className="mt-1.5">{summary}</p>
      {outcome === "partly_accepted" && amount !== null && (
        <button
          type="button"
          className="btn mt-5"
          disabled={accept.isPending}
          onClick={() => accept.mutate(String(amount / 10_000))}
        >
          Accept {formatMoney(amount, data.bill.currency)} and stop here
        </button>
      )}
      <div className="mt-3 empty:hidden">
        <Problem>{accept.error?.message}</Problem>
      </div>
    </section>
  );
}

function ReplyForm({
  data,
  label = "Paste their reply",
}: {
  data: DisputeDetail;
  label?: string;
}) {
  const [body, setBody] = useState(""),
    send = useAction(() => api("POST", `/disputes/${data.id}/reply`, { body }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <Field label={label}>
        {(id) => (
          <textarea
            id={id}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="field min-h-40 leading-relaxed"
          />
        )}
      </Field>
      <div className="mt-3 empty:hidden">
        <Problem>{send.error?.message}</Problem>
      </div>
      <button
        className="btn btn-ink mt-4"
        disabled={!body.trim() || send.isPending}
      >
        Read the reply
      </button>
    </form>
  );
}

function Waiting({ data }: { data: DisputeDetail }) {
  const follow = useAction(() => api("POST", `/disputes/${data.id}/follow-up`));
  return (
    <section className="panel p-6 sm:p-9">
      <h2 className="text-title">Has {data.bill.vendor} answered?</h2>
      <p className="mt-1.5 mb-6 text-soft">
        {data.sentAt && `Sent on ${day(data.sentAt)}. `}
        {data.remindAt &&
          `If nothing comes, a follow-up is written for you on ${day(data.remindAt)}.`}
      </p>
      <ReplyForm data={data} />
      <button
        type="button"
        className="btn btn-plain mt-3 -ml-5"
        disabled={follow.isPending}
        onClick={() => follow.mutate()}
      >
        No reply yet, write a follow-up now
      </button>
      <Problem>{follow.error?.message}</Problem>
    </section>
  );
}

function Credit({ data }: { data: DisputeDetail }) {
  return (
    <section className="panel p-6 sm:p-9">
      <Good>{formatMoney(data.agreed ?? 0, data.bill.currency)} agreed</Good>
      <h2 className="text-title mt-2">Now add the next bill when it arrives</h2>
      <p className="mt-1.5 text-soft">
        Parity looks for the credit on it. If all of it is there, this dispute
        closes by itself. If not, a reminder is written for you.
      </p>
      <Link
        href={`/app/bills/new?contract=${data.bill.contractId}`}
        className="btn btn-ink mt-5"
      >
        Add the next bill
      </Link>
      <details className="mt-6 border-t border-line pt-5">
        <summary className="cursor-pointer font-medium">
          They wrote again
        </summary>
        <div className="mt-4">
          <ReplyForm data={data} />
        </div>
      </details>
    </section>
  );
}

function Thread({ data }: { data: DisputeDetail }) {
  if (!data.messages.length) return null;
  return (
    <section className="panel p-5 sm:p-8">
      <h2 className="text-title">Conversation</h2>
      <ol className="mt-4 grid gap-3">
        {data.messages.toReversed().map((m) => (
          <li key={m.id}>
            <details
              className={`rounded-2xl px-5 py-4 ${m.kind === "sent" ? "bg-mist" : "bg-[#eceaff]"}`}
            >
              <summary className="cursor-pointer">
                <span className="font-medium">
                  {m.kind === "sent" ? "You" : data.bill.vendor}
                </span>{" "}
                <time dateTime={m.createdAt} className="text-sm text-soft">
                  {ago(m.createdAt)}
                </time>
                {m.reading && (
                  <span className="mt-1 block text-[15px]">
                    {m.reading.summary}
                  </span>
                )}
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed whitespace-pre-wrap">
                {m.body}
              </p>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Claim({ data }: { data: DisputeDetail }) {
  const change = useAction((c: { findingIds: string[]; excluded: boolean }) =>
      api("POST", `/disputes/${data.id}/charges`, c),
    ),
    can = data.status === "draft_ready";
  return (
    <section>
      <Glass className="p-5 sm:p-7">
        <h2 className="text-title px-1">What you claim</h2>
        <ul className="mt-2 divide-y divide-ink/10">
          {data.groups.map((g) => (
            <li
              key={g.number}
              className={`px-1 py-3.5 ${g.excluded ? "opacity-60" : ""}`}
            >
              <div className="flex items-baseline justify-between gap-4">
                <span className="font-medium">{g.charge}</span>
                <span
                  className={`amount text-sm ${g.excluded ? "line-through" : ""}`}
                >
                  {g.difference === null
                    ? "Question"
                    : formatMoney(g.difference, data.bill.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 text-[15px] text-[#3f395c]">
                <span>
                  {REASON[g.reason]}, {count(g.lines, "line")}
                </span>
                {can && (
                  <button
                    type="button"
                    className="link min-h-8"
                    disabled={change.isPending}
                    onClick={() =>
                      change.mutate({
                        findingIds: g.findingIds,
                        excluded: !g.excluded,
                      })
                    }
                  >
                    {g.excluded ? "Put back" : "Leave out"}
                    <span className="sr-only">
                      {" "}
                      {g.charge}, {REASON[g.reason]}
                    </span>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-1 flex items-baseline justify-between border-t border-ink/20 px-1 pt-4 font-semibold">
          <span>Total</span>
          <span className="amount">
            {formatMoney(data.total, data.bill.currency)}
          </span>
        </p>
        <div className="mt-3 empty:hidden">
          <Problem>{change.error?.message}</Problem>
        </div>
      </Glass>
    </section>
  );
}

function CloseDialog({
  data,
  open,
  onClose,
}: {
  data: DisputeDetail;
  open: boolean;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(""),
    close = useAction(
      () => api("POST", `/disputes/${data.id}/close`, { amount }),
      () => {
        toast("Dispute closed");
        onClose();
      },
    );
  useEffect(() => {
    if (open) setAmount(data.recovered ? String(data.recovered / 10_000) : "0");
  }, [open]); // eslint-disable-line
  return (
    <Dialog open={open} onClose={onClose} title="Close this dispute?">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          close.mutate();
        }}
        className="grid gap-5"
      >
        <Field
          label="How much did you get back?"
          hint="Enter 0 if you decided not to continue"
        >
          {(id, hint) => (
            <span className="relative block">
              <span
                aria-hidden
                className="absolute inset-y-0 left-3.5 grid place-items-center text-soft"
              >
                {SIGN[data.bill.currency]}
              </span>
              <input
                id={id}
                aria-describedby={hint}
                inputMode="decimal"
                className="field pl-7!"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </span>
          )}
        </Field>
        <Problem>{close.error?.message}</Problem>
        <div className="flex gap-3">
          <button className="btn btn-ink" disabled={close.isPending}>
            Close dispute
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
