"use client";

import Link from "next/link";
import { formatMoney } from "@/pricing";
import { useLoad, type BillRow, type Dashboard } from "@/lib/api";
import { BILL, day, DISPUTE } from "@/lib/words";
import { Empty, Heading, Loading, Tag } from "@/ui/kit";

export function BillTable({
  bills,
}: {
  bills: (BillRow | Dashboard["bills"][number])[];
}) {
  return (
    <table className="w-full text-left">
      <thead className="text-sm text-soft">
        <tr>
          <th scope="col" className="px-3 py-2 font-normal">
            Bill
          </th>
          <th
            scope="col"
            className="px-3 py-2 text-right font-normal max-sm:hidden"
          >
            Billed
          </th>
          <th scope="col" className="px-3 py-2 text-right font-normal">
            Overcharged
          </th>
          <th
            scope="col"
            className="px-3 py-2 text-right font-normal max-sm:hidden"
          >
            Status
          </th>
        </tr>
      </thead>
      <tbody className="enter [--after:80ms]">
        {bills.map((b) => {
          const [label, tone] = b.dispute
              ? DISPUTE[b.dispute.status]
              : BILL[b.status],
            done = b.status === "ready";
          return (
            <tr
              key={b.id}
              className="relative border-t border-line transition-colors hover:bg-mist"
            >
              <td className="px-3 py-4">
                <Link
                  href={`/app/bills/${b.id}`}
                  className="font-medium after:absolute after:inset-0"
                >
                  {b.number}
                </Link>
                <span className="block text-[15px] text-soft">
                  {b.vendor.name}, {day(b.date)}
                </span>
              </td>
              <td className="amount px-3 py-4 text-right text-sm max-sm:hidden">
                {formatMoney(b.billed, b.contract.currency)}
              </td>
              <td
                className={`amount px-3 py-4 text-right text-sm ${done && b.overcharged ? "font-medium text-over" : "text-soft"}`}
              >
                {done
                  ? b.overcharged
                    ? formatMoney(b.overcharged, b.contract.currency)
                    : "None"
                  : ""}
              </td>
              <td className="px-3 py-4 text-right max-sm:hidden">
                <Tag tone={tone}>{label}</Tag>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Bills() {
  const { data, error } = useLoad<BillRow[]>("/bills", (b) =>
    b.some((x) => x.status === "checking"),
  );
  if (!data) return <Loading error={error} />;
  if (!data.length)
    return (
      <>
        <Heading title="Bills" />
        <Empty
          title="No bills yet"
          action={
            <>
              <Link href="/app/bills/new" className="btn btn-ink">
                Check a bill
              </Link>
              <Link href="/app/bills/new?sample" className="btn">
                Use the sample bill
              </Link>
            </>
          }
        >
          Upload a bill as an Excel or CSV file. Add the order file as well, and
          wrong quantities are found too.
        </Empty>
      </>
    );
  return (
    <>
      <Heading title="Bills">
        <Link href="/app/bills/new" className="btn btn-ink">
          Check a bill
        </Link>
      </Heading>
      <div className="panel p-3 sm:p-6">
        <BillTable bills={data} />
      </div>
    </>
  );
}
