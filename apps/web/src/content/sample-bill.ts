import { parseMoney, type BillLine, type LineRule } from "@/pricing";

const usd = (text: string) => {
  const money = parseMoney(text);
  if (money === null) throw new Error(`Bad sample amount: ${text}`);
  return money;
};

/** Fictional. Every figure on the page comes from here. */
export const SAMPLE_INVOICE = {
  number: "20931",
  vendor: "Northdock Fulfilment",
  month: "March 2026",
};

export const SAMPLE_RULES: LineRule[] = [
  {
    id: "pick",
    charge: "pick_pack",
    type: "first_plus_additional",
    firstPrice: usd("2.50"),
    additionalPrice: usd("0.40"),
    page: 4,
    sourceQuote:
      "Pick and pack is $2.50 for the first item and $0.40 for each additional item.",
  },
  {
    id: "storage",
    charge: "storage",
    type: "per_unit",
    unitPrice: usd("15.00"),
    unit: "pallet",
    page: 4,
    sourceQuote: "Pallet storage is $15.00 per pallet per month.",
  },
  {
    id: "returns",
    charge: "returns",
    type: "flat",
    amount: usd("5.75"),
    page: 5,
    sourceQuote: "Each return is handled for a fixed price of $5.75.",
  },
  {
    id: "inbound",
    charge: "inbound",
    type: "per_unit",
    unitPrice: usd("12.00"),
    unit: "pallet",
    page: 5,
    sourceQuote: "Inbound pallets are received at $12.00 per pallet.",
  },
];

const line = (
  lineId: string,
  label: string,
  charge: string,
  quantity: number,
  total: string,
  orderId?: string,
): BillLine => ({
  lineId,
  label,
  charge,
  billedQuantity: quantity,
  actualQuantity: quantity,
  billedTotal: usd(total),
  ...(orderId && { orderId }),
});

export const SAMPLE_LINES: BillLine[] = [
  line("1", "Pick and pack, 3 items", "pick_pack", 3, "3.55", "10481"),
  line("2", "Pallet storage, 42", "storage", 42, "756.00"),
  line("3", "Return handling", "returns", 1, "5.75", "10455"),
  line("4", "Inbound receiving, 6", "inbound", 6, "72.00"),
  line("5", "Pick and pack, 3 items", "pick_pack", 3, "3.55", "10482"),
  line("6", "Pick and pack, 2 items", "pick_pack", 2, "2.90", "10483"),
  line("7", "Pick and pack, 2 items", "pick_pack", 2, "2.90", "10483"),
  line("8", "Account review fee", "account_review", 1, "45.00"),
];
