import type { BillLine, Rule } from "../generated/prisma/client";
import {
  actualQuantity,
  auditLines,
  partRule,
  ruleOn,
  type Audit,
  type BillLine as PricedLine,
  type Currency,
  type Part,
  type Rule as PriceRule,
  type Terms,
} from "../pricing";
import { labelKey } from "./matcher";

type Line = Pick<
  BillLine,
  "id" | "label" | "orderId" | "serviceDate" | "quantity" | "total"
>;
type SavedRule = Pick<
  Rule,
  | "id"
  | "charge"
  | "name"
  | "terms"
  | "status"
  | "problem"
  | "sourceQuote"
  | "page"
  | "effectiveFrom"
  | "effectiveTo"
>;

/** Stands for "the contract has no such service". Starts with a space, so no real charge can have this key. */
const NOT_IN_CONTRACT = " not in the contract";

/** Everything needed to check one bill. */
export type BillToCheck = {
  lines: Line[];
  rules: SavedRule[];
  /** What each label means: a charge key, or null for "not in the contract". */
  labels: ReadonlyMap<string, string | null>;
  /** Item count of each order, or null when no order file was given. */
  orders: ReadonlyMap<string, number> | null;
  /** Used for lines without a date of their own. */
  date: string;
  currency?: Currency;
};

/** Runs the calculator over one bill. Credits are left out: they are not charges. */
export function checkBill(bill: BillToCheck): Audit {
  const rules = usableRules(bill.rules);
  const charges = bill.lines
    .filter((line) => line.total >= 0n)
    .map((line) => toPricedLine(line, bill, rules));

  return auditLines(charges, rules, {
    date: bill.date,
    unclear: unclearCharges(bill.rules, rules),
    currency: bill.currency,
  });
}

/** Translates a line from the warehouse's words into the contract's. */
function toPricedLine(
  line: Line,
  { labels, orders, date }: BillToCheck,
  rules: PriceRule[],
): PricedLine {
  const match = labels.get(labelKey(line.label)) ?? NOT_IN_CONTRACT;
  const { charge, part } = splitMatch(match);
  const orderId = line.orderId ?? undefined;
  const billedQuantity = line.quantity;

  const found = ruleOn(rules, charge, line.serviceDate ?? date);
  const hasRule = found && typeof found !== "string";
  const rule = hasRule ? partRule(found, part) : null;

  return {
    lineId: line.id,
    label: line.label,
    charge,
    part,
    orderId,
    serviceDate: line.serviceDate ?? undefined,
    billedQuantity,
    actualQuantity: actualQuantity(rule, { orderId, billedQuantity }, orders),
    billedTotal: Number(line.total),
  };
}

/** Only rules that passed every check may price a line. */
export function usableRules(rules: SavedRule[]): PriceRule[] {
  return rules
    .filter((rule) => rule.status === "ready" && rule.terms)
    .map((rule) => ({
      ...(rule.terms as unknown as Terms),
      id: rule.id,
      charge: rule.charge,
      sourceQuote: rule.sourceQuote,
      page: rule.page,
      effectiveFrom: rule.effectiveFrom,
      effectiveTo: rule.effectiveTo,
    }));
}

/** Charges the contract mentions but no usable rule covers, with the reason. */
function unclearCharges(
  saved: SavedRule[],
  usable: PriceRule[],
): Record<string, string> {
  const priced = new Set(usable.map((rule) => rule.charge));
  const unclear: Record<string, string> = {};
  for (const rule of saved) {
    if (priced.has(rule.charge)) continue;
    unclear[rule.charge] =
      rule.problem ?? "The clause for this charge is still unclear";
  }
  return unclear;
}

/** A saved label match is a charge, or one part of it: "pick_pack#first". */
export function splitMatch(match: string): { charge: string; part?: Part } {
  const [charge = "", part] = match.split("#");
  if (part === "first" || part === "extra") return { charge, part };
  return { charge };
}

/** Whether a label names only the first item of an order, or only the extra ones. */
export function partIn(label: string): Part | undefined {
  const isFirst = /\b(first|1st)\b/i.test(label);
  const isExtra = /\b(additional|extra|further|subsequent|addl|add)\b/i.test(
    label,
  );
  if (isFirst && !isExtra) return "first";
  if (isExtra && !isFirst) return "extra";
  return undefined;
}

/** Some warehouses bill these rules on two lines: the first item, and the extra ones. */
export function hasTwoParts(terms: unknown): boolean {
  return (terms as Terms | null)?.type === "first_plus_additional";
}
