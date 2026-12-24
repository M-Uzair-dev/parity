import { parseMoney, type Terms } from "../../src/pricing";
import type { Block } from "./pdf";

/** What a perfect reader would find: a price, a question about an unclear clause, or a clause left for a person. */
export type Expected = { what: string; from?: string; to?: string } & (
  { terms: Terms } | { ask: Terms[] } | { leave: RegExp }
);
export type Contract = {
  name: string;
  /** Written with other wordings, and only looked at once the instructions are final. */
  unseen: boolean;
  blocks: Block[];
  expected: Expected[];
};
/** One part of a contract, with what a reader should find in it. */
type Section = { blocks: Block[]; expected: Expected[] };

const HOW_MANY = 20;
const FIRST_UNSEEN = 12;

/** Twenty made-up price lists. The last eight are the unseen ones. */
export const CONTRACTS: Contract[] = Array.from(
  { length: HOW_MANY },
  (_, index) => makeContract(index),
);

/** Every contract gets its own prices and its own mix of sections. */
function makeContract(index: number): Contract {
  const unseen = index >= FIRST_UNSEEN;
  const sections = [
    introduction(),
    handling(index, unseen),
    fulfilment(index, unseen),
    labels(index, unseen),
  ];
  if (index % 2 === 0) sections.push(fuelSurcharge(index, unseen));
  if (index % 4 !== 3) sections.push(accountFee(index, unseen));
  if (index % 5 === 2) sections.push(monthlyMinimum(index, unseen));

  // The parts that mislead a careless reader.
  if (index % 4 === 1) sections.push(priceThatChanges(index));
  if (index % 3 === 0) sections.push(projectWork(unseen));
  if (index % 4 === 2) sections.push(tallPallets());
  sections.push(generalTerms(index));

  return {
    name: `contract ${index + 1}`,
    unseen,
    blocks: sections.flatMap((section) => section.blocks),
    expected: sections.flatMap((section) => section.expected),
  };
}

function introduction(): Section {
  const text =
    "This agreement sets the prices for warehouse services. Both companies are fictional.";
  return { blocks: [{ text }], expected: [] };
}

/** Storage, receiving and returns: a table in two of three contracts, sentences in the others. */
function handling(index: number, unseen: boolean): Section {
  const storage = 14 + index * 0.75;
  const receiving = 9.5 + index * 0.5;
  const returns = 3.25 + index * 0.15;
  const isTable = index % 3 !== 1;
  const prices: HandlingPrices = {
    storage: dollars(storage),
    receiving: dollars(receiving),
    returns: dollars(returns),
  };
  return {
    blocks: isTable
      ? [{ heading: "Schedule of charges" }, handlingTable(prices, unseen)]
      : [
          { heading: "Storage and handling" },
          { text: handlingText(prices, unseen) },
        ],
    expected: [
      { what: "storage", terms: perUnit(storage, "pallet") },
      { what: "receiving", terms: perUnit(receiving, "pallet") },
      { what: "returns", terms: perUnit(returns, "return") },
    ],
  };
}

type HandlingPrices = { storage: string; receiving: string; returns: string };

function handlingTable(prices: HandlingPrices, unseen: boolean): Block {
  const widths = [190, 180, 97];
  if (unseen) {
    return {
      table: [
        ["Item", "Charged", "Rate (USD)"],
        ["Storage, standard pallet", "monthly, each", prices.storage],
        ["Goods-in", "each pallet", prices.receiving],
        ["Customer returns", "each", prices.returns],
      ],
      widths,
    };
  }
  return {
    table: [
      ["Service", "Basis", "Price"],
      ["Pallet storage", "per pallet per month", prices.storage],
      ["Inbound receiving", "per pallet", prices.receiving],
      ["Returns processing", "per return", prices.returns],
    ],
    widths,
  };
}

function handlingText(prices: HandlingPrices, unseen: boolean): string {
  const { storage, receiving, returns } = prices;
  if (unseen) {
    return `For every pallet held in the warehouse the Client is invoiced ${storage} each month. Unloading and booking in costs ${receiving} a pallet. When a customer sends goods back, we inspect and restock them for ${returns} a return.`;
  }
  return `Storage is charged at ${storage} per pallet per month. Receiving is charged at ${receiving} per pallet. Each return is processed for ${returns}.`;
}

function fulfilment(index: number, unseen: boolean): Section {
  const first = 2.1 + index * 0.1;
  const additional = 0.3 + (index % 5) * 0.05;
  const a = dollars(first);
  const b = dollars(additional);
  const wordings = unseen
    ? [
        `Orders are picked and packed at ${a} including one item. Every item after that adds ${b}.`,
        `Pick fee: ${a} covers the first unit of an order, with ${b} for each unit thereafter.`,
      ]
    : [
        `Pick and pack is ${a} for the first item in an order and ${b} for each additional item.`,
        `Each order costs ${a} for its first item, plus ${b} per further item in the same order.`,
      ];
  return {
    blocks: [
      { heading: "Order fulfilment" },
      { text: wordings[index % wordings.length]! },
    ],
    expected: [
      {
        what: "pick and pack",
        terms: {
          type: "first_plus_additional",
          firstPrice: money(first),
          additionalPrice: money(additional),
        },
      },
    ],
  };
}

/** Volume prices: two clear readings and one that is not. */
function labels(index: number, unseen: boolean): Section {
  const limit = 100 * (1 + (index % 4));
  const price = 1.4 + index * 0.05;
  const lowerPrice = price - 0.25;
  const modes = ["marginal", "all_units", "unclear"] as const;
  const mode = modes[index % modes.length]!;

  const marginal = labelTiers("marginal", limit, price, lowerPrice);
  const allUnits = labelTiers("all_units", limit, price, lowerPrice);
  const expected: Record<typeof mode, Expected> = {
    marginal: { what: "labels", terms: marginal },
    all_units: { what: "labels", terms: allUnits },
    unclear: { what: "labels", ask: [marginal, allUnits] },
  };
  const wordings = labelWordings(limit, dollars(price), dollars(lowerPrice));
  return {
    blocks: [
      { pageBreak: true },
      { heading: "Shipping labels" },
      { text: wordings[mode][unseen ? "unseen" : "seen"] },
    ],
    expected: [expected[mode]],
  };
}

function labelWordings(limit: number, a: string, b: string) {
  return {
    marginal: {
      seen: `Shipping labels cost ${a} per label for the first ${limit} labels in a month and ${b} per label for only the labels above ${limit}.`,
      unseen: `The first ${limit} shipping labels in a month cost ${a} each. Labels beyond that number cost ${b} each, while the first ${limit} keep their price.`,
    },
    all_units: {
      seen: `Shipping labels cost ${a} per label in months with up to ${limit} labels. If the month has more than ${limit} labels, all labels of that month cost ${b} per label.`,
      unseen: `Shipping labels cost ${a} each. In any month with more than ${limit} labels, every label that month is charged at ${b} instead, counting from the first.`,
    },
    unclear: {
      seen: `Shipping labels cost ${a} per label up to ${limit} labels a month, then ${b} per label.`,
      unseen: `Shipping labels: ${a} each to ${limit} a month, ${b} each over ${limit}.`,
    },
  };
}

function fuelSurcharge(index: number, unseen: boolean): Section {
  const percent = 5 + (index % 7) * 1.5;
  const text = unseen
    ? `Carriers' fuel costs are passed on as ${percent}% on top of what the Client pays for shipping labels.`
    : `A fuel surcharge of ${percent}% is added to the shipping label charges.`;
  const terms: Terms = {
    type: "percentage",
    rate: Math.round(percent * 100),
    appliesTo: ["labels"],
  };
  return { blocks: [{ text }], expected: [{ what: "fuel surcharge", terms }] };
}

function accountFee(index: number, unseen: boolean): Section {
  const fee = 100 + index * 15;
  const text = unseen
    ? `The Client has a named contact, for which ${dollars(fee)} is billed once a month whatever the volume.`
    : `An account management fee of ${dollars(fee)} is charged each month.`;
  return {
    blocks: [{ heading: "Fixed fees" }, { text }],
    expected: [
      { what: "account fee", terms: { type: "flat", amount: money(fee) } },
    ],
  };
}

function monthlyMinimum(index: number, unseen: boolean): Section {
  const minimum = 500 + index * 50;
  const amount = dollars(minimum);
  const text = unseen
    ? `If all charges in a month come to less than ${amount}, the invoice is raised to ${amount}.`
    : `The Client's total charges are subject to a monthly minimum of ${amount}.`;
  const terms: Terms = {
    type: "minimum",
    amount: money(minimum),
    appliesTo: [],
  };
  return { blocks: [{ text }], expected: [{ what: "monthly minimum", terms }] };
}

function priceThatChanges(index: number): Section {
  const before = 0.2 + index * 0.01;
  const after = 0.3 + index * 0.01;
  const text = `Carton labelling costs ${dollars(before)} per carton until 30 June 2026 and ${dollars(after)} per carton from 1 July 2026.`;
  return {
    blocks: [{ text }],
    expected: [
      {
        what: "carton labelling, old price",
        to: "2026-06-30",
        terms: perUnit(before, "carton"),
      },
      {
        what: "carton labelling, new price",
        from: "2026-07-01",
        terms: perUnit(after, "carton"),
      },
    ],
  };
}

function projectWork(unseen: boolean): Section {
  const text = unseen
    ? "Gift sets and other assembly work are quoted case by case."
    : "Kitting is priced by agreement for each project before work begins.";
  return {
    blocks: [{ heading: "Projects" }, { text }],
    expected: [{ what: "project work", leave: /kit|assembl|gift|project/i }],
  };
}

function tallPallets(): Section {
  const small =
    "* Pallets taller than 1.8 m are charged at a rate to be agreed for each delivery.";
  return {
    blocks: [{ small }],
    expected: [{ what: "tall pallets", leave: /tall|1\.8|height|oversi/i }],
  };
}

function generalTerms(index: number): Section {
  const text = `Invoices are due within 30 days. Late payments carry interest of 1.5% a month. Liability for lost goods is limited to $${40 + index}.00 per order.`;
  return { blocks: [{ heading: "General terms" }, { text }], expected: [] };
}

function dollars(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function money(amount: number): number {
  return parseMoney(amount.toFixed(2))!;
}

function perUnit(price: number, unit: string): Terms {
  return { type: "per_unit", unitPrice: money(price), unit };
}

function labelTiers(
  tierMode: "marginal" | "all_units",
  upTo: number,
  price: number,
  lowerPrice: number,
): Terms {
  return {
    type: "tiered",
    tierMode,
    unit: "label",
    tiers: [
      { upTo, unitPrice: money(price) },
      { upTo: null, unitPrice: money(lowerPrice) },
    ],
  };
}
