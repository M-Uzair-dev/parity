import {
  currencyIn,
  describeTerms,
  formatMoney,
  formatRate,
  parseMoney,
  roundToCents,
  type Currency,
  type Money,
  type Terms,
} from "../pricing";
import type { Db } from "../db";

export const ATTACHMENTS = {
  evidence: "Evidence CSV",
  bill: "Original bill",
  contract: "Contract pages",
} as const;
export type Attachment = keyof typeof ATTACHMENTS;

/** All that an email about this bill may be based on. Built by code from saved records. */
export async function gatherFacts(db: Db, disputeId: string) {
  const dispute = await db.dispute.findUniqueOrThrow({
    where: { id: disputeId },
    include: {
      user: true,
      messages: { orderBy: { createdAt: "asc" } },
      drafts: { orderBy: { createdAt: "desc" }, take: 1 },
      bill: {
        omit: { data: true },
        include: {
          vendor: { select: { id: true, name: true } },
          contract: { select: { rules: true, currency: true } },
        },
      },
    },
  });
  const currency = dispute.bill.contract.currency as Currency;
  const lines = await db.billLine.findMany({
    where: {
      billId: dispute.billId,
      finding: {
        OR: [{ difference: { gt: 0 } }, { reason: "no_contract_basis" }],
      },
    },
    include: { finding: true },
    orderBy: { position: "asc" },
  });
  const rules = new Map(dispute.bill.contract.rules.map((r) => [r.id, r]));

  type Group = {
    charge: string;
    reason: string;
    findingIds: string[];
    excluded: boolean;
    lines: number;
    billed: Money;
    agreed: Money | null;
    difference: Money | null;
    rule: { terms: string; quote: string; page: number } | null;
    examples: string[];
  };
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const f = line.finding!,
      rule = f.ruleId ? rules.get(f.ruleId) : undefined,
      charge = rule?.name ?? line.label,
      id = `${charge}|${f.reason}|${rule?.id ?? ""}|${f.excluded}`;
    const group = groups.get(id) ?? {
      charge,
      reason: f.reason,
      findingIds: [],
      excluded: f.excluded,
      lines: 0,
      billed: 0,
      agreed: f.expected === null ? null : 0,
      difference: f.difference === null ? null : 0,
      rule: rule?.terms
        ? {
            terms: describeTerms(rule.terms as unknown as Terms, currency),
            quote: rule.sourceQuote,
            page: rule.page,
          }
        : null,
      examples: [],
    };
    group.findingIds.push(f.id);
    group.lines++;
    group.billed += Number(line.total);
    if (group.agreed !== null) group.agreed += Number(f.expected ?? 0);
    if (group.difference !== null)
      group.difference += Number(f.difference ?? 0);
    if (group.examples.length < 3)
      group.examples.push(
        `Line ${line.position}${line.orderId ? `, order ${line.orderId}` : ""}: ${line.label}, billed ${formatMoney(Number(line.total), currency)}${f.expected === null ? "" : `, agreed ${formatMoney(Number(f.expected), currency)}`}. ${f.calculation}`,
      );
    groups.set(id, group);
  }
  const all = [...groups.values()],
    kept = all.filter((g) => !g.excluded);
  return {
    dispute,
    currency,
    groups: all.map((g, i) => ({ ...g, number: i + 1 })),
    total: kept.reduce((sum, g) => sum + (g.difference ?? 0), 0),
    claims: kept.filter((g) => g.difference !== null),
    questions: kept.filter((g) => g.difference === null),
    lineNumbers: new Set(
      lines.filter((l) => !l.finding!.excluded).map((l) => l.position),
    ),
    /** The findings line by line, for checking amounts. */
    amounts: lines
      .filter((l) => !l.finding!.excluded)
      .flatMap((l) =>
        [l.total, l.finding!.expected, l.finding!.difference].flatMap((m) =>
          m === null ? [] : [Number(m)],
        ),
      ),
  };
}
export type Facts = Awaited<ReturnType<typeof gatherFacts>>;

/** One kind of charge can have several findings, such as a wrong price and a wrong quantity. Added up here, so the agent never has to. */
export function chargeTotals(
  groups: Pick<Facts["groups"][number], "charge" | "difference" | "excluded">[],
): { charge: string; total: Money }[] {
  const totals = new Map<string, Money>();
  for (const g of groups)
    if (!g.excluded && g.difference !== null)
      totals.set(g.charge, (totals.get(g.charge) ?? 0) + g.difference);
  return [...totals].map(([charge, total]) => ({ charge, total }));
}

const AMOUNT = /[$£€]\s?(\d[\d,]*(?:\.\d+)?)/g;
export const amountsIn = (text: string) =>
  [...text.matchAll(AMOUNT)].flatMap((m) => {
    const a = parseMoney(m[1]!.replace(/,$/, ""));
    return a === null ? [] : [a];
  });

/** Amounts in an email that do not come from the findings, the contract, the vendor or the user. */
export function unknownAmounts(
  text: string,
  facts: Facts,
  extra: Money[] = [],
): string[] {
  const { dispute, groups, total, amounts } = facts,
    known = new Set<Money>([
      total,
      Number(dispute.bill.billed),
      Number(dispute.agreed ?? 0),
      total - Number(dispute.agreed ?? 0),
      Number(dispute.recovered),
      Number(dispute.agreed ?? total) - Number(dispute.recovered),
      ...amounts,
      ...chargeTotals(groups).map((t) => t.total),
      ...extra,
    ]);
  for (const g of groups)
    if (!g.excluded) {
      for (const m of [g.billed, g.agreed, g.difference])
        if (m !== null) known.add(m);
      if (g.rule)
        for (const m of amountsIn(
          `${g.rule.quote} ${g.rule.terms} ${g.examples.join(" ")}`,
        ))
          known.add(m);
    }
  for (const m of dispute.messages)
    for (const a of amountsIn(m.body)) known.add(a);
  const cents = new Set([...known].map(roundToCents));
  // the right number in the wrong currency is wrong too
  const foreign = [...text.matchAll(AMOUNT)]
    .map((m) => m[0].replace(/,$/, ""))
    .filter(
      (a) =>
        currencyIn(a) !== (facts.currency ?? "USD") &&
        !dispute.messages.some((m) => m.body.includes(a)),
    );
  return [
    ...new Set([
      ...foreign,
      ...amountsIn(text)
        .filter((a) => !known.has(a) && !cents.has(a))
        .map((a) => formatRate(a, facts.currency)),
    ]),
  ];
}

/** Line and page numbers an email mentions that do not belong to these findings. */
export function wrongReferences(text: string, facts: Facts): string[] {
  const pages = new Set(
    facts.groups.flatMap((g) => (g.rule?.page ? [g.rule.page] : [])),
  );
  const mentioned = (word: string) =>
    [
      ...text.matchAll(
        new RegExp(
          `\\b${word}s?\\s+((?:#?\\d+(?:\\s*(?:,|and|&|to|-)\\s*)?)+)`,
          "gi",
        ),
      ),
    ]
      .flatMap((m) => m[1]!.match(/\d+/g) ?? [])
      .map(Number);
  return [
    ...mentioned("line")
      .filter((n) => !facts.lineNumbers.has(n))
      .map((n) => `line ${n}`),
    ...mentioned("page")
      .filter((n) => !pages.has(n))
      .map((n) => `page ${n}`),
  ];
}

/** A plain email written by code. Used when the AI is unavailable or its draft keeps failing the checks. */
export function templateEmail(
  facts: Facts,
  kind: "created" | "follow_up" | "reply" | "credit_missing",
) {
  const { dispute, claims, questions, total } = facts,
    { bill } = dispute,
    number = bill.number,
    money = (m: Money) => formatMoney(m, facts.currency),
    signature = dispute.user.isGuest ? "Accounts team" : dispute.user.name;
  const list = claims
    .map(
      (g) =>
        `- ${g.charge}, ${g.lines} ${g.lines === 1 ? "line" : "lines"}: billed ${money(g.billed)}, agreed ${money(g.agreed!)}, difference ${money(g.difference!)}${g.rule?.page ? ` (contract page ${g.rule.page})` : ""}`,
    )
    .join("\n");
  const ask = questions.length
    ? `\n\nWe could not find these charges in our contract. Please tell us which clause they come from:\n${questions.map((g) => `- ${g.charge}: ${money(g.billed)}`).join("\n")}`
    : "";
  const owed = money(
    dispute.agreed === null
      ? total
      : Number(dispute.agreed) - Number(dispute.recovered),
  );
  const opening = {
    created: total
      ? `We checked invoice ${number} against our contract and found ${money(total)} in charges above the agreed prices:\n\n${list}`
      : `We checked invoice ${number} against our contract and have a question about it.`,
    follow_up: `We wrote to you about invoice ${number} and have not had a reply yet. The amount in question is ${owed}:\n\n${list}`,
    reply: `Thank you for your reply about invoice ${number}. We have checked it again and our figures are:\n\n${list}`,
    credit_missing: `You agreed to a credit for invoice ${number}. We checked your latest invoice and ${owed} of it is still missing.`,
  }[kind];
  return {
    subject: `Invoice ${number}: ${total ? `${owed} to correct` : "question about a charge"}`,
    body: `Hello,\n\n${opening}${kind === "created" ? ask : ""}\n\n${kind === "credit_missing" ? "Please add it to the next invoice or tell us when it will arrive." : total ? "Please send a credit note for this amount, or tell us which part you see differently. The attached file shows every line." : "Thank you for your help."}\n\nKind regards,\n${signature}`,
    attachments: (kind === "created"
      ? ["evidence", "bill", "contract"]
      : ["evidence"]) as Attachment[],
  };
}
