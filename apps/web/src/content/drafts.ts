import { auditLines, formatMoney, type Money } from "@/pricing";
import { SAMPLE_INVOICE, SAMPLE_LINES, SAMPLE_RULES } from "./sample-bill";

const audit = auditLines(SAMPLE_LINES, SAMPLE_RULES);
export const TOTAL = formatMoney(audit.overcharged);

const find = (id: string) => audit.findings.find((f) => f.lineId === id)!;
const usd = (m: Money | null) => formatMoney(m ?? 0);
const [pack, storage, twice, fee] = ["1", "2", "7", "8"].map(find) as [
  ReturnType<typeof find>,
  ReturnType<typeof find>,
  ReturnType<typeof find>,
  ReturnType<typeof find>,
];
const n = SAMPLE_INVOICE.number;

const LIST = `- Pallet storage, 42 pallets: billed ${usd(storage.billedAmount)}, agreed ${usd(storage.expectedAmount)} (page 4)
- Pick and pack, 3 items, orders 10481 and 10482: billed ${usd(pack.billedAmount)} each, agreed ${usd(pack.expectedAmount)} (page 4)
- Pick and pack, order 10483: billed twice at ${usd(twice.billedAmount)}`;

export type Tone = "Original" | "Simpler" | "Shorter" | "Firmer" | "Friendlier";
export const DRAFTS: Record<Tone, string> = {
  Original: `Hello,

We checked invoice ${n} against our contract and found four lines billed above the agreed amounts. Together they come to ${TOTAL}.

${LIST}

The attached file lists each line with its contract clause. Please credit ${TOTAL} on the next invoice, or tell us if you see it differently.

Please also tell us which clause covers the ${usd(fee.billedAmount)} account review fee.

Thank you`,
  Simpler: `Hello,

Invoice ${n} charges us more than our contract allows. The difference is ${TOTAL}.

${LIST}

Can you credit ${TOTAL} on the next invoice? The proof is attached.

We also can't find the ${usd(fee.billedAmount)} account review fee in the contract. What is it for?

Thank you`,
  Shorter: `Hello,

Invoice ${n} is ${TOTAL} over our contract rates. The attached file shows each line and its clause.

Please credit ${TOTAL} on the next invoice, and tell us which clause covers the ${usd(fee.billedAmount)} account review fee.

Thank you`,
  Firmer: `Hello,

Invoice ${n} does not follow the rates in our signed contract. We dispute ${TOTAL} across four lines.

${LIST}

Each line is documented in the attached file. We expect a credit of ${TOTAL} on the next invoice, and a written explanation for the ${usd(fee.billedAmount)} account review fee, which the contract does not include.

Regards`,
  Friendlier: `Hi there,

Hope the week is going well. While going through invoice ${n} we noticed a few lines that don't quite match our contract. They add up to ${TOTAL}.

${LIST}

It may just be an old rate in the system. I've attached the details so they're easy to check. Could you credit ${TOTAL} on the next invoice?

One small question too: what is the ${usd(fee.billedAmount)} account review fee for?

Thanks for your help`,
};

const KNOWN = new Set(
  Object.values(DRAFTS).flatMap((d) => d.match(/\$[\d,]+\.\d{2}/g) ?? []),
);

/** True when the email names an amount that the findings do not contain. */
export function hasUnknownAmount(text: string): boolean {
  return (text.match(/\$\s?\d[\d,]*(?:\.\d+)?/g) ?? []).some((a) => {
    const [whole, cents = ""] = a.replace(/\s/g, "").split(".");
    return !KNOWN.has(`${whole}.${cents.padEnd(2, "0")}`);
  });
}
