import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { z } from "zod";
import { geminiSchema } from "../ai";
import type { Db } from "../db";
import { formatMoney, type Money } from "../pricing";
import type { DisputeEvent } from "../queue";
import { chargeTotals, type Facts } from "./facts";
import { Draft, LeaveOut, Reading } from "./hand-in-forms";

/** Read-only: the agent can look things up but has no way to change a record. */
export function lookUpTools(db: Db, facts: Facts): StructuredToolInterface[] {
  return [
    tool(() => JSON.stringify(findings(facts)), {
      name: "get_findings",
      description:
        "The overcharges and open questions on this bill, grouped, with totals",
      schema: z.object({}),
    }),
    tool(({ group }) => clause(facts, group), {
      name: "get_clause",
      description:
        "The contract clause and example lines behind one finding group",
      schema: z.object({ group: z.number().int() }),
    }),
    tool(() => JSON.stringify(history(facts)), {
      name: "get_history",
      description: "Every email sent and every reply received in this dispute",
      schema: z.object({}),
    }),
    tool(async () => JSON.stringify(await laterCredits(db, facts)), {
      name: "find_credits",
      description: "Credits on later bills from the same vendor",
      schema: z.object({}),
    }),
  ];
}

/** The only ways to finish. They do nothing themselves: `judge` decides whether the work is accepted. */
export function handInTools(event: DisputeEvent): StructuredToolInterface[] {
  const handIn = (name: string, description: string, form: z.ZodType) =>
    tool(() => "Handed in", { name, description, schema: geminiSchema(form) });

  if (event.type === "reply") {
    return [
      handIn(
        "hand_in_reading",
        "Finish: what the reply means, and the next email",
        Reading,
      ),
    ];
  }
  const draft = handIn("hand_in_draft", "Finish: the email", Draft);
  if (event.type !== "rewrite") return [draft];
  return [
    draft,
    handIn(
      "suggest_leaving_out",
      "Finish: ask the user to confirm removing findings from the claim",
      LeaveOut,
    ),
  ];
}

function findings({ dispute, groups, total, currency }: Facts) {
  const money = (amount: Money | null) =>
    amount === null ? null : formatMoney(amount, currency);

  return {
    invoice: dispute.bill.number,
    date: dispute.bill.date,
    total_overcharged: money(total),
    overcharged_by_charge: Object.fromEntries(
      chargeTotals(groups).map((c) => [c.charge, money(c.total)]),
    ),
    groups: groups
      .filter((group) => !group.excluded)
      .map((group) => ({
        number: group.number,
        charge: group.charge,
        reason: group.reason,
        lines: group.lines,
        billed: money(group.billed),
        agreed: money(group.agreed),
        overcharged: money(group.difference),
        agreed_price: group.rule?.terms ?? null,
        contract_page: group.rule?.page || null,
        example: group.examples[0] ?? null,
      })),
  };
}

function clause({ groups }: Facts, number: number): string {
  const group = groups.find((g) => g.number === number && !g.excluded);
  if (!group) return "No such group";
  return JSON.stringify({
    clause:
      group.rule?.quote.replaceAll(" | ", ", ") ??
      "The contract has no clause for this charge",
    page: group.rule?.page || null,
    examples: group.examples,
  });
}

function history({ dispute, currency }: Facts) {
  const { status, agreed, recovered, messages } = dispute;
  return {
    status,
    agreed_credit:
      agreed === null ? null : formatMoney(Number(agreed), currency),
    received: formatMoney(Number(recovered), currency),
    messages: messages.map((message) => ({
      from: message.kind === "sent" ? "us" : "vendor",
      date: message.createdAt.toISOString().slice(0, 10),
      text: message.body.slice(0, 4000),
    })),
  };
}

async function laterCredits(db: Db, { dispute, currency }: Facts) {
  const { bill, userId } = dispute;
  const credits = await db.billLine.findMany({
    where: {
      total: { lt: 0 },
      bill: {
        contract: { currency },
        vendorId: bill.vendorId,
        userId,
        createdAt: { gt: bill.createdAt },
      },
    },
    include: { bill: { select: { number: true } } },
    take: 20,
  });
  return credits.map((line) => ({
    bill: line.bill.number,
    label: line.label,
    credit: formatMoney(-Number(line.total), currency),
  }));
}
