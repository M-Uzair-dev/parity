"use client";

import Link from "next/link";
import { useLoad, type ContractRow } from "@/lib/api";
import { CONTRACT, count, day } from "@/lib/words";
import { Empty, Glass, Heading, Loading, Tag } from "@/ui/kit";

export function Contracts() {
  const { data, error } = useLoad<ContractRow[]>("/contracts", (c) =>
    c.some((x) => x.status === "reading"),
  );
  if (!data) return <Loading error={error} />;
  if (!data.length)
    return (
      <>
        <Heading title="Contracts" />
        <Empty
          title="No contracts yet"
          action={
            <>
              <Link href="/app/contracts/new" className="btn btn-ink">
                Add your contract
              </Link>
              <Link href="/app/contracts/new?sample" className="btn">
                Use the sample contract
              </Link>
            </>
          }
        >
          Add the agreement with your warehouse. Parity needs it to know what
          each charge should cost.
        </Empty>
      </>
    );
  return (
    <>
      <Heading title="Contracts">
        <Link href="/app/contracts/new" className="btn btn-ink">
          Add a contract
        </Link>
      </Heading>
      <Glass>
        <ul className="enter divide-y [--after:80ms] divide-ink/10 px-3 py-2 sm:px-5">
          {data.map((c) => {
            const [label, tone] = CONTRACT[c.status],
              changes = c.files.filter((f) => f.kind === "amendment").length;
            return (
              <li key={c.id}>
                <Link
                  href={`/app/contracts/${c.id}`}
                  className="-mx-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl px-4 py-5 transition-colors hover:bg-white/45"
                >
                  <span>
                    <span className="block text-lg font-medium">
                      {c.vendor.name}
                    </span>
                    <span className="text-[15px] text-[#3f395c]">
                      Added {day(c.createdAt)}. {count(c._count.rules, "rule")},{" "}
                      {count(c._count.bills, "bill")}
                      {changes > 0 && `, ${count(changes, "price change")}`}
                    </span>
                  </span>
                  <Tag tone={tone}>{label}</Tag>
                </Link>
              </li>
            );
          })}
        </ul>
      </Glass>
    </>
  );
}
