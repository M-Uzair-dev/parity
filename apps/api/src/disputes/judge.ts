import type { z } from "zod";
import { formatMoney, parseMoney, type Money } from "../pricing";
import type { DisputeEvent } from "../queue";
import { replyText } from "./agent-prompt";
import { unknownAmounts, wrongReferences } from "./email-checks";
import type { Attachment, Facts } from "./facts";
import { Draft, LeaveOut, Reading } from "./hand-in-forms";

type Email = { subject: string; body: string };
type ReplyOutcome = z.infer<typeof Reading>["outcome"];

/** What one run of the agent leads to. */
export type Outcome =
  | {
      kind: "draft";
      subject: string;
      body: string;
      attachments: Attachment[];
      source: "agent" | "template";
    }
  | { kind: "leave_out"; findingIds: string[]; amount: Money }
  | {
      kind: "reading";
      outcome: ReplyOutcome;
      amount: Money | null;
      summary: string;
      answer: Email | null;
    };

/** Why the work is refused. The agent reads this and tries again. */
type Refusal = string;
const refuse = (reason: string): Refusal => `Not accepted. ${reason}`;

/** Checks what the agent hands in. Returns the reason when it cannot be accepted, so the agent can correct it. */
export function judge(
  tool: string,
  args: unknown,
  facts: Facts,
  event: DisputeEvent,
): Outcome | Refusal {
  switch (tool) {
    case "hand_in_draft":
      return judgeDraft(args, facts, event);
    case "suggest_leaving_out":
      return judgeLeavingOut(args, facts, event);
    case "hand_in_reading":
      return judgeReading(args, facts, event);
    default:
      return "Unknown tool";
  }
}

function judgeDraft(
  args: unknown,
  facts: Facts,
  event: DisputeEvent,
): Outcome | Refusal {
  const form = Draft.safeParse(args);
  if (!form.success) return refuse(form.error.issues[0]!.message);

  const { subject, attachments } = form.data;
  const body = realBreaks(form.data.body);
  const problem = problemWith({ subject, body }, facts, event);
  if (problem) return problem;

  const total = formatMoney(facts.total, facts.currency);
  const needsTotal = event.type === "created" && facts.total > 0;
  if (needsTotal && !body.includes(total)) {
    return refuse(`The email must state the total, ${total}.`);
  }
  return {
    kind: "draft",
    source: "agent",
    subject,
    body,
    attachments: [...new Set(attachments)],
  };
}

function judgeLeavingOut(
  args: unknown,
  facts: Facts,
  event: DisputeEvent,
): Outcome | Refusal {
  const form = LeaveOut.safeParse(args);
  const numbers = form.success ? form.data.groups : [];
  const chosen = facts.groups.filter(
    (group) => !group.excluded && numbers.includes(group.number),
  );
  if (event.type !== "rewrite" || !chosen.length) {
    return refuse(
      "Give the numbers of finding groups that are still in the claim.",
    );
  }
  return {
    kind: "leave_out",
    findingIds: chosen.flatMap((group) => group.findingIds),
    amount: chosen.reduce((sum, group) => sum + (group.difference ?? 0), 0),
  };
}

function judgeReading(
  args: unknown,
  facts: Facts,
  event: DisputeEvent,
): Outcome | Refusal {
  const form = Reading.safeParse(args);
  if (!form.success) return refuse(form.error.issues[0]!.message);

  const amount =
    form.data.amount === null ? null : parseMoney(form.data.amount);
  if (form.data.amount !== null && amount === null) {
    return refuse(
      "The amount must be a single number copied from the reply, or null.",
    );
  }
  if (amount !== null && !mentionsAmount(replyText(event, facts), amount)) {
    return refuse(
      "That amount does not appear in the reply. Copy it exactly or use null.",
    );
  }

  const outcome = correctOutcome(form.data.outcome, amount, facts.total);
  const summary = form.data.summary.trim();

  const answer = form.data.answer && {
    subject: form.data.answer.subject,
    body: realBreaks(form.data.answer.body),
  };
  if (outcome !== "accepted" && !answer) {
    return refuse("Write the next email as well.");
  }
  const problem = answer && problemWith(answer, facts, event);
  if (problem) return problem;

  switch (outcome) {
    case "accepted":
      return {
        kind: "reading",
        outcome,
        amount: amount ?? facts.total,
        summary,
        answer: null,
      };
    case "partly_accepted":
      return { kind: "reading", outcome, amount, summary, answer };
    case "refused":
    case "question":
      return { kind: "reading", outcome, amount: null, summary, answer };
  }
}

/** The amount decides between "all of it" and "a part", whatever the AI called it. */
function correctOutcome(
  outcome: ReplyOutcome,
  amount: Money | null,
  total: Money,
): ReplyOutcome {
  if (amount === null) return outcome;
  if (outcome === "accepted" && amount < total) return "partly_accepted";
  if (outcome === "partly_accepted" && total > 0 && amount >= total) {
    return "accepted";
  }
  return outcome;
}

function mentionsAmount(text: string, amount: Money): boolean {
  const numbers =
    text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];
  return numbers.some((number) => parseMoney(number) === amount);
}

/** What is untrue or unfinished in an email, or null when it can be used. */
function problemWith(
  { subject, body }: Email,
  facts: Facts,
  event: DisputeEvent,
): Refusal | null {
  const amounts = unknownAmounts(
    `${subject}\n${body}`,
    facts,
    amountsInEvent(event),
  );
  if (amounts.length) {
    return refuse(
      `These amounts are not in the findings: ${amounts.join(", ")}. Use only amounts the tools give you, and do not add amounts together yourself.`,
    );
  }

  const references = wrongReferences(body, facts);
  if (references.length) {
    return refuse(
      `These do not match the findings: ${references.join(", ")}. Copy line and page numbers from the tools, or leave them out.`,
    );
  }

  const hasPlaceholder = /\[[^\]\n]{2,40}\]|\{\{/.test(body);
  if (hasPlaceholder) {
    return refuse("The email still has a placeholder in brackets.");
  }
  if (body.trim().length < 40 || !subject.trim()) {
    return refuse("The email is empty or too short.");
  }
  return null;
}

/** Amounts the email may use because the event itself mentions them. */
function amountsInEvent(event: DisputeEvent): Money[] {
  if (event.type === "credit_missing") return [event.found];
  if (event.type !== "rewrite") return [];

  const numbers = event.note.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return numbers.map(parseMoney).filter((amount) => amount !== null);
}

/** The AI sometimes writes a line break as the two characters \n, which would show up in the email. */
export const realBreaks = (text: string) => text.replace(/\\r\\n|\\n/g, "\n");
