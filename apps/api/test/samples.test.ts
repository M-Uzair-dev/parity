import { readFileSync } from "node:fs";
import { parseMoney, type Terms } from "../src/pricing";
import { expect, test } from "vitest";
import { checkBill } from "../src/bills/check";
import { parseBill, parseOrders } from "../src/bills/csv";
import { readPages } from "../src/contracts/pdf";
import { findQuotePage } from "../src/contracts/quote-checks";

const read = (name: string) =>
  readFileSync(new URL(`../../web/public/samples/${name}`, import.meta.url));
const $ = (text: string) => parseMoney(text)!;
const rule = (charge: string, terms: Terms) => ({
  id: charge,
  charge,
  name: charge,
  terms: terms as never,
  status: "ready" as const,
  problem: null,
  sourceQuote: "",
  page: 2,
  effectiveFrom: null,
  effectiveTo: null,
});
const RULES = [
  rule("storage", { type: "per_unit", unitPrice: $("15"), unit: "pallet" }),
  rule("receiving", { type: "per_unit", unitPrice: $("12"), unit: "pallet" }),
  rule("returns", { type: "per_unit", unitPrice: $("5.75"), unit: "return" }),
  rule("labour", { type: "per_unit", unitPrice: $("38"), unit: "hour" }),
  rule("account", { type: "flat", amount: $("150") }),
  rule("pick", {
    type: "first_plus_additional",
    firstPrice: $("2.50"),
    additionalPrice: $("0.40"),
  }),
  rule("labels", {
    type: "tiered",
    tierMode: "marginal",
    unit: "label",
    tiers: [
      { upTo: 100, unitPrice: $("1.10") },
      { upTo: null, unitPrice: $("0.95") },
    ],
  }),
  rule("fuel", { type: "percentage", rate: 800, appliesTo: ["labels"] }),
];
const LABELS = new Map<string, string | null>([
  ["pck-std", "pick"],
  ["stor-plt", "storage"],
  ["rcv-plt", "receiving"],
  ["rtn-proc", "returns"],
  ["lbr-hr", "labour"],
  ["lbl-ship", "labels"],
  ["fuel-src", "fuel"],
  ["acct-mgmt", "account"],
  ["acct-review", null],
]);
const check = (
  bill: string,
  orders: string,
  date: string,
  withOrders = true,
) => {
  const lines = parseBill(read(bill), {
    label: "Service Code",
    quantity: "Qty",
    total: "Amount",
    orderId: "Order ID",
    date: "Service Date",
  }).map((l, i) => ({ ...l, id: String(i), total: BigInt(l.total) }));
  return {
    lines,
    audit: checkBill({
      lines,
      rules: RULES,
      labels: LABELS,
      orders: withOrders
        ? parseOrders(read(orders), { orderId: "Order ID", items: "Items" })
        : null,
      date,
      currency: "USD",
    }),
  };
};

test("every planted mistake on the March bill is found, and nothing else", () => {
  const { audit } = check(
      "northdock-invoice-20931.csv",
      "orders-2026-03.csv",
      "2026-03-31",
    ),
    count = (reason: string) =>
      audit.findings.filter((f) => f.reason === reason).length;
  expect(audit.overcharged).toBe($("145.16"));
  expect({
    price: count("wrong_price"),
    quantity: count("wrong_quantity"),
    twice: count("duplicate"),
    unlisted: count("no_contract_basis"),
    unknown: count("cannot_check"),
    under: audit.undercharged,
  }).toEqual({
    price: 14,
    quantity: 6,
    twice: 2,
    unlisted: 1,
    unknown: 0,
    under: 0,
  });
});
test("without the order file, wrong quantities are missed but nothing false appears", () => {
  const { audit } = check(
    "northdock-invoice-20931.csv",
    "orders-2026-03.csv",
    "2026-03-31",
    false,
  );
  expect(audit.overcharged).toBe($("140.36"));
});
test("the April bill gives back what March overcharged", () => {
  const { lines } = check(
    "northdock-invoice-21044.csv",
    "orders-2026-04.csv",
    "2026-04-30",
  );
  expect(
    lines.filter((l) => l.total < 0n).map((l) => [l.label, l.total]),
  ).toEqual([["Credit note for invoice 20931", BigInt(-$("145.16"))]]);
});
test("a price in a table stays on the same line as its service", async () => {
  const pages = await readPages(read("northdock-contract.pdf"));
  expect(pages).toHaveLength(3);
  expect(pages[1]).toContain("Pallet storage | per pallet per month | $15.00");
  expect(
    findQuotePage("Pallet storage per pallet per month $15.00", pages, 1),
  ).toBe(2);
  expect(
    findQuotePage("Pallet storage per pallet per month $16.00", pages, 1),
  ).toBeNull();
});
