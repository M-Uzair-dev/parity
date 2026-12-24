import { formatMoney, type Money } from "../pricing";
import type { DisputeEvent } from "../queue";
import type { Attachment, Facts } from "./facts";
import type { Outcome } from "./judge";

type EmailKind = "created" | "follow_up" | "reply" | "credit_missing";

/** What happens when the AI cannot help: a plain email, or a reply left for the user to judge. */
export function fallback(facts: Facts, event: DisputeEvent): Outcome {
  if (event.type === "reply") {
    return {
      kind: "reading",
      outcome: "question",
      amount: null,
      summary:
        "This reply could not be read automatically. Please read it yourself and choose what to do next.",
      answer: templateEmail(facts, "reply"),
    };
  }
  if (event.type === "rewrite") {
    // The email stays as it was.
    const { subject, body, attachments } = facts.dispute.drafts[0]!;
    return {
      kind: "draft",
      source: "template",
      subject,
      body,
      attachments: attachments as Attachment[],
    };
  }
  return {
    kind: "draft",
    source: "template",
    ...templateEmail(facts, event.type),
  };
}

/** A plain email written by code. Used when the AI is unavailable or its draft keeps failing the checks. */
export function templateEmail(facts: Facts, kind: EmailKind) {
  const { dispute, total, currency } = facts;
  const { number } = dispute.bill;
  const owed =
    dispute.agreed === null
      ? total
      : Number(dispute.agreed) - Number(dispute.recovered);

  const topic = total
    ? `${formatMoney(owed, currency)} to correct`
    : "question about a charge";
  const signature = dispute.user.isGuest ? "Accounts team" : dispute.user.name;
  const attachments: Attachment[] =
    kind === "created" ? ["evidence", "bill", "contract"] : ["evidence"];

  return {
    subject: `Invoice ${number}: ${topic}`,
    body: [
      "Hello,",
      opening(facts, kind, owed),
      ...(kind === "created" ? listQuestions(facts) : []),
      closing(facts, kind),
      `Kind regards,\n${signature}`,
    ].join("\n\n"),
    attachments,
  };
}

function opening(facts: Facts, kind: EmailKind, owed: Money): string {
  const { total, currency } = facts;
  const { number } = facts.dispute.bill;
  const amount = formatMoney(owed, currency);
  const claims = listClaims(facts);

  switch (kind) {
    case "created":
      if (!total) {
        return `We checked invoice ${number} against our contract and have a question about it.`;
      }
      return `We checked invoice ${number} against our contract and found ${formatMoney(total, currency)} in charges above the agreed prices:\n\n${claims}`;
    case "follow_up":
      return `We wrote to you about invoice ${number} and have not had a reply yet. The amount in question is ${amount}:\n\n${claims}`;
    case "reply":
      return `Thank you for your reply about invoice ${number}. We have checked it again and our figures are:\n\n${claims}`;
    case "credit_missing":
      return `You agreed to a credit for invoice ${number}. We checked your latest invoice and ${amount} of it is still missing.`;
  }
}

function closing(facts: Facts, kind: EmailKind): string {
  if (kind === "credit_missing") {
    return "Please add it to the next invoice or tell us when it will arrive.";
  }
  if (!facts.total) return "Thank you for your help.";
  return "Please send a credit note for this amount, or tell us which part you see differently. The attached file shows every line.";
}

function listClaims({ claims, currency }: Facts): string {
  return claims
    .map((group) => {
      const lines = `${group.lines} ${group.lines === 1 ? "line" : "lines"}`;
      const billed = formatMoney(group.billed, currency);
      const agreed = formatMoney(group.agreed!, currency);
      const difference = formatMoney(group.difference!, currency);
      const page = group.rule?.page
        ? ` (contract page ${group.rule.page})`
        : "";
      return `- ${group.charge}, ${lines}: billed ${billed}, agreed ${agreed}, difference ${difference}${page}`;
    })
    .join("\n");
}

/** Charges the contract never mentions, as one paragraph, or nothing when there are none. */
function listQuestions({ questions, currency }: Facts): string[] {
  if (!questions.length) return [];
  const list = questions
    .map((group) => `- ${group.charge}: ${formatMoney(group.billed, currency)}`)
    .join("\n");
  return [
    `We could not find these charges in our contract. Please tell us which clause they come from:\n${list}`,
  ];
}
