import {
  actualQuantity,
  auditLines,
  partRule,
  ruleOn,
  type Audit,
  type Currency,
  type Part,
  type BillLine as PricedLine,
  type Rule as PriceRule,
  type Terms,
} from "../pricing";
import type { BillLine, Rule } from "../generated/prisma/client";
import { labelKey } from "./matcher";

const NOTHING = " not in the contract";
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

export const priceRules = (rules: SavedRule[]): PriceRule[] =>
  rules
    .filter((r) => r.status === "ready" && r.terms)
    .map((r) => ({
      ...(r.terms as unknown as Terms),
      id: r.id,
      charge: r.charge,
      sourceQuote: r.sourceQuote,
      page: r.page,
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo,
    }));

/** A saved label match is a charge, or one part of it: "pick_pack#first". */
export function splitMatch(match: string): { charge: string; part?: Part } {
  const [charge = "", part] = match.split("#");
  return part === "first" || part === "extra" ? { charge, part } : { charge };
}
/** Whether a label names only the first item of an order, or only the extra ones. */
export function partIn(label: string): Part | undefined {
  const first = /\b(first|1st)\b/i.test(label),
    extra = /\b(additional|extra|further|subsequent|addl|add)\b/i.test(label);
  return first === extra ? undefined : first ? "first" : "extra";
}

/** Runs the calculator over one bill. Credits are left out: they are not charges. */
export function checkBill(
  lines: Line[],
  rules: SavedRule[],
  labels: ReadonlyMap<string, string | null>,
  orders: ReadonlyMap<string, number> | null,
  date: string,
  currency?: Currency,
): Audit {
  const priced = priceRules(rules),
    known = new Set(priced.map((r) => r.charge));
  const unclear = Object.fromEntries(
    rules
      .filter((r) => !known.has(r.charge))
      .map((r) => [
        r.charge,
        r.problem ?? "The clause for this charge is still unclear",
      ]),
  );
  const input = lines
    .filter((l) => l.total >= 0n)
    .map((l): PricedLine => {
      const { charge, part } = splitMatch(
          labels.get(labelKey(l.label)) ?? NOTHING,
        ),
        rule = ruleOn(priced, charge, l.serviceDate ?? date);
      const line = {
        orderId: l.orderId ?? undefined,
        billedQuantity: l.quantity,
      };
      return {
        ...line,
        lineId: l.id,
        label: l.label,
        charge,
        part,
        serviceDate: l.serviceDate ?? undefined,
        billedTotal: Number(l.total),
        actualQuantity: actualQuantity(
          typeof rule === "string" || !rule ? null : partRule(rule, part),
          line,
          orders,
        ),
      };
    });
  return auditLines(input, priced, { date, unclear, currency });
}
