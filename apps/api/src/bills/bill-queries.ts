import { NotFoundException } from "@nestjs/common";
import type { Db } from "../db";
import { labelKey } from "./matcher";

/** A bill of this user, with everything needed to check or show it. The uploaded file is left out. */
export async function findBill(db: Db, userId: string, id: string) {
  const bill = await db.bill.findFirst({
    where: { id, userId },
    omit: { data: true },
    include: {
      vendor: { include: { labels: true } },
      contract: {
        select: { id: true, status: true, currency: true, rules: true },
      },
      dispute: { select: { id: true, status: true } },
    },
  });
  if (!bill) throw new NotFoundException("This bill does not exist");
  return bill;
}

type LabelTotal = { label: string; count: number; total: bigint };

/** Every label on the charges that has no confirmed meaning yet, the most expensive first. */
export async function findUnknownLabels(
  db: Db,
  billId: string,
  vendorId: string,
): Promise<LabelTotal[]> {
  const [labels, saved] = await Promise.all([
    db.billLine.groupBy({
      by: ["label"],
      where: { billId, total: { gte: 0 } },
      _count: true,
      _sum: { total: true },
    }),
    db.labelMapping.findMany({
      where: { vendorId },
      select: { label: true },
    }),
  ]);
  const known = new Set(saved.map((mapping) => mapping.label));

  // "STOR-PLT" and "stor-plt" are one label, so their counts are added up.
  const unknown = new Map<string, LabelTotal>();
  for (const { label, _count, _sum } of labels) {
    const key = labelKey(label);
    if (known.has(key)) continue;

    const entry = unknown.get(key) ?? { label, count: 0, total: 0n };
    entry.count += _count;
    entry.total += _sum.total ?? 0n;
    unknown.set(key, entry);
  }
  return [...unknown.values()].sort((a, b) => Number(b.total - a.total));
}
