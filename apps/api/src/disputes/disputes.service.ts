import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { formatMoney, parseMoney, type Currency } from "../pricing";
import { Db } from "../db";
import type { DraftSource, Prisma } from "../generated/prisma/client";
import { Queue, type DisputeEvent } from "../queue";
import { DisputeAgent, fallback, realBreaks, type Outcome } from "./agent";
import {
  ATTACHMENTS,
  gatherFacts,
  unknownAmounts,
  type Attachment,
} from "./facts";

const FOLLOW_UP_DAYS = 5;
type Text = { subject: string; body: string };
/** Distributes over the union, so each event keeps its own fields. */
type NewEvent = DisputeEvent extends infer E
  ? E extends DisputeEvent
    ? Omit<E, "eventId">
    : never
  : never;

@Injectable()
export class DisputesService {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
    @Inject(DisputeAgent) private agent: DisputeAgent,
  ) {}

  list(userId: string) {
    return this.db.dispute.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        agreed: true,
        recovered: true,
        sentAt: true,
        remindAt: true,
        createdAt: true,
        bill: {
          select: {
            number: true,
            overcharged: true,
            vendor: { select: { name: true } },
            contract: { select: { currency: true } },
          },
        },
      },
    });
  }

  private async own(userId: string, id: string) {
    const dispute = await this.db.dispute.findFirst({
      where: { id, userId },
      include: {
        bill: {
          select: {
            id: true,
            number: true,
            contract: { select: { currency: true } },
          },
        },
      },
    });
    if (!dispute) throw new NotFoundException("This dispute does not exist");
    return { ...dispute, currency: dispute.bill.contract.currency as Currency };
  }

  async get(userId: string, id: string) {
    await this.own(userId, id);
    const facts = await gatherFacts(this.db, id),
      { dispute } = facts;
    const [drafts, events] = await Promise.all([
      this.db.draft.findMany({
        where: { disputeId: id },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      this.db.event.findMany({
        where: { disputeId: id },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { id: true, text: true, createdAt: true },
      }),
    ]);
    const {
      status,
      agreed,
      recovered,
      sentAt,
      remindAt,
      closedAt,
      error,
      proposal,
      messages,
      createdAt,
    } = dispute;
    return {
      id,
      status,
      agreed,
      recovered,
      sentAt,
      remindAt,
      closedAt,
      error,
      proposal,
      messages,
      createdAt,
      events,
      total: facts.total,
      bill: {
        id: dispute.billId,
        number: dispute.bill.number,
        vendor: dispute.bill.vendor.name,
        currency: facts.currency,
        contractId: dispute.bill.contractId,
      },
      groups: facts.groups.map(({ examples, ...g }) => ({
        ...g,
        example: examples[0],
      })),
      drafts: drafts.map((d) => ({
        id: d.id,
        source: d.source,
        subject: d.subject,
        body:
          d.source === "agent" || d.source === "rewrite"
            ? realBreaks(d.body)
            : d.body,
        note: d.note,
        createdAt: d.createdAt,
        attachments: (d.attachments as Attachment[]).map((key) => ({
          key,
          title: ATTACHMENTS[key],
        })),
      })),
      unknown: drafts[0]
        ? unknownAmounts(`${drafts[0].subject}\n${drafts[0].body}`, facts)
        : [],
    };
  }

  async create(userId: string, billId: string) {
    const bill = await this.db.bill.findFirst({
      where: { id: billId, userId },
      select: { number: true, status: true, dispute: { select: { id: true } } },
    });
    if (!bill) throw new NotFoundException("This bill does not exist");
    if (bill.dispute) return { id: bill.dispute.id };
    const claims = await this.db.finding.count({
      where: {
        line: { billId },
        excluded: false,
        OR: [{ difference: { gt: 0 } }, { reason: "no_contract_basis" }],
      },
    });
    if (bill.status !== "ready" || !claims)
      throw new BadRequestException("There is nothing to dispute on this bill");
    const { id } = await this.db.dispute
      .create({ data: { userId, billId } })
      .catch(async (e) => {
        if ((e as { code?: string }).code !== "P2002") throw e;
        return this.db.dispute.findUniqueOrThrow({ where: { billId } });
      });
    await this.db.log(
      userId,
      `Started a dispute for bill ${bill.number}`,
      `/app/disputes/${id}`,
      id,
    );
    await this.wake(id, { type: "created" });
    return { id };
  }

  /** Saves the event before queueing it, so a restart in between loses nothing. */
  private async wake(
    id: string,
    event: NewEvent,
    status: "drafting" | "reviewing_reply" = "drafting",
  ) {
    const full = { ...event, eventId: randomUUID() } as DisputeEvent;
    await this.db.dispute.update({
      where: { id },
      data: { status, error: null, proposal: undefined, pending: full },
    });
    await this.queue.add("dispute", full.eventId, {
      disputeId: id,
      event: full,
    });
  }

  /** Job: lets the agent work on one event, then saves the result exactly once. */
  async handle(disputeId: string, event: DisputeEvent, useFallback = false) {
    const before = await this.db.dispute.findUnique({
      where: { id: disputeId },
      select: { pending: true },
    });
    if ((before?.pending as DisputeEvent | null)?.eventId !== event.eventId)
      return;
    const outcome = useFallback
      ? fallback(await gatherFacts(this.db, disputeId), event)
      : await this.agent.run(disputeId, event);
    await this.save(disputeId, event, outcome, useFallback);
  }

  private async save(
    id: string,
    event: DisputeEvent,
    outcome: Outcome,
    aiDown: boolean,
  ) {
    await this.db.$transaction(async (tx) => {
      // whoever clears the pending event first is the only one who writes
      const claimed = await tx.dispute.updateMany({
        where: { id, pending: { path: ["eventId"], equals: event.eventId } },
        data: { pending: { eventId: null } },
      });
      if (!claimed.count) return;
      const { userId, bill } = await tx.dispute.findUniqueOrThrow({
          where: { id },
          select: {
            userId: true,
            bill: { select: { contract: { select: { currency: true } } } },
          },
        }),
        currency = bill.contract.currency as Currency;
      const log = (text: string) =>
        tx.event.create({
          data: { userId, disputeId: id, text, href: `/app/disputes/${id}` },
        });
      const draft = (
        d: Text & { attachments: Attachment[] },
        source: DraftSource,
      ) =>
        tx.draft.create({
          data: {
            disputeId: id,
            eventId: event.eventId,
            source,
            subject: d.subject,
            body: d.body,
            attachments: d.attachments,
            note: event.type === "rewrite" ? event.note : null,
          },
        });
      const error = aiDown
        ? event.type === "rewrite"
          ? "The AI is not available right now, so the email was not changed. Try again in a few minutes, or edit it yourself."
          : "The AI is not available right now, so this is a plain email built from your findings."
        : null;

      if (outcome.kind === "leave_out") {
        await tx.dispute.update({
          where: { id },
          data: {
            status: "draft_ready",
            proposal: {
              findingIds: outcome.findingIds,
              amount: outcome.amount,
              note: event.type === "rewrite" ? event.note : "",
            },
          },
        });
      } else if (outcome.kind === "draft") {
        if (!(aiDown && event.type === "rewrite"))
          await draft(
            outcome,
            outcome.source === "template"
              ? "template"
              : event.type === "rewrite"
                ? "rewrite"
                : "agent",
          );
        await tx.dispute.update({
          where: { id },
          data: { status: "draft_ready", error },
        });
        await log(
          {
            created: "Wrote the first email",
            follow_up: "Wrote a follow-up",
            rewrite: "Rewrote the email",
            credit_missing: "Wrote an email about the missing credit",
            reply: "Wrote an answer",
          }[event.type],
        );
      } else if (event.type === "reply") {
        const { outcome: result, amount, summary, answer } = outcome;
        await tx.message.update({
          where: { id: event.messageId },
          data: { reading: { outcome: result, amount, summary } },
        });
        if (answer)
          await draft(
            { ...answer, attachments: ["evidence"] },
            aiDown ? "template" : "agent",
          );
        await tx.dispute.update({
          where: { id },
          data:
            result === "accepted"
              ? {
                  status: "waiting_for_credit",
                  agreed: amount,
                  remindAt: null,
                  error: null,
                }
              : { status: "draft_ready", error },
        });
        await log(
          {
            accepted: `The vendor agreed to credit ${formatMoney(amount ?? 0, currency)}`,
            partly_accepted:
              amount === null
                ? "The vendor agreed to part of the claim"
                : `The vendor agreed to ${formatMoney(amount, currency)} of the claim`,
            refused: "The vendor refused the claim",
            question: "The vendor asked a question",
          }[result],
        );
      }
    });
  }

  private async open(
    userId: string,
    id: string,
    ...states: Prisma.DisputeGetPayload<object>["status"][]
  ) {
    const dispute = await this.own(userId, id);
    if (!states.includes(dispute.status))
      throw new BadRequestException(
        {
          drafting: "The email is still being written",
          reviewing_reply: "The reply is still being read",
          closed: "This dispute is closed",
        }[dispute.status as string] ?? "That is not possible at this stage",
      );
    return dispute;
  }

  /** Typing is kept as one version. A new version starts after a rewrite or a pause of ten minutes. */
  async saveDraft(userId: string, id: string, text: Text) {
    await this.open(userId, id, "draft_ready");
    const latest = await this.db.draft.findFirst({
      where: { disputeId: id },
      orderBy: { createdAt: "desc" },
    });
    if (latest?.subject === text.subject && latest.body === text.body) return;
    if (
      latest?.source === "manual" &&
      Date.now() - latest.createdAt.getTime() < 600_000
    )
      await this.db.draft.update({ where: { id: latest.id }, data: text });
    else
      await this.db.draft.create({
        data: {
          ...text,
          disputeId: id,
          source: "manual",
          attachments: latest?.attachments ?? ["evidence"],
        },
      });
  }

  async rewrite(userId: string, id: string, note: string, text: Text) {
    await this.saveDraft(userId, id, text);
    await this.db.dispute.update({
      where: { id },
      data: { proposal: { findingIds: [] } },
    });
    await this.wake(id, { type: "rewrite", note });
  }

  async restore(userId: string, id: string, draftId: string) {
    await this.open(userId, id, "draft_ready");
    const old = await this.db.draft.findFirst({
      where: { id: draftId, disputeId: id },
    });
    if (!old) throw new NotFoundException("That version does not exist");
    await this.db.draft.create({
      data: {
        disputeId: id,
        source: old.source,
        subject: old.subject,
        body: old.body,
        attachments: old.attachments as Prisma.InputJsonValue,
        note: "Restored",
      },
    });
  }

  /** Code changes the claim. The agent then only updates the wording. */
  async leaveOut(
    userId: string,
    id: string,
    findingIds: string[],
    excluded: boolean,
  ) {
    const dispute = await this.open(userId, id, "draft_ready");
    const changed = await this.db.finding.updateMany({
      where: { id: { in: findingIds }, line: { billId: dispute.billId } },
      data: { excluded },
    });
    if (!changed.count)
      throw new BadRequestException("Those charges are not part of this bill");
    const left = await this.db.finding.count({
      where: {
        line: { billId: dispute.billId },
        excluded: false,
        OR: [{ difference: { gt: 0 } }, { reason: "no_contract_basis" }],
      },
    });
    if (!left) {
      await this.db.finding.updateMany({
        where: { id: { in: findingIds } },
        data: { excluded: !excluded },
      });
      throw new BadRequestException(
        "A dispute needs at least one charge. Close it instead.",
      );
    }
    await this.db.dispute.update({
      where: { id },
      data: { proposal: { findingIds: [] } },
    });
    await this.db.log(
      userId,
      excluded
        ? "Left charges out of the claim"
        : "Put charges back into the claim",
      `/app/disputes/${id}`,
      id,
    );
    await this.wake(id, {
      type: "rewrite",
      note: `The claim changed: some charges were ${excluded ? "removed" : "added back"}. Update the charges and the total in the email to match the current findings. Keep everything else.`,
    });
  }
  async keepAll(userId: string, id: string) {
    await this.open(userId, id, "draft_ready");
    await this.db.dispute.update({
      where: { id },
      data: { proposal: { findingIds: [] } },
    });
  }

  async sent(userId: string, id: string, text: Text) {
    const dispute = await this.open(userId, id, "draft_ready"),
      sentAt = new Date(),
      remindAt = new Date(sentAt.getTime() + FOLLOW_UP_DAYS * 86_400_000);
    await this.saveDraft(userId, id, text);
    await this.db.$transaction([
      this.db.message.create({
        data: {
          disputeId: id,
          kind: "sent",
          body: `${text.subject}\n\n${text.body}`,
        },
      }),
      this.db.dispute.update({
        where: { id },
        data: { status: "waiting_for_vendor", sentAt, remindAt, error: null },
      }),
    ]);
    await this.db.log(
      userId,
      `Email about bill ${dispute.bill.number} marked as sent`,
      `/app/disputes/${id}`,
      id,
    );
    await this.queue.add(
      "remind",
      `${id}-${sentAt.getTime()}`,
      { disputeId: id, sentAt: sentAt.toISOString() },
      FOLLOW_UP_DAYS * 86_400_000,
    );
  }

  async reply(userId: string, id: string, body: string) {
    await this.open(
      userId,
      id,
      "waiting_for_vendor",
      "waiting_for_credit",
      "draft_ready",
    );
    const message = await this.db.message.create({
      data: { disputeId: id, kind: "reply", body },
    });
    await this.db.log(
      userId,
      "Added a reply from the vendor",
      `/app/disputes/${id}`,
      id,
    );
    await this.wake(
      id,
      { type: "reply", messageId: message.id },
      "reviewing_reply",
    );
  }

  async followUp(userId: string, id: string) {
    await this.open(userId, id, "waiting_for_vendor");
    await this.wake(id, { type: "follow_up" });
  }

  /** Job: five days without a reply. Does nothing if anything has happened since. */
  async remind(id: string, sentAt: string) {
    const dispute = await this.db.dispute.findUnique({ where: { id } });
    if (
      dispute?.status === "waiting_for_vendor" &&
      dispute.sentAt?.toISOString() === sentAt
    )
      await this.wake(id, { type: "follow_up" });
  }

  async accept(userId: string, id: string, typed: string) {
    const { currency } = await this.open(
      userId,
      id,
      "draft_ready",
      "waiting_for_vendor",
    );
    const agreed = parseMoney(typed);
    if (!agreed)
      throw new BadRequestException(
        "Enter the credit they agreed to, such as 129.40",
      );
    await this.db.dispute.update({
      where: { id },
      data: {
        status: "waiting_for_credit",
        agreed,
        remindAt: null,
        error: null,
      },
    });
    await this.db.log(
      userId,
      `Accepted a credit of ${formatMoney(agreed, currency)}`,
      `/app/disputes/${id}`,
      id,
    );
  }

  async close(userId: string, id: string, typed: string) {
    const { currency } = await this.open(
      userId,
      id,
      "draft_ready",
      "waiting_for_vendor",
      "waiting_for_credit",
    );
    const recovered = parseMoney(typed);
    if (recovered === null)
      throw new BadRequestException("Enter how much you got back, or 0");
    await this.db.dispute.update({
      where: { id },
      data: {
        status: "closed",
        recovered,
        closedAt: new Date(),
        remindAt: null,
        error: null,
      },
    });
    await this.db.log(
      userId,
      recovered
        ? `Closed the dispute with ${formatMoney(recovered, currency)} recovered`
        : "Closed the dispute with nothing recovered",
      `/app/disputes/${id}`,
      id,
    );
  }

  /** Looks on a new bill for credits that were promised. Only a credit that names the invoice or matches the amount exactly counts. */
  async lookForCredits(billId: string) {
    const bill = await this.db.bill.findUniqueOrThrow({
        where: { id: billId },
        omit: { data: true },
        include: {
          lines: { where: { total: { lt: 0 } } },
          contract: { select: { currency: true } },
        },
      }),
      currency = bill.contract.currency as Currency;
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
    const first = await this.db.bill.updateMany({
      where: { id: billId, creditsUsed: false },
      data: { creditsUsed: true },
    });
    if (!first.count) return;
    const free = new Set(bill.lines);
    for (const d of waiting) {
      const due = (d.agreed ?? 0n) - d.recovered,
        names = new RegExp(
          `(^|[^\\w])${d.bill.number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w])`,
          "i",
        );
      const named = [...free].filter((l) => names.test(l.label)),
        exact = [...free].find((l) => -l.total === due),
        found = named.length ? named : exact ? [exact] : [];
      found.forEach((l) => free.delete(l));
      const received = found.reduce((sum, l) => sum - l.total, 0n),
        recovered = d.recovered + received,
        href = `/app/disputes/${d.id}`;
      if (received > 0n)
        await this.db.log(
          d.userId,
          `Bill ${bill.number} shows a credit of ${formatMoney(Number(received), currency)} for bill ${d.bill.number}`,
          href,
          d.id,
        );
      if (received >= due) {
        await this.db.dispute.update({
          where: { id: d.id },
          data: { status: "closed", recovered, closedAt: new Date() },
        });
        await this.db.log(
          d.userId,
          `Closed the dispute for bill ${d.bill.number}: ${formatMoney(Number(recovered), currency)} recovered`,
          href,
          d.id,
        );
      } else {
        await this.db.dispute.update({
          where: { id: d.id },
          data: { recovered },
        });
        await this.wake(d.id, {
          type: "credit_missing",
          billNumber: bill.number,
          found: Number(received),
        });
      }
    }
  }
}
