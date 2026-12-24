/** Writes the sample files people can try. Everything in them is made up, and every error is planted on purpose. */
import { mkdirSync, writeFileSync } from "node:fs";
import { makePdf } from "./lib/pdf";

const out = new URL("../../web/public/samples/", import.meta.url);
mkdirSync(out, { recursive: true });
const save = (name: string, data: string | Uint8Array) => {
  writeFileSync(new URL(name, out), data);
  console.log(name);
};
const csv = (rows: (string | number)[][]) =>
  rows.map((r) => r.join(",")).join("\n") + "\n";
let seed = 20931;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const usd = (n: number) => n.toFixed(2);

save(
  "northdock-contract.pdf",
  await makePdf("Fulfilment Services Agreement", [
    {
      text: 'This agreement is made on 5 January 2026 between Northdock Fulfilment LLC ("Northdock") and Fernway Goods Inc. ("the Client"). Both companies are fictional.',
    },
    { heading: "1. Services" },
    {
      text: "Northdock receives, stores, packs and ships the Client's goods from its warehouse. The prices for these services are set out in the Schedule of Charges in section 3.",
    },
    { heading: "2. Invoices and payment" },
    {
      text: "Northdock sends one invoice for each calendar month. The Client pays within 30 days. The Client may question any charge within 90 days of the invoice date, and Northdock will answer within 10 working days.",
    },
    {
      text: "Northdock's liability for lost goods is limited to $50.00 per order.",
    },
    { pageBreak: true },
    { heading: "3. Schedule of Charges" },
    {
      table: [
        ["Service", "Basis", "Price"],
        ["Pallet storage", "per pallet per month", "$15.00"],
        ["Inbound receiving", "per pallet received", "$12.00"],
        ["Return handling", "per return", "$5.75"],
        ["Special labour", "per hour", "$38.00"],
        ["Account management", "fixed fee per month", "$150.00"],
      ],
      widths: [190, 180, 97],
    },
    { heading: "4. Pick and pack" },
    {
      text: "Pick and pack is $2.50 for the first item in an order and $0.40 for each additional item in the same order. Standard packaging is included.",
    },
    { heading: "5. Shipping labels" },
    {
      text: "Shipping labels cost $1.10 per label up to 100 labels a month, then $0.95 per label.",
    },
    { text: "A fuel surcharge of 8% is added to the shipping label charges." },
    { pageBreak: true },
    { heading: "6. Kitting" },
    {
      text: "Kitting and gift wrapping are priced by agreement for each project before work begins.",
    },
    { heading: "7. Other charges" },
    {
      text: "No charge is payable unless it is listed in this agreement or accepted by the Client in writing.",
    },
    { heading: "8. Changes" },
    {
      text: "Northdock may change its prices once a year with 60 days' written notice. Prices that are not mentioned in a notice stay the same.",
    },
  ]),
);
save(
  "northdock-price-change.pdf",
  await makePdf("Notice of Price Change", [
    {
      text: "To: Fernway Goods Inc. From: Northdock Fulfilment LLC. Date: 28 January 2026. Both companies are fictional.",
    },
    {
      text: "Under section 8 of our Fulfilment Services Agreement, the following prices change from 1 April 2026.",
    },
    {
      table: [
        ["Service", "Basis", "New price from 1 April 2026"],
        ["Pallet storage", "per pallet per month", "$16.00"],
        ["Return handling", "per return", "$6.10"],
      ],
      widths: [170, 150, 147],
    },
    { text: "All other prices stay the same." },
  ]),
);

type Month = {
  invoice: string;
  month: string;
  first: number;
  orders: number;
  pallets: number;
  received: number;
  hours: number;
  storage: number;
  returns: number;
  fuel: number;
  mistakes: boolean;
  extra: (string | number)[][];
};
function month(m: Month) {
  const orders = Array.from({ length: m.orders }, (_, i) => ({
    id: String(m.first + i),
    date: `${m.month}-${String(1 + Math.floor((i / m.orders) * 28)).padStart(2, "0")}`,
    items: 1 + Math.floor(random() * random() * 7),
  }));
  const lines: (string | number)[][] = [];
  const pick = (o: (typeof orders)[number], items: number, additional = 0.4) =>
    lines.push([
      "PCK-STD",
      o.id,
      o.date,
      items,
      usd(2.5 + (items - 1) * additional),
    ]);
  orders.forEach((o, i) => {
    if (m.mistakes && i % 9 === 4 && o.items > 1) pick(o, o.items, 0.65);
    else if (m.mistakes && i % 23 === 11) pick(o, o.items + 2);
    else pick(o, o.items);
    if (m.mistakes && (i === 37 || i === 101)) pick(o, o.items);
  });
  const returned = orders.filter((_, i) => i % 17 === 3);
  returned.forEach((o) =>
    lines.push(["RTN-PROC", o.id, o.date, 1, usd(m.returns)]),
  );
  const last = `${m.month}-28`,
    labels = 100 * 1.1 + (m.orders - 100) * 0.95;
  lines.push(
    ["STOR-PLT", "", last, m.pallets, usd(m.pallets * m.storage)],
    ["RCV-PLT", "", `${m.month}-09`, m.received, usd(m.received * 12)],
    ["LBR-HR", "", `${m.month}-17`, m.hours, usd(m.hours * 38)],
    ["LBL-SHIP", "", last, m.orders, usd(labels)],
    ["FUEL-SRC", "", last, 1, usd(labels * m.fuel)],
    ["ACCT-MGMT", "", last, 1, usd(150)],
    ...m.extra.map((e) => [e[0]!, "", last, e[1]!, e[2]!]),
  );
  save(
    `northdock-invoice-${m.invoice}.csv`,
    csv([
      ["Service Code", "Order ID", "Service Date", "Qty", "Amount"],
      ...lines,
    ]),
  );
  save(
    `orders-${m.month}.csv`,
    csv([
      ["Order ID", "Shipped", "Items"],
      ...orders.map((o) => [o.id, o.date, o.items]),
    ]),
  );
  return lines;
}
month({
  invoice: "20931",
  month: "2026-03",
  first: 10410,
  orders: 148,
  pallets: 42,
  received: 6,
  hours: 6.5,
  storage: 18,
  returns: 5.75,
  fuel: 0.1,
  mistakes: true,
  extra: [["ACCT-REVIEW", 1, usd(45)]],
});
month({
  invoice: "21044",
  month: "2026-04",
  first: 10558,
  orders: 131,
  pallets: 40,
  received: 4,
  hours: 3,
  storage: 16,
  returns: 6.1,
  fuel: 0.08,
  mistakes: false, // what the March bill was overcharged, given back in April
  extra: [["Credit note for invoice 20931", 1, usd(-145.16)]],
});
