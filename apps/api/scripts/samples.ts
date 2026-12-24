/** Writes the sample files people can try. Everything in them is made up, and every error is planted on purpose. */
import { mkdirSync, writeFileSync } from "node:fs";
import { makePdf } from "./lib/pdf";

const out = new URL("../../web/public/samples/", import.meta.url);
mkdirSync(out, { recursive: true });
const save = (name: string, data: string | Uint8Array) => {
  writeFileSync(new URL(name, out), data);
  console.log(name);
};
const csv = (rows: Row[]) => rows.map((row) => row.join(",")).join("\n") + "\n";
const usd = (amount: number) => amount.toFixed(2);

/** The same "random" numbers on every run, so the files never change. */
let seed = 20931;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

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

type Row = (string | number)[];
type Month = {
  invoice: string;
  month: string;
  firstOrder: number;
  orders: number;
  /** Pallets stored, pallets received and hours worked. */
  pallets: number;
  received: number;
  hours: number;
  /** What the invoice charges, which is not always what was agreed. */
  storagePrice: number;
  returnPrice: number;
  fuelRate: number;
  hasMistakes: boolean;
  extra: { label: string; amount: number };
};
type Order = { id: string; date: string; items: number };

/** Writes one month's invoice and the list of orders it charges for. */
function writeMonth(m: Month) {
  const orders = Array.from({ length: m.orders }, (_, index): Order => {
    const day = 1 + Math.floor((index / m.orders) * 28);
    return {
      id: String(m.firstOrder + index),
      date: `${m.month}-${String(day).padStart(2, "0")}`,
      items: 1 + Math.floor(random() * random() * 7),
    };
  });
  const returned = orders.filter((_, index) => index % 17 === 3);
  save(
    `northdock-invoice-${m.invoice}.csv`,
    csv([
      ["Service Code", "Order ID", "Service Date", "Qty", "Amount"],
      ...orders.flatMap((order, index) =>
        m.hasMistakes ? wrongPickLines(order, index) : [pickLine(order)],
      ),
      ...returned.map(({ id, date }) => [
        "RTN-PROC",
        id,
        date,
        1,
        usd(m.returnPrice),
      ]),
      ...monthlyLines(m),
    ]),
  );
  save(
    `orders-${m.month}.csv`,
    csv([
      ["Order ID", "Shipped", "Items"],
      ...orders.map(({ id, date, items }) => [id, date, items]),
    ]),
  );
}

function pickLine(order: Order, items = order.items, additional = 0.4): Row {
  const price = 2.5 + (items - 1) * additional;
  return ["PCK-STD", order.id, order.date, items, usd(price)];
}

/** Now and then the price is old, the quantity is too high, or the order is billed twice. */
function wrongPickLines(order: Order, index: number): Row[] {
  let line = pickLine(order);
  if (index % 9 === 4 && order.items > 1) {
    line = pickLine(order, order.items, 0.65);
  } else if (index % 23 === 11) {
    line = pickLine(order, order.items + 2);
  }
  const isBilledTwice = index === 37 || index === 101;
  return isBilledTwice ? [line, pickLine(order)] : [line];
}

function monthlyLines(m: Month): Row[] {
  const lastDay = `${m.month}-28`;
  const labels = 100 * 1.1 + (m.orders - 100) * 0.95;
  return [
    ["STOR-PLT", "", lastDay, m.pallets, usd(m.pallets * m.storagePrice)],
    ["RCV-PLT", "", `${m.month}-09`, m.received, usd(m.received * 12)],
    ["LBR-HR", "", `${m.month}-17`, m.hours, usd(m.hours * 38)],
    ["LBL-SHIP", "", lastDay, m.orders, usd(labels)],
    ["FUEL-SRC", "", lastDay, 1, usd(labels * m.fuelRate)],
    ["ACCT-MGMT", "", lastDay, 1, usd(150)],
    [m.extra.label, "", lastDay, 1, usd(m.extra.amount)],
  ];
}

writeMonth({
  invoice: "20931",
  month: "2026-03",
  firstOrder: 10410,
  orders: 148,
  pallets: 42,
  received: 6,
  hours: 6.5,
  storagePrice: 18,
  returnPrice: 5.75,
  fuelRate: 0.1,
  hasMistakes: true,
  extra: { label: "ACCT-REVIEW", amount: 45 },
});
writeMonth({
  invoice: "21044",
  month: "2026-04",
  firstOrder: 10558,
  orders: 131,
  pallets: 40,
  received: 4,
  hours: 3,
  storagePrice: 16,
  returnPrice: 6.1,
  fuelRate: 0.08,
  hasMistakes: false,
  // what the March bill was overcharged, given back in April
  extra: { label: "Credit note for invoice 20931", amount: -145.16 },
});
