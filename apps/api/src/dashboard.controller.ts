import { Controller, Get, Inject } from "@nestjs/common";
import { Db } from "./db";
import type { User } from "./generated/prisma/client";
import { CurrentUser } from "./http";

@Controller("dashboard")
export class DashboardController {
  constructor(@Inject(Db) private db: Db) {}

  @Get()
  async get(@CurrentUser() { id: userId }: User) {
    const [checked, disputes, contracts, bills, events] = await Promise.all([
      this.db.bill.findMany({
        where: { userId, status: "ready" },
        select: { overcharged: true, contract: { select: { currency: true } } },
        orderBy: { createdAt: "desc" },
      }),
      this.db.dispute.findMany({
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
      }),
      this.db.contract.findMany({
        where: { userId },
        select: {
          id: true,
          status: true,
          vendor: { select: { name: true } },
          rules: { where: { status: "needs_answer" }, select: { id: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.db.bill.findMany({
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
        take: 12,
      }),
      this.db.event.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { id: true, text: true, href: true, createdAt: true },
      }),
    ]);
    // pounds and dollars are never added together
    const currencies = [...new Set(checked.map((b) => b.contract.currency))];
    return {
      totals: (currencies.length ? currencies : ["USD"]).map((currency) => {
        const own = checked.filter((b) => b.contract.currency === currency),
          claims = disputes.filter(
            (d) => d.bill.contract.currency === currency,
          );
        return {
          currency,
          billsChecked: own.length,
          overcharged: own.reduce((sum, b) => sum + b.overcharged, 0n),
          recovered: claims.reduce((sum, d) => sum + d.recovered, 0n),
          open: claims
            .filter((d) => d.status !== "closed")
            .reduce(
              (sum, d) => sum + (d.agreed ?? d.bill.overcharged) - d.recovered,
              0n,
            ),
        };
      }),
      contracts: contracts.map(({ rules, ...c }) => ({
        ...c,
        questions: rules.length,
      })),
      bills,
      disputes,
      events,
    };
  }
}
