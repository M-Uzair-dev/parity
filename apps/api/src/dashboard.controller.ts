import { Controller, Get, Inject } from '@nestjs/common';
import { Db } from './db';
import type { User } from './generated/prisma/client';
import { CurrentUser } from './http';

@Controller('dashboard')
export class DashboardController {
  constructor(@Inject(Db) private db: Db) {}

  @Get()
  async get(@CurrentUser() { id: userId }: User) {
    const [sums, disputes, contracts, bills, events] = await Promise.all([
      this.db.bill.aggregate({ where: { userId, status: 'ready' }, _sum: { overcharged: true, billed: true }, _count: true }),
      this.db.dispute.findMany({ where: { userId }, select: { id: true, status: true, agreed: true, recovered: true, remindAt: true, bill: { select: { id: true, number: true, overcharged: true, vendor: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' } }),
      this.db.contract.findMany({ where: { userId }, select: { id: true, status: true, vendor: { select: { name: true } }, rules: { where: { status: 'needs_answer' }, select: { id: true } } }, orderBy: { createdAt: 'desc' } }),
      this.db.bill.findMany({ where: { userId }, select: { id: true, number: true, date: true, status: true, billed: true, overcharged: true, needsReview: true, vendor: { select: { name: true } }, dispute: { select: { id: true, status: true } } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 12 }),
      this.db.event.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, text: true, href: true, createdAt: true } }),
    ]);
    return {
      overcharged: sums._sum.overcharged ?? 0, billed: sums._sum.billed ?? 0, billsChecked: sums._count,
      recovered: disputes.reduce((sum, d) => sum + d.recovered, 0n),
      open: disputes.filter(d => d.status !== 'closed').reduce((sum, d) => sum + (d.agreed ?? d.bill.overcharged) - d.recovered, 0n),
      contracts: contracts.map(({ rules, ...c }) => ({ ...c, questions: rules.length })), bills, disputes, events,
    };
  }
}
