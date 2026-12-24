import { Db } from "../../src/db";
import { DisputeAgent } from "../../src/disputes/agent";
import { parseMoney, type Terms } from "../../src/pricing";
import { patient, spaced } from "./patience";
import { REPLIES, type Reply } from "./replies";

const GAP = 9000;

type RuleData = {
  charge: string;
  name: string;
  terms: Terms;
  sourceQuote: string;
};
const RULES: RuleData[] = [
  {
    charge: "storage",
    name: "Pallet storage",
    terms: { type: "per_unit", unitPrice: 150000, unit: "pallet" },
    sourceQuote: "Pallet storage | per pallet per month | $15.00",
  },
  {
    charge: "pick",
    name: "Pick and pack",
    terms: {
      type: "first_plus_additional",
      firstPrice: 25000,
      additionalPrice: 4000,
    },
    sourceQuote:
      "Pick and pack is $2.50 for the first item in an order and $0.40 for each additional item in the same order.",
  },
  {
    charge: "fuel",
    name: "Fuel surcharge",
    terms: { type: "percentage", rate: 800, appliesTo: ["labels"] },
    sourceQuote:
      "A fuel surcharge of 8% is added to the shipping label charges.",
  },
];
/** The wrong lines of the bill, one for each rule above. */
const LINES = [
  { label: "STOR-PLT", quantity: 42, billed: 756, agreed: 630 },
  { label: "PCK-STD", quantity: 1, billed: 18.55, agreed: 2.5 },
  { label: "FUEL-SRC", quantity: 1, billed: 15.56, agreed: 12.45 },
];

type Setup = {
  userId: string;
  vendorId: string;
  contractId: string;
  ruleIds: string[];
};

/** Has the AI read every reply, or only the numbered ones, and counts what it got right. */
export async function scoreReplies(only?: number[]) {
  const replies = only
    ? REPLIES.filter((_, index) => only.includes(index + 1))
    : REPLIES;
  const db = new Db();
  const agent = new DisputeAgent(db);
  await agent.onModuleInit();
  const user = await db.user.create({
    data: { name: "Accuracy check", isGuest: true },
  });
  let right = 0;
  let leftToUser = 0;
  let unanswered = 0;

  try {
    const setup = await createContract(db, user.id);
    await spaced(replies, GAP, async (reply) => {
      const number = REPLIES.indexOf(reply) + 1;
      const dispute = await createDispute(db, setup, reply, number);
      let problem = "";
      const result = await patient(() =>
        agent.run(dispute.id, {
          type: "reply",
          eventId: `eval-${dispute.id}`,
          messageId: dispute.messages[0]!.id,
        }),
      ).catch((error: Error) => {
        problem = shortReason(error);
        return null;
      });
      await agent.forget(dispute.id);

      if (!result) {
        unanswered++;
        console.log(`reply ${number}: the service gave no answer, ${problem}`);
        return;
      }
      const wanted = `wanted ${reply.outcome} ${reply.amount}`;
      if (result.kind !== "reading") {
        console.log(`reply ${number}: ${wanted}, got ${result.kind}`);
        return;
      }
      if (result.summary.startsWith("This reply could not be read")) {
        leftToUser++;
      }
      const amount =
        reply.amount === null ? null : parseMoney(reply.amount.toFixed(2));
      if (result.outcome === reply.outcome && result.amount === amount) {
        right++;
        return;
      }
      const readAmount = result.amount === null ? null : result.amount / 10000;
      console.log(
        `reply ${number}: ${wanted}, got ${result.outcome} ${readAmount}: ${result.summary}`,
      );
    });
  } finally {
    await db.user.delete({ where: { id: user.id } });
    await agent.onApplicationShutdown();
    await db.$disconnect();
  }

  console.log(`
${replies.length} replies
Meaning and amount both right: ${right} of ${replies.length}
Left for the user to read: ${leftToUser}
No answer from the service: ${unanswered}`);
}

async function createContract(db: Db, userId: string): Promise<Setup> {
  const vendor = await db.vendor.create({
    data: { userId, name: "Northdock Fulfilment" },
  });
  const contract = await db.contract.create({
    data: { userId, vendorId: vendor.id, status: "active" },
  });
  const ruleIds: string[] = [];
  for (const [position, rule] of RULES.entries()) {
    const { id } = await db.rule.create({
      data: {
        ...rule,
        contractId: contract.id,
        position,
        page: 2,
        status: "ready",
      },
    });
    ruleIds.push(id);
  }
  return { userId, vendorId: vendor.id, contractId: contract.id, ruleIds };
}

/** A sent dispute about a wrong bill, to which the vendor has just replied. */
async function createDispute(
  db: Db,
  { userId, vendorId, contractId, ruleIds }: Setup,
  reply: Reply,
  number: number,
) {
  const bill = await db.bill.create({
    data: {
      userId,
      vendorId,
      contractId,
      number: String(20930 + number),
      date: "2026-03-31",
      status: "ready",
      fileName: "bill.csv",
      data: new Uint8Array(),
      billed: money(790.11),
      overcharged: money(145.16),
    },
  });
  for (const [index, line] of LINES.entries()) {
    const finding = {
      ruleId: ruleIds[index]!,
      reason: "wrong_price" as const,
      expected: money(line.agreed),
      difference: money(line.billed) - money(line.agreed),
      calculation: `Agreed $${line.agreed.toFixed(2)}`,
    };
    await db.billLine.create({
      data: {
        billId: bill.id,
        position: index + 1,
        label: line.label,
        quantity: line.quantity,
        total: money(line.billed),
        finding: { create: finding },
      },
    });
  }
  return db.dispute.create({
    data: {
      userId,
      billId: bill.id,
      status: "reviewing_reply",
      sentAt: new Date(),
      messages: { create: { kind: "reply", body: reply.text } },
    },
    include: { messages: true },
  });
}

/** The service puts its status, such as "[429 Too Many Requests]", inside a long message. */
function shortReason(error: Error): string {
  const status = /\[\d{3} [^\]]+\]/.exec(error.message)?.[0];
  return status ?? error.message.slice(0, 160);
}

function money(amount: number): bigint {
  return BigInt(parseMoney(amount.toFixed(2))!);
}
