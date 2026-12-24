import { Controller, Get, Inject } from "@nestjs/common";
import { Db } from "./db";
import type { User } from "./generated/prisma/client";
import { CurrentUser } from "./http";

const RECENT_BILLS = 12;
const RECENT_EVENTS = 8;

type CheckedBill = { overcharged: bigint; contract: { currency: string } };
type Claim = {
  status: string;
  agreed: bigint | null;
  recovered: bigint;
  bill: CheckedBill;
};

@Controller("dashboard")
export class DashboardController {
  constructor(@Inject(Db) private db: Db) {}

  @Get()
  async get(@CurrentUser() { id: userId }: User) {
    const [checkedBills, disputes, contracts, bills, events] =
      await Promise.all([
        this.checkedBills(userId),
        this.disputes(userId),
        this.contracts(userId),
        this.recentBills(userId),
        this.recentEvents(userId),
      ]);

    return {
      totals: totalsByCurrency(checkedBills, disputes),
      contracts: contracts.map(({ rules, ...contract }) => ({
        ...contract,
        questions: rules.length,
      })),
      bills,
      disputes,
      events,
    };
  }

  private checkedBills(userId: string) {
    return this.db.bill.findMany({
      where: { userId, status: "ready" },
      select: { overcharged: true, contract: { select: { currency: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  private disputes(userId: string) {
    return this.db.dispute.findMany({
      where: { userId },
      select: {
        id: true,
        status: true,
        agreed: true,
        recovered: true,
        remindAt: true,
        bill: {
          select: {
            id: true,
            number: true,
            overcharged: true,
            vendor: { select: { name: true } },
            contract: { select: { currency: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /** Each contract with the rules that still wait for an answer. */
  private contracts(userId: string) {
    return this.db.contract.findMany({
      where: { userId },
      select: {
        id: true,
        status: true,
        vendor: { select: { name: true } },
        rules: { where: { status: "needs_answer" }, select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  private recentBills(userId: string) {
    return this.db.bill.findMany({
      where: { userId },
      select: {
        id: true,
        number: true,
        date: true,
        status: true,
        billed: true,
        overcharged: true,
        needsReview: true,
        vendor: { select: { name: true } },
        contract: { select: { currency: true } },
        dispute: { select: { id: true, status: true } },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: RECENT_BILLS,
    });
  }

  private recentEvents(userId: string) {
    return this.db.event.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: RECENT_EVENTS,
      select: { id: true, text: true, href: true, createdAt: true },
    });
  }
}

/** Pounds and dollars are never added together. */
function totalsByCurrency(bills: CheckedBill[], disputes: Claim[]) {
  const currencies = new Set(bills.map((bill) => bill.contract.currency));
  if (!currencies.size) currencies.add("USD");

  return [...currencies].map((currency) => {
    const totals = {
      currency,
      billsChecked: 0,
      overcharged: 0n,
      recovered: 0n,
      open: 0n,
    };
    for (const bill of bills) {
      if (bill.contract.currency !== currency) continue;
      totals.billsChecked++;
      totals.overcharged += bill.overcharged;
    }
    for (const dispute of disputes) {
      if (dispute.bill.contract.currency !== currency) continue;
      totals.recovered += dispute.recovered;
      if (dispute.status === "closed") continue;
      const claimed = dispute.agreed ?? dispute.bill.overcharged;
      totals.open += claimed - dispute.recovered;
    }
    return totals;
  });
}
