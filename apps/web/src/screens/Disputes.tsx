"use client";

import Link from "next/link";
import { formatMoney } from "@/pricing";
import { useLoad, type DisputeRow } from "@/lib/api";
import { day, DISPUTE } from "@/lib/words";
import { Empty, Glass, Heading, Loading, Tag } from "@/ui/kit";

const detail = (d: DisputeRow) => {
  const money = (m: number) => formatMoney(m, d.bill.contract.currency);
  return d.status === "closed"
    ? `${money(d.recovered)} recovered`
    : d.status === "waiting_for_credit"
      ? `${money((d.agreed ?? 0) - d.recovered)} promised`
      : d.status === "waiting_for_vendor" && d.sentAt
        ? `Sent ${day(d.sentAt)}`
        : `${money(d.agreed ?? d.bill.overcharged)} claimed`;
};

export function Disputes() {
  const { data, error } = useLoad<DisputeRow[]>("/disputes", (d) =>
    d.some((x) => x.status === "drafting" || x.status === "reviewing_reply"),
  );
  if (!data) return <Loading error={error} />;
  return (
    <>
      <Heading title="Disputes" />
      {data.length ? (
        <Glass>
          <ul className="enter divide-y [--after:80ms] divide-ink/10 px-3 py-2 sm:px-5">
            {data.map((d) => {
              const [label, tone] = DISPUTE[d.status];
              return (
                <li key={d.id}>
                  <Link
                    href={`/app/disputes/${d.id}`}
                    className="-mx-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl px-4 py-5 transition-colors hover:bg-white/45"
                  >
                    <span>
                      <span className="block text-lg font-medium">
                        Bill {d.bill.number}
                      </span>
                      <span className="text-[15px] text-[#3f395c]">
                        {d.bill.vendor.name}. {detail(d)}
                      </span>
                    </span>
                    <Tag tone={tone}>{label}</Tag>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Glass>
      ) : (
        <Empty
          title="No disputes yet"
          action={
            <Link href="/app/bills" className="btn btn-ink">
              Go to your bills
            </Link>
          }
        >
          When a bill has overcharges, open it and choose &ldquo;Write the
          dispute email&rdquo;.
        </Empty>
      )}
    </>
  );
}
