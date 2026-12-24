import type { BillStatus, ContractStatus, DisputeStatus, Reason } from "./api";

export type Tone = "calm" | "todo" | "over" | "good";
export const CONTRACT: Record<ContractStatus, [string, Tone]> = {
  reading: ["Reading", "calm"],
  needs_review: ["Needs your check", "todo"],
  active: ["Ready", "good"],
  failed: ["Could not be read", "over"],
};
export const BILL: Record<BillStatus, [string, Tone]> = {
  checking: ["Checking", "calm"],
  needs_labels: ["Match the labels", "todo"],
  ready: ["Checked", "good"],
  failed: ["Could not be read", "over"],
};
export const DISPUTE: Record<DisputeStatus, [string, Tone]> = {
  drafting: ["Writing the email", "calm"],
  draft_ready: ["Email ready to send", "todo"],
  waiting_for_vendor: ["Waiting for a reply", "calm"],
  reviewing_reply: ["Reading the reply", "calm"],
  waiting_for_credit: ["Waiting for the credit", "calm"],
  closed: ["Closed", "good"],
};
export const REASON: Record<Reason, string> = {
  wrong_price: "Wrong price",
  wrong_quantity: "Wrong quantity",
  duplicate: "Billed twice",
  no_contract_basis: "Not in the contract",
  cannot_check: "Cannot be checked",
};

/** Dates without a time are shown as written, whatever the reader's time zone. */
export const day = (value: string) =>
  new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(value.length === 10 && { timeZone: "UTC" }),
  });
export function ago(value: string) {
  const minutes = Math.round((Date.now() - Date.parse(value)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return day(value);
}
export const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** A quoted table row, with commas where its columns were. */
export const clause = (quote: string) => quote.replaceAll(" | ", ", ");
