import type { Db } from "../db";
import type { Prisma } from "../generated/prisma/client";
import {
  describeTerms,
  formatMoney,
  type Currency,
  type Money,
  type Terms,
} from "../pricing";

export const ATTACHMENTS = {
  evidence: "Evidence CSV",
  bill: "Original bill",
  contract: "Contract pages",
} as const;
export type Attachment = keyof typeof ATTACHMENTS;

/** Findings that belong in a dispute: overcharges, and charges the contract never mentions. */
export const DISPUTABLE = {
  OR: [{ difference: { gt: 0 } }, { reason: "no_contract_basis" }],
} satisfies Prisma.FindingWhereInput;

/** Findings with the same charge, reason and rule. An email talks about these, not about single lines. */
type Group = {
  charge: string;
  reason: string;
  findingIds: string[];
  excluded: boolean;
  lines: number;
  billed: Money;
  /** null when the contract has no price for it. */
  agreed: Money | null;
  difference: Money | null;
  rule: { terms: string; quote: string; page: number } | null;
  examples: string[];
};

const MAX_EXAMPLES = 3;

function findDispute(db: Db, id: string) {
  return db.dispute.findUniqueOrThrow({
    where: { id },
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
}

function findDisputedLines(db: Db, billId: string) {
  return db.billLine.findMany({
    where: { billId, finding: DISPUTABLE },
    include: { finding: true },
    orderBy: { position: "asc" },
  });
}

type Dispute = Awaited<ReturnType<typeof findDispute>>;
type DisputedLine = Awaited<ReturnType<typeof findDisputedLines>>[number];
type SavedRule = Dispute["bill"]["contract"]["rules"][number];

/** All that an email about this bill may be based on. Built by code from saved records. */
export async function gatherFacts(db: Db, disputeId: string) {
  const dispute = await findDispute(db, disputeId);
  const currency = dispute.bill.contract.currency as Currency;
  const lines = await findDisputedLines(db, dispute.billId);

  const groups = groupLines(lines, dispute.bill.contract.rules, currency);
  const claimed = groups.filter((group) => !group.excluded);
  const claimedLines = lines.filter((line) => !line.finding!.excluded);

  return {
    dispute,
    currency,
    groups: groups.map((group, i) => ({ ...group, number: i + 1 })),
    total: claimed.reduce((sum, group) => sum + (group.difference ?? 0), 0),
    /** Groups with an amount to pay back. */
    claims: claimed.filter((group) => group.difference !== null),
    /** Groups the vendor has to explain. */
    questions: claimed.filter((group) => group.difference === null),
    lineNumbers: new Set(claimedLines.map((line) => line.position)),
    /** Every amount in the findings, line by line, for checking emails. */
    amounts: claimedLines.flatMap(amountsOfLine),
  };
}
export type Facts = Awaited<ReturnType<typeof gatherFacts>>;

function amountsOfLine({ total, finding }: DisputedLine): Money[] {
  return [total, finding!.expected, finding!.difference]
    .filter((amount) => amount !== null)
    .map(Number);
}

function groupLines(
  lines: DisputedLine[],
  rules: SavedRule[],
  currency: Currency,
): Group[] {
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const finding = line.finding!;
    const rule = rules.find((r) => r.id === finding.ruleId);
    const charge = rule?.name ?? line.label;
    const key = [charge, finding.reason, rule?.id, finding.excluded].join("|");

    let group = groups.get(key);
    if (!group) {
      group = {
        charge,
        reason: finding.reason,
        findingIds: [],
        excluded: finding.excluded,
        lines: 0,
        billed: 0,
        agreed: finding.expected === null ? null : 0,
        difference: finding.difference === null ? null : 0,
        rule: describeRule(rule, currency),
        examples: [],
      };
      groups.set(key, group);
    }

    group.findingIds.push(finding.id);
    group.lines++;
    group.billed += Number(line.total);
    if (group.agreed !== null) group.agreed += Number(finding.expected ?? 0);
    if (group.difference !== null) {
      group.difference += Number(finding.difference ?? 0);
    }
    if (group.examples.length < MAX_EXAMPLES) {
      group.examples.push(describeLine(line, currency));
    }
  }
  return [...groups.values()];
}

function describeRule(
  rule: SavedRule | undefined,
  currency: Currency,
): Group["rule"] {
  if (!rule?.terms) return null;
  return {
    terms: describeTerms(rule.terms as unknown as Terms, currency),
    quote: rule.sourceQuote,
    page: rule.page,
  };
}

/** "Line 12, order 1001: STOR-PLT, billed $18.00, agreed $15.00. 1 x $15.00 = $15.00" */
function describeLine(line: DisputedLine, currency: Currency): string {
  const { expected, calculation } = line.finding!;
  const order = line.orderId ? `, order ${line.orderId}` : "";
  const billed = formatMoney(Number(line.total), currency);
  const agreed =
    expected === null
      ? ""
      : `, agreed ${formatMoney(Number(expected), currency)}`;
  return `Line ${line.position}${order}: ${line.label}, billed ${billed}${agreed}. ${calculation}`;
}

/** One kind of charge can have several groups, such as a wrong price and a wrong quantity. Added up here, so the agent never has to. */
export function chargeTotals(
  groups: Pick<Group, "charge" | "difference" | "excluded">[],
): { charge: string; total: Money }[] {
  const totals = new Map<string, Money>();
  for (const { charge, difference, excluded } of groups) {
    if (excluded || difference === null) continue;
    totals.set(charge, (totals.get(charge) ?? 0) + difference);
  }
  return [...totals].map(([charge, total]) => ({ charge, total }));
}
