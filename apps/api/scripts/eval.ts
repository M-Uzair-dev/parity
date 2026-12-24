/**
 * Scores the AI on made-up contracts and vendor replies whose right answers are known.
 * pnpm --filter api eval contracts | unseen | replies [numbers, such as 6,9]. Calls are spaced out to stay inside the free tier.
 */
import "reflect-metadata";
import { parseMoney, type Terms } from "../src/pricing";
import { readPages } from "../src/contracts/pdf";
import { readRules } from "../src/contracts/reader";
import type { ReadRule } from "../src/contracts/verify-rule";
import { Db } from "../src/db";
import { DisputeAgent } from "../src/disputes/agent";
import {
  CONTRACTS,
  REPLIES,
  type Contract,
  type Expected,
} from "./lib/contracts";
import { makePdf } from "./lib/pdf";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const spaced = <T, R>(items: T[], ms: number, run: (item: T) => Promise<R>) =>
  Promise.all(
    items.map(async (item, i) => {
      await pause(i * ms);
      return run(item);
    }),
  );

/** Four tries, as in the app: the free service is sometimes too busy to answer. */
async function patient<T>(run: () => Promise<T>, tries = 4): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (tries <= 1) throw e;
    await pause(4000 * 2 ** (4 - tries));
    return patient(run, tries - 1);
  }
}

/** A rule as text, with differences in wording that cannot change a price removed. */
const same = (t: Terms, from?: string | null, to?: string | null) => {
  const unit = (u: string) =>
    u
      .toLowerCase()
      .replace(/ (per|a) month$/, "")
      .replace(/s$/, "");
  const base =
    t.type === "percentage"
      ? t.appliesTo.length === 1 && /label|ship/.test(t.appliesTo[0]!)
        ? "labels"
        : t.appliesTo.join()
      : t.type === "minimum"
        ? t.appliesTo.length === 1
          ? t.appliesTo[0]
          : "all"
        : "";
  return JSON.stringify(
    [
      "unit" in t
        ? { ...t, unit: unit(t.unit) }
        : "appliesTo" in t
          ? { ...t, appliesTo: base }
          : t,
      from ?? null,
      to ?? null,
    ],
    (_, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort())
        : v,
  );
};
const fits = (e: Expected, r: ReadRule) =>
  "terms" in e
    ? r.status === "ready" &&
      same(r.terms!, r.effectiveFrom, r.effectiveTo) ===
        same(e.terms, e.from, e.to)
    : "ask" in e
      ? r.status === "needs_answer" &&
        e.ask.every((t) =>
          r.question!.options.some((o) => same(o.terms) === same(t)),
        )
      : r.status === "unsupported" &&
        e.leave.test(`${r.name} ${r.sourceQuote}`);

async function contracts(list: Contract[]) {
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
    },
    notes: string[] = [];
  await spaced(list, 4200, async (c) => {
    let rules: ReadRule[];
    const pages = await readPages(
      await makePdf("Warehouse price agreement", c.blocks),
    );
    try {
      rules = await patient(() => readRules(pages));
    } catch (e) {
      score.failed++;
      notes.push(`${c.name}: no answer, ${String(e).slice(0, 160)}`);
      return;
    }
    const free = [...rules];
    for (const e of c.expected) {
      const at = free.findIndex((r) => fits(e, r)),
        right = at >= 0;
      if (right) free.splice(at, 1);
      if ("terms" in e) {
        score.prices++;
        score.pricesRight += +right;
      } else if ("ask" in e) {
        score.unclear++;
        score.asked += +right;
      } else {
        score.leave++;
        score.left += +right;
      }
      if (!right) notes.push(`${c.name}: missed ${e.what}`);
    }
    for (const r of free) {
      if (r.status === "ready") score.wrongPrices++;
      else if (r.status === "needs_answer") score.needless++;
      notes.push(
        `${c.name}: extra ${r.status} ${r.name}: ${r.terms ? JSON.stringify(r.terms) : (r.problem ?? r.question?.text)} "${r.sourceQuote.slice(0, 110)}"`,
      );
    }
  });
  console.log(notes.sort().join("\n") || "No differences");
  console.log(
    `\n${list.length} contracts\nPrices read correctly: ${score.pricesRight} of ${score.prices}\nUnclear clauses turned into a question: ${score.asked} of ${score.unclear}\nClauses without a price left for a person: ${score.left} of ${score.leave}\nWrong prices presented as ready: ${score.wrongPrices}\nNeedless questions: ${score.needless}\nContracts with no answer: ${score.failed}`,
  );
}

async function replies(only?: number[]) {
  const list = only ? REPLIES.filter((_, i) => only.includes(i + 1)) : REPLIES;
  const db = new Db(),
    agent = new DisputeAgent(db),
    money = (n: number) => BigInt(parseMoney(n.toFixed(2))!);
  await agent.onModuleInit();
  const user = await db.user.create({
    data: { name: "Accuracy check", isGuest: true },
  });
  let right = 0,
    plain = 0,
    unanswered = 0;
  try {
    const vendor = await db.vendor.create({
      data: { userId: user.id, name: "Northdock Fulfilment" },
    });
    const contract = await db.contract.create({
      data: { userId: user.id, vendorId: vendor.id, status: "active" },
    });
    const rule = (
      position: number,
      charge: string,
      name: string,
      terms: Terms,
      sourceQuote: string,
    ) =>
      db.rule.create({
        data: {
          contractId: contract.id,
          position,
          charge,
          name,
          terms,
          sourceQuote,
          page: 2,
          status: "ready",
        },
      });
    const rules = [
      await rule(
        0,
        "storage",
        "Pallet storage",
        { type: "per_unit", unitPrice: 150000, unit: "pallet" },
        "Pallet storage | per pallet per month | $15.00",
      ),
      await rule(
        1,
        "pick",
        "Pick and pack",
        {
          type: "first_plus_additional",
          firstPrice: 25000,
          additionalPrice: 4000,
        },
        "Pick and pack is $2.50 for the first item in an order and $0.40 for each additional item in the same order.",
      ),
      await rule(
        2,
        "fuel",
        "Fuel surcharge",
        { type: "percentage", rate: 800, appliesTo: ["labels"] },
        "A fuel surcharge of 8% is added to the shipping label charges.",
      ),
    ];
    const lines = [
      ["STOR-PLT", 42, 756, 630],
      ["PCK-STD", 1, 18.55, 2.5],
      ["FUEL-SRC", 1, 15.56, 12.45],
    ] as const;
    await spaced(list, 9000, async (reply) => {
      const n = REPLIES.indexOf(reply) + 1;
      const bill = await db.bill.create({
        data: {
          userId: user.id,
          vendorId: vendor.id,
          contractId: contract.id,
          number: String(20930 + n),
          date: "2026-03-31",
          status: "ready",
          fileName: "bill.csv",
          data: new Uint8Array(),
          billed: money(790.11),
          overcharged: money(145.16),
        },
      });
      for (const [i, [label, quantity, total, agreed]] of lines.entries())
        await db.billLine.create({
          data: {
            billId: bill.id,
            position: i + 1,
            label,
            quantity,
            total: money(total),
            finding: {
              create: {
                ruleId: rules[i]!.id,
                reason: "wrong_price",
                expected: money(agreed),
                difference: money(total) - money(agreed),
                calculation: `Agreed $${agreed.toFixed(2)}`,
              },
            },
          },
        });
      let why = "";
      const dispute = await db.dispute.create({
        data: {
          userId: user.id,
          billId: bill.id,
          status: "reviewing_reply",
          sentAt: new Date(),
          messages: { create: { kind: "reply", body: reply.text } },
        },
        include: { messages: true },
      });
      const got = await patient(() =>
        agent.run(dispute.id, {
          type: "reply",
          eventId: `eval-${dispute.id}`,
          messageId: dispute.messages[0]!.id,
        }),
      ).catch((e: Error) => {
        why = (/\[\d{3} [^\]]+\]/.exec(e.message) ?? [
          e.message.slice(0, 160),
        ])[0];
        return null;
      });
      await agent.forget(dispute.id);
      if (!got) {
        unanswered++;
        console.log(`reply ${n}: the service gave no answer, ${why}`);
        return;
      }
      const ok =
        got.kind === "reading" &&
        got.outcome === reply.outcome &&
        got.amount ===
          (reply.amount === null ? null : parseMoney(reply.amount.toFixed(2)));
      right += +ok;
      if (
        got.kind === "reading" &&
        got.summary.startsWith("This reply could not be read")
      )
        plain++;
      if (!ok)
        console.log(
          `reply ${n}: wanted ${reply.outcome} ${reply.amount}, got ${got.kind === "reading" ? `${got.outcome} ${got.amount === null ? null : got.amount / 10000}: ${got.summary}` : got.kind}`,
        );
    });
  } finally {
    await db.user.delete({ where: { id: user.id } });
    await agent.onApplicationShutdown();
    await db.$disconnect();
  }
  console.log(
    `\n${list.length} replies\nMeaning and amount both right: ${right} of ${list.length}\nLeft for the user to read: ${plain}\nNo answer from the service: ${unanswered}`,
  );
}

const what = process.argv[2];
if (what === "contracts") await contracts(CONTRACTS.filter((c) => !c.unseen));
else if (what === "unseen") await contracts(CONTRACTS.filter((c) => c.unseen));
else if (what === "replies")
  await replies(process.argv[3]?.split(",").map(Number));
else console.log("Choose one: contracts, unseen or replies");
