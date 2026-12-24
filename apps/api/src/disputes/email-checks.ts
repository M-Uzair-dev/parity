import {
  currencyIn,
  formatRate,
  parseMoney,
  roundToCents,
  type Money,
} from "../pricing";
import { chargeTotals, type Facts } from "./facts";

const AMOUNT = /[$£€]\s?(\d[\d,]*(?:\.\d+)?)/g;

const withoutLastComma = (text: string) => text.replace(/,$/, "");

/** Every amount with a currency sign in a text. */
export function amountsIn(text: string): Money[] {
  const amounts: Money[] = [];
  for (const [, digits] of text.matchAll(AMOUNT)) {
    const amount = parseMoney(withoutLastComma(digits!));
    if (amount !== null) amounts.push(amount);
  }
  return amounts;
}

/** Amounts in an email that do not come from the findings, the contract, the vendor or the user. */
export function unknownAmounts(
  text: string,
  facts: Facts,
  alsoAllowed: Money[] = [],
): string[] {
  const known = knownAmounts(facts);
  for (const amount of alsoAllowed) known.add(amount);
  const knownInCents = new Set([...known].map(roundToCents));

  const invented = amountsIn(text)
    .filter((amount) => !known.has(amount) && !knownInCents.has(amount))
    .map((amount) => formatRate(amount, facts.currency));
  return [...new Set([...amountsInOtherCurrency(text, facts), ...invented])];
}

function knownAmounts({ dispute, groups, total, amounts }: Facts): Set<Money> {
  const agreed = Number(dispute.agreed ?? 0);
  const recovered = Number(dispute.recovered);
  const owed = Number(dispute.agreed ?? total);

  const known = new Set<Money>([
    total,
    Number(dispute.bill.billed),
    agreed,
    total - agreed,
    recovered,
    owed - recovered,
    ...amounts,
    ...chargeTotals(groups).map((charge) => charge.total),
  ]);

  for (const {
    excluded,
    billed,
    agreed,
    difference,
    rule,
    examples,
  } of groups) {
    if (excluded) continue;
    for (const amount of [billed, agreed, difference]) {
      if (amount !== null) known.add(amount);
    }
    if (!rule) continue;
    const texts = [rule.quote, rule.terms, ...examples].join(" ");
    for (const amount of amountsIn(texts)) known.add(amount);
  }

  for (const message of dispute.messages) {
    for (const amount of amountsIn(message.body)) known.add(amount);
  }
  return known;
}

/** The right number in the wrong currency is wrong too, unless the vendor wrote it that way. */
function amountsInOtherCurrency(text: string, facts: Facts): string[] {
  const { messages } = facts.dispute;
  return [...text.matchAll(AMOUNT)]
    .map(([amount]) => withoutLastComma(amount))
    .filter((amount) => currencyIn(amount) !== (facts.currency ?? "USD"))
    .filter((amount) => !messages.some((m) => m.body.includes(amount)));
}

/** Line and page numbers an email mentions that do not belong to these findings. */
export function wrongReferences(text: string, facts: Facts): string[] {
  const pages = new Set(facts.groups.map((group) => group.rule?.page || null));
  const wrongLines = numbersAfter("line", text)
    .filter((line) => !facts.lineNumbers.has(line))
    .map((line) => `line ${line}`);
  const wrongPages = numbersAfter("page", text)
    .filter((page) => !pages.has(page))
    .map((page) => `page ${page}`);
  return [...wrongLines, ...wrongPages];
}

/** "lines 4, 7 and 12" gives 4, 7 and 12. */
function numbersAfter(word: string, text: string): number[] {
  const list = new RegExp(
    `\\b${word}s?\\s+((?:#?\\d+(?:\\s*(?:,|and|&|to|-)\\s*)?)+)`,
    "gi",
  );
  return [...text.matchAll(list)]
    .flatMap(([, numbers]) => numbers!.match(/\d+/g) ?? [])
    .map(Number);
}
