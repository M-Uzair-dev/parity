import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Db } from "../db";
import type { DisputeStatus, Draft, Prisma } from "../generated/prisma/client";
import { isDuplicate } from "../http";
import { formatMoney, parseMoney, type Currency } from "../pricing";
import { Queue } from "../queue";
import { DisputeRunner } from "./dispute-runner.service";
import { unknownAmounts } from "./email-checks";
import { ATTACHMENTS, DISPUTABLE, gatherFacts, type Attachment } from "./facts";
import { realBreaks } from "./judge";

const MINUTE = 60_000;
const DAY = 86_400_000;
const FOLLOW_UP_AFTER = 5 * DAY;
/** Changes typed within this time stay one version of the email. */
const SAME_VERSION_FOR = 10 * MINUTE;

const NO_PROPOSAL = { findingIds: [] };

type Email = { subject: string; body: string };

/** Everything a user can see and do in a dispute. */
@Injectable()
export class DisputesService {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Queue) private queue: Queue,
    @Inject(DisputeRunner) private runner: DisputeRunner,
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

  async get(userId: string, id: string) {
    await this.find(userId, id);
    const facts = await gatherFacts(this.db, id);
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

    const { dispute } = facts;
    const latest = drafts[0];
    return {
      id,
      status: dispute.status,
      agreed: dispute.agreed,
      recovered: dispute.recovered,
      sentAt: dispute.sentAt,
      remindAt: dispute.remindAt,
      closedAt: dispute.closedAt,
      error: dispute.error,
      proposal: dispute.proposal,
      messages: dispute.messages,
      createdAt: dispute.createdAt,
      events,
      total: facts.total,
      bill: {
        id: dispute.billId,
        number: dispute.bill.number,
        vendor: dispute.bill.vendor.name,
        currency: facts.currency,
        contractId: dispute.bill.contractId,
      },
      groups: facts.groups.map(({ examples, ...group }) => ({
        ...group,
        example: examples[0],
      })),
      drafts: drafts.map(showDraft),
      unknown: latest
        ? unknownAmounts(`${latest.subject}\n${latest.body}`, facts)
        : [],
    };
  }

  /** Starts a dispute, or opens the one this bill already has. */
  async create(userId: string, billId: string) {
    const bill = await this.db.bill.findFirst({
      where: { id: billId, userId },
      select: { number: true, status: true, dispute: { select: { id: true } } },
    });
    if (!bill) throw new NotFoundException("This bill does not exist");
    if (bill.dispute) return { id: bill.dispute.id };

    const claims = await this.countClaims(billId);
    if (bill.status !== "ready" || !claims) {
      throw new BadRequestException("There is nothing to dispute on this bill");
    }

    const { id } = await this.createOnce(userId, billId);
    await this.log(userId, id, `Started a dispute for bill ${bill.number}`);
    await this.runner.wake(id, { type: "created" });
    return { id };
  }

  /** A double click creates only one dispute. */
  private async createOnce(userId: string, billId: string) {
    try {
      return await this.db.dispute.create({ data: { userId, billId } });
    } catch (e) {
      if (!isDuplicate(e)) throw e;
      return this.db.dispute.findUniqueOrThrow({ where: { billId } });
    }
  }

  /** Saves what the user typed. A new version starts after a rewrite or a pause of ten minutes. */
  async saveDraft(userId: string, id: string, email: Email) {
    await this.findIn(["draft_ready"], userId, id);
    const latest = await this.db.draft.findFirst({
      where: { disputeId: id },
      orderBy: { createdAt: "desc" },
    });
    const isUnchanged =
      latest?.subject === email.subject && latest.body === email.body;
    if (isUnchanged) return;

    const isSameVersion =
      latest?.source === "manual" &&
      Date.now() - latest.createdAt.getTime() < SAME_VERSION_FOR;
    if (isSameVersion) {
      await this.db.draft.update({ where: { id: latest.id }, data: email });
      return;
    }
    await this.db.draft.create({
      data: {
        ...email,
        disputeId: id,
        source: "manual",
        attachments: latest?.attachments ?? ["evidence"],
      },
    });
  }

  /** Lets the agent change the email the way the user asks. */
  async rewrite(userId: string, id: string, note: string, email: Email) {
    await this.saveDraft(userId, id, email);
    await this.clearProposal(id);
    await this.runner.wake(id, { type: "rewrite", note });
  }

  /** Brings back an older version of the email, as a new version. */
  async restore(userId: string, id: string, draftId: string) {
    await this.findIn(["draft_ready"], userId, id);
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

  /** Takes charges out of the claim, or puts them back. Code changes the claim, the agent then only updates the wording. */
  async leaveOut(
    userId: string,
    id: string,
    findingIds: string[],
    excluded: boolean,
  ) {
    const { billId } = await this.findIn(["draft_ready"], userId, id);
    const changed = await this.db.finding.updateMany({
      where: { id: { in: findingIds }, line: { billId } },
      data: { excluded },
    });
    if (!changed.count) {
      throw new BadRequestException("Those charges are not part of this bill");
    }

    if (!(await this.countClaims(billId))) {
      await this.db.finding.updateMany({
        where: { id: { in: findingIds } },
        data: { excluded: !excluded },
      });
      throw new BadRequestException(
        "A dispute needs at least one charge. Close it instead.",
      );
    }

    await this.clearProposal(id);
    await this.log(
      userId,
      id,
      excluded
        ? "Left charges out of the claim"
        : "Put charges back into the claim",
    );
    await this.runner.wake(id, {
      type: "rewrite",
      note: `The claim changed: some charges were ${excluded ? "removed" : "added back"}. Update the charges and the total in the email to match the current findings. Keep everything else.`,
    });
  }

  /** The user does not want to leave out what the agent suggested. */
  async keepAll(userId: string, id: string) {
    await this.findIn(["draft_ready"], userId, id);
    await this.clearProposal(id);
  }

  /** The user sent the email themselves. A reminder is set for when no reply comes. */
  async sent(userId: string, id: string, email: Email) {
    const dispute = await this.findIn(["draft_ready"], userId, id);
    const sentAt = new Date();
    const remindAt = new Date(sentAt.getTime() + FOLLOW_UP_AFTER);

    await this.saveDraft(userId, id, email);
    await this.db.$transaction([
      this.db.message.create({
        data: {
          disputeId: id,
          kind: "sent",
          body: `${email.subject}\n\n${email.body}`,
        },
      }),
      this.db.dispute.update({
        where: { id },
        data: { status: "waiting_for_vendor", sentAt, remindAt, error: null },
      }),
    ]);
    await this.log(
      userId,
      id,
      `Email about bill ${dispute.bill.number} marked as sent`,
    );
    await this.queue.add(
      "remind",
      `${id}-${sentAt.getTime()}`,
      { disputeId: id, sentAt: sentAt.toISOString() },
      FOLLOW_UP_AFTER,
    );
  }

  /** Saves a reply from the vendor and lets the agent read it. */
  async reply(userId: string, id: string, body: string) {
    await this.findIn(
      ["waiting_for_vendor", "waiting_for_credit", "draft_ready"],
      userId,
      id,
    );
    const message = await this.db.message.create({
      data: { disputeId: id, kind: "reply", body },
    });
    await this.log(userId, id, "Added a reply from the vendor");
    await this.runner.wake(
      id,
      { type: "reply", messageId: message.id },
      "reviewing_reply",
    );
  }

  async followUp(userId: string, id: string) {
    await this.findIn(["waiting_for_vendor"], userId, id);
    await this.runner.wake(id, { type: "follow_up" });
  }

  /** The user settles for a credit. Later bills are searched for it. */
  async accept(userId: string, id: string, typedAmount: string) {
    const { currency } = await this.findIn(
      ["draft_ready", "waiting_for_vendor"],
      userId,
      id,
    );
    const agreed = parseMoney(typedAmount);
    if (!agreed) {
      throw new BadRequestException(
        "Enter the credit they agreed to, such as 129.40",
      );
    }
    await this.db.dispute.update({
      where: { id },
      data: {
        status: "waiting_for_credit",
        agreed,
        remindAt: null,
        error: null,
      },
    });
    await this.log(
      userId,
      id,
      `Accepted a credit of ${formatMoney(agreed, currency)}`,
    );
  }

  async close(userId: string, id: string, typedAmount: string) {
    const { currency } = await this.findIn(
      ["draft_ready", "waiting_for_vendor", "waiting_for_credit"],
      userId,
      id,
    );
    const recovered = parseMoney(typedAmount);
    if (recovered === null) {
      throw new BadRequestException("Enter how much you got back, or 0");
    }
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
    await this.log(
      userId,
      id,
      recovered
        ? `Closed the dispute with ${formatMoney(recovered, currency)} recovered`
        : "Closed the dispute with nothing recovered",
    );
  }

  private async find(userId: string, id: string) {
    const dispute = await this.db.dispute.findFirst({
      where: { id, userId },
      include: {
        bill: {
          select: {
            number: true,
            contract: { select: { currency: true } },
          },
        },
      },
    });
    if (!dispute) throw new NotFoundException("This dispute does not exist");
    return { ...dispute, currency: dispute.bill.contract.currency as Currency };
  }

  /** Finds the dispute, and refuses when it is not in one of these stages. */
  private async findIn(stages: DisputeStatus[], userId: string, id: string) {
    const dispute = await this.find(userId, id);
    if (!stages.includes(dispute.status)) {
      throw new BadRequestException(whyNotNow(dispute.status));
    }
    return dispute;
  }

  private countClaims(billId: string) {
    return this.db.finding.count({
      where: { line: { billId }, excluded: false, ...DISPUTABLE },
    });
  }

  private async clearProposal(id: string) {
    await this.db.dispute.update({
      where: { id },
      data: { proposal: NO_PROPOSAL },
    });
  }

  private log(userId: string, id: string, text: string) {
    return this.db.log(userId, text, `/app/disputes/${id}`, id);
  }
}

function whyNotNow(status: DisputeStatus): string {
  switch (status) {
    case "drafting":
      return "The email is still being written";
    case "reviewing_reply":
      return "The reply is still being read";
    case "closed":
      return "This dispute is closed";
    default:
      return "That is not possible at this stage";
  }
}

function showDraft(draft: Draft) {
  const isFromAi = draft.source === "agent" || draft.source === "rewrite";
  const attachments = draft.attachments as Attachment[];
  return {
    id: draft.id,
    source: draft.source,
    subject: draft.subject,
    body: isFromAi ? realBreaks(draft.body) : draft.body,
    note: draft.note,
    createdAt: draft.createdAt,
    attachments: attachments.map((key) => ({ key, title: ATTACHMENTS[key] })),
  };
}
