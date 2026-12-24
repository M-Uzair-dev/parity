import { readPages } from "../../src/contracts/pdf";
import { readRules } from "../../src/contracts/reader";
import type { ReadRule } from "../../src/contracts/verify-rule";
import type { Terms } from "../../src/pricing";
import type { Contract, Expected } from "./contracts";
import { patient, spaced } from "./patience";
import { makePdf } from "./pdf";

const GAP = 4200;

/** Has the AI read every contract, and counts what it got right. */
export async function scoreContracts(contracts: Contract[]) {
  const score = {
    prices: 0,
    pricesRight: 0,
    unclear: 0,
    asked: 0,
    leave: 0,
    left: 0,
    wrongPrices: 0,
    needless: 0,
    failed: 0,
  };
  const notes: string[] = [];

  const countExpected = (expected: Expected, isRight: boolean) => {
    if ("terms" in expected) {
      score.prices++;
      if (isRight) score.pricesRight++;
    } else if ("ask" in expected) {
      score.unclear++;
      if (isRight) score.asked++;
    } else {
      score.leave++;
      if (isRight) score.left++;
    }
  };
  const countExtra = (rule: ReadRule) => {
    if (rule.status === "ready") score.wrongPrices++;
    if (rule.status === "needs_answer") score.needless++;
  };

  await spaced(contracts, GAP, async ({ name, blocks, expected }) => {
    const pdf = await makePdf("Warehouse price agreement", blocks);
    const pages = await readPages(pdf);
    let rules: ReadRule[];
    try {
      rules = await patient(() => readRules(pages));
    } catch (error) {
      score.failed++;
      notes.push(`${name}: no answer, ${String(error).slice(0, 160)}`);
      return;
    }

    const unmatched = [...rules];
    for (const wanted of expected) {
      const found = unmatched.findIndex((rule) => fits(wanted, rule));
      const isRight = found >= 0;
      countExpected(wanted, isRight);
      if (isRight) unmatched.splice(found, 1);
      else notes.push(`${name}: missed ${wanted.what}`);
    }
    for (const rule of unmatched) {
      countExtra(rule);
      notes.push(`${name}: extra ${describe(rule)}`);
    }
  });

  console.log(notes.sort().join("\n") || "No differences");
  console.log(`
${contracts.length} contracts
Prices read correctly: ${score.pricesRight} of ${score.prices}
Unclear clauses turned into a question: ${score.asked} of ${score.unclear}
Clauses without a price left for a person: ${score.left} of ${score.leave}
Wrong prices presented as ready: ${score.wrongPrices}
Needless questions: ${score.needless}
Contracts with no answer: ${score.failed}`);
}

function describe(rule: ReadRule): string {
  const content = rule.terms
    ? JSON.stringify(rule.terms)
    : (rule.problem ?? rule.question?.text);
  const quote = rule.sourceQuote.slice(0, 110);
  return `${rule.status} ${rule.name}: ${content} "${quote}"`;
}

/** Whether the AI's rule is what a perfect reader would have found. */
export function fits(expected: Expected, rule: ReadRule): boolean {
  if ("terms" in expected) {
    if (rule.status !== "ready") return false;
    const read = comparable(rule.terms!, rule.effectiveFrom, rule.effectiveTo);
    return read === comparable(expected.terms, expected.from, expected.to);
  }
  if ("ask" in expected) {
    if (rule.status !== "needs_answer") return false;
    const offered = rule.question!.options.map((option) =>
      comparable(option.terms),
    );
    return expected.ask.every((terms) => offered.includes(comparable(terms)));
  }
  return (
    rule.status === "unsupported" &&
    expected.leave.test(`${rule.name} ${rule.sourceQuote}`)
  );
}

/** A price as text. Two prices that always charge the same give the same text. */
function comparable(
  terms: Terms,
  from?: string | null,
  to?: string | null,
): string {
  const parts = [withoutWording(terms), from ?? null, to ?? null];
  return JSON.stringify(parts, sortKeys);
}

/** Removes differences in wording that cannot change a price. */
function withoutWording(terms: Terms) {
  if ("unit" in terms) return { ...terms, unit: plainUnit(terms.unit) };
  if (terms.type === "percentage") {
    const [only, ...others] = terms.appliesTo;
    const isLabels = others.length === 0 && /label|ship/.test(only ?? "");
    return {
      ...terms,
      appliesTo: isLabels ? "labels" : terms.appliesTo.join(),
    };
  }
  if (terms.type === "minimum") {
    const [only, ...others] = terms.appliesTo;
    const isOneCharge = only !== undefined && others.length === 0;
    return { ...terms, appliesTo: isOneCharge ? only : "all" };
  }
  return terms;
}

/** "Pallets per month" and "pallet" are the same unit. */
function plainUnit(unit: string): string {
  return unit
    .toLowerCase()
    .replace(/ (per|a) month$/, "")
    .replace(/s$/, "");
}

function sortKeys(_key: string, value: unknown): unknown {
  const isObject =
    value !== null && typeof value === "object" && !Array.isArray(value);
  if (!isObject) return value;
  return Object.fromEntries(Object.entries(value).sort());
}
