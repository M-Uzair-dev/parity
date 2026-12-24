import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Db } from "../db";
import type { DraftSource, Prisma } from "../generated/prisma/client";
import { formatMoney, type Currency, type Money } from "../pricing";
import { Queue, type DisputeEvent } from "../queue";
import { DisputeAgent } from "./agent";
import { gatherFacts } from "./facts";
import type { Outcome } from "./judge";
import { fallback } from "./template-email";

/** An event without its id. Written this way so that each kind of event keeps its own fields. */
type WithoutId<Event> = Event extends unknown ? Omit<Event, "eventId"> : never;
type NewEvent = WithoutId<DisputeEvent>;

type Tx = Prisma.TransactionClient;
type DraftOutcome = Extract<Outcome, { kind: "draft" }>;
type LeaveOutOutcome = Extract<Outcome, { kind: "leave_out" }>;
type ReadingOutcome = Extract<Outcome, { kind: "reading" }>;

const NEWS: Record<DisputeEvent["type"], string> = {
  created: "Wrote the first email",
  follow_up: "Wrote a follow-up",
  rewrite: "Rewrote the email",
  credit_missing: "Wrote an email about the missing credit",
  reply: "Wrote an answer",
};

/** The background side of a dispute: wakes the agent, saves its work and looks for promised credits. */
@Injectable()
export class DisputeRunner {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
    @Inject(DisputeAgent) private agent: DisputeAgent,
  ) {}

  /** Gives the agent something to do. The event is saved before it is queued, so a restart in between loses nothing. */
  async wake(
    disputeId: string,
    newEvent: NewEvent,
    status: "drafting" | "reviewing_reply" = "drafting",
  ) {
    const event: DisputeEvent = { ...newEvent, eventId: randomUUID() };
    await this.db.dispute.update({
      where: { id: disputeId },
      data: { status, error: null, pending: event },
    });
    await this.queue.add("dispute", event.eventId, { disputeId, event });
  }

  /** Job: lets the agent work on one event. */
  async handle(disputeId: string, event: DisputeEvent) {
    if (!(await this.isPending(disputeId, event))) return;
    const outcome = await this.agent.run(disputeId, event);
    await this.save(disputeId, event, outcome, false);
  }

  /** Used when the AI stays unavailable: code writes a plain email instead. */
  async handleWithoutAi(disputeId: string, event: DisputeEvent) {
    if (!(await this.isPending(disputeId, event))) return;
    const outcome = fallback(await gatherFacts(this.db, disputeId), event);
    await this.save(disputeId, event, outcome, true);
  }

  private async isPending(disputeId: string, event: DisputeEvent) {
    const dispute = await this.db.dispute.findUnique({
      where: { id: disputeId },
      select: { pending: true },
    });
    const pending = dispute?.pending as DisputeEvent | null | undefined;
    return pending?.eventId === event.eventId;
  }

  /** Saves the result exactly once, even when the same job runs twice. */
  private async save(
    disputeId: string,
    event: DisputeEvent,
    outcome: Outcome,
    aiDown: boolean,
  ) {
    await this.db.$transaction(async (tx) => {
      // Whoever clears the pending event first is the only one who writes.
      const claimed = await tx.dispute.updateMany({
        where: {
          id: disputeId,
          pending: { path: ["eventId"], equals: event.eventId },
        },
        data: { pending: { eventId: null } },
      });
      if (!claimed.count) return;

      switch (outcome.kind) {
        case "leave_out":
          return saveProposal(tx, disputeId, event, outcome);
        case "draft":
          return saveDraft(tx, disputeId, event, outcome, aiDown);
        case "reading":
          return saveReading(tx, disputeId, event, outcome, aiDown);
      }
    });
  }

  /** Job: five days without a reply. Does nothing if anything has happened since. */
  async remind(disputeId: string, sentAt: string) {
    const dispute = await this.db.dispute.findUnique({
      where: { id: disputeId },
    });
    const isStillWaiting =
      dispute?.status === "waiting_for_vendor" &&
      dispute.sentAt?.toISOString() === sentAt;
    if (isStillWaiting) await this.wake(disputeId, { type: "follow_up" });
  }

  /** Looks on a new bill for credits that were promised in earlier disputes. */
  async lookForCredits(billId: string) {
    const bill = await this.db.bill.findUniqueOrThrow({
      where: { id: billId },
      omit: { data: true },
      include: {
        lines: { where: { total: { lt: 0 } } },
        contract: { select: { currency: true } },
      },
    });
    const currency = bill.contract.currency as Currency;
    const waiting = await this.db.dispute.findMany({
      where: {
        userId: bill.userId,
        status: "waiting_for_credit",
        bill: {
          vendorId: bill.vendorId,
          contract: { currency },
          id: { not: billId },
          createdAt: { lt: bill.createdAt },
        },
      },
      include: { bill: { select: { number: true } } },
      orderBy: { createdAt: "asc" },
    });

    // A bill can be checked many times, but its credits count only once.
    const claimed = await this.db.bill.updateMany({
      where: { id: billId, creditsUsed: false },
      data: { creditsUsed: true },
    });
    if (!claimed.count) return;

    let unused = bill.lines;
    for (const dispute of waiting) {
      const due = (dispute.agreed ?? 0n) - dispute.recovered;
      const credits = findCredits(unused, dispute.bill.number, due);
      unused = unused.filter((line) => !credits.includes(line));

      const received = credits.reduce((sum, line) => sum - line.total, 0n);
      const recovered = dispute.recovered + received;
      const log = (text: string) =>
        this.db.log(
          dispute.userId,
          text,
          `/app/disputes/${dispute.id}`,
          dispute.id,
        );

      if (received > 0n) {
        await log(
          `Bill ${bill.number} shows a credit of ${formatMoney(Number(received), currency)} for bill ${dispute.bill.number}`,
        );
      }
      if (received >= due) {
        await this.db.dispute.update({
          where: { id: dispute.id },
          data: { status: "closed", recovered, closedAt: new Date() },
        });
        await log(
          `Closed the dispute for bill ${dispute.bill.number}: ${formatMoney(Number(recovered), currency)} recovered`,
        );
        continue;
      }
      await this.db.dispute.update({
        where: { id: dispute.id },
        data: { recovered },
      });
      await this.wake(dispute.id, {
        type: "credit_missing",
        billNumber: bill.number,
        found: Number(received),
      });
    }
  }
}

/** The credits that name the disputed bill, or else one with exactly the amount that is due. */
function findCredits<Line extends { label: string; total: bigint }>(
  lines: Line[],
  billNumber: string,
  due: bigint,
): Line[] {
  const escaped = billNumber.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const namesBill = new RegExp(`(^|[^\\w])${escaped}($|[^\\w])`, "i");
  const named = lines.filter((line) => namesBill.test(line.label));
  if (named.length) return named;

  const exact = lines.find((line) => -line.total === due);
  return exact ? [exact] : [];
}

async function saveProposal(
  tx: Tx,
  disputeId: string,
  event: DisputeEvent,
  { findingIds, amount }: LeaveOutOutcome,
) {
  const note = noteOf(event) ?? "";
  await tx.dispute.update({
    where: { id: disputeId },
    data: { status: "draft_ready", proposal: { findingIds, amount, note } },
  });
}

async function saveDraft(
  tx: Tx,
  disputeId: string,
  event: DisputeEvent,
  outcome: DraftOutcome,
  aiDown: boolean,
) {
  // Without the AI a rewrite changes nothing, so there is no new version to save.
  const isUnchanged = aiDown && event.type === "rewrite";
  if (!isUnchanged) {
    await createDraft(tx, disputeId, event, outcome, sourceOf(outcome, event));
  }
  await tx.dispute.update({
    where: { id: disputeId },
    data: { status: "draft_ready", error: aiDown ? aiDownText(event) : null },
  });
  await logEvent(tx, disputeId, NEWS[event.type]);
}

async function saveReading(
  tx: Tx,
  disputeId: string,
  event: DisputeEvent,
  { outcome, amount, summary, answer }: ReadingOutcome,
  aiDown: boolean,
) {
  if (event.type !== "reply") return;

  await tx.message.update({
    where: { id: event.messageId },
    data: { reading: { outcome, amount, summary } },
  });
  if (answer) {
    const email = { ...answer, attachments: ["evidence"] };
    const source = aiDown ? "template" : "agent";
    await createDraft(tx, disputeId, event, email, source);
  }

  const data: Prisma.DisputeUpdateInput =
    outcome === "accepted"
      ? {
          status: "waiting_for_credit",
          agreed: amount,
          remindAt: null,
          error: null,
        }
      : { status: "draft_ready", error: aiDown ? aiDownText(event) : null };
  const { bill } = await tx.dispute.update({
    where: { id: disputeId },
    data,
    select: {
      bill: { select: { contract: { select: { currency: true } } } },
    },
  });
  const currency = bill.contract.currency as Currency;
  await logEvent(tx, disputeId, describeReading(outcome, amount, currency));
}

async function createDraft(
  tx: Tx,
  disputeId: string,
  event: DisputeEvent,
  email: { subject: string; body: string; attachments: string[] },
  source: DraftSource,
) {
  await tx.draft.create({
    data: {
      disputeId,
      eventId: event.eventId,
      source,
      subject: email.subject,
      body: email.body,
      attachments: email.attachments,
      note: noteOf(event),
    },
  });
}

async function logEvent(tx: Tx, disputeId: string, text: string) {
  const { userId } = await tx.dispute.findUniqueOrThrow({
    where: { id: disputeId },
    select: { userId: true },
  });
  await tx.event.create({
    data: { userId, disputeId, text, href: `/app/disputes/${disputeId}` },
  });
}

/** What the user asked to change, for a rewrite. */
const noteOf = (event: DisputeEvent) =>
  event.type === "rewrite" ? event.note : null;

function sourceOf(outcome: DraftOutcome, event: DisputeEvent): DraftSource {
  if (outcome.source === "template") return "template";
  return event.type === "rewrite" ? "rewrite" : "agent";
}

function aiDownText(event: DisputeEvent): string {
  if (event.type === "rewrite") {
    return "The AI is not available right now, so the email was not changed. Try again in a few minutes, or edit it yourself.";
  }
  return "The AI is not available right now, so this is a plain email built from your findings.";
}

function describeReading(
  outcome: ReadingOutcome["outcome"],
  amount: Money | null,
  currency: Currency,
): string {
  switch (outcome) {
    case "accepted":
      return `The vendor agreed to credit ${formatMoney(amount ?? 0, currency)}`;
    case "partly_accepted":
      return amount === null
        ? "The vendor agreed to part of the claim"
        : `The vendor agreed to ${formatMoney(amount, currency)} of the claim`;
    case "refused":
      return "The vendor refused the claim";
    case "question":
      return "The vendor asked a question";
  }
}
