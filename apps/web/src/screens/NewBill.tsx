"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BILL_COLUMNS,
  guessColumns,
  missingColumns,
  ORDER_COLUMNS,
  type Columns,
} from "@/pricing";
import {
  api,
  useAction,
  useLoad,
  type BillRow,
  type ContractRow,
} from "@/lib/api";
import { readTable, type FileColumn, type Table } from "@/lib/preview";
import { SAMPLE, sampleFile } from "@/lib/samples";
import { Empty, Field, FileBox, Heading, Loading, Problem } from "@/ui/kit";

type Spec = typeof BILL_COLUMNS | typeof ORDER_COLUMNS;
type Sheet<S extends Spec> = Table & { columns: Columns<S> };
const TABLES =
  ".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The first rows of the file itself, with a choice above each column that says what it is used for. */
function ColumnPicker<S extends Spec>({
  title,
  spec,
  sheet,
  onChange,
}: {
  title: string;
  spec: S;
  sheet: Sheet<S>;
  onChange: (s: Sheet<S>) => void;
}) {
  const missing = missingColumns(spec, sheet.columns),
    chosen = sheet.columns as Record<string, string | undefined>;
  const useOf = (c: FileColumn) =>
    c.usable
      ? Object.keys(spec).find((key) => chosen[key] === c.name)
      : undefined;
  // Each use belongs to one column, so choosing it here takes it from the column that had it.
  const choose = (name: string, use: string) => {
    const rest = Object.fromEntries(
      Object.entries(chosen).filter(
        ([key, column]) => column !== name && key !== use,
      ),
    );
    onChange({
      ...sheet,
      columns: (use ? { ...rest, [use]: name } : rest) as Columns<S>,
    });
  };
  return (
    <section
      aria-label={title}
      className="swap rounded-[20px] bg-mist p-4 sm:p-5"
    >
      <h3 className="font-medium">
        {title}:{" "}
        {missing.length ? (
          <span className="text-[#a3101d]">
            choose the {missing.join(" and ").toLowerCase()}
          </span>
        ) : (
          <span className="font-normal text-soft">
            all needed columns found
          </span>
        )}
      </h3>
      <p className="mt-0.5 text-[15px] text-soft">
        These are the first rows of your file. Above each column, choose what it
        is.
      </p>
      <div
        data-scrolls
        className="mt-4 overflow-x-auto rounded-xl border border-line bg-paper"
      >
        <table className="w-full border-collapse text-left text-[15px]">
          <thead>
            <tr>
              {sheet.preview.map((c, i) => (
                <th
                  key={i}
                  scope="col"
                  className={`min-w-38 border-line p-2.5 pb-1.5 font-normal not-first:border-l ${useOf(c) ? "bg-[#edebff]" : ""}`}
                >
                  {c.usable ? (
                    <select
                      aria-label={`What is the column ${c.name}?`}
                      className={`field min-h-10! bg-[position:right_0.4rem_center]! py-1! pr-6! pl-2! text-[15px]! ${useOf(c) ? "border-[#8478d8]! font-medium" : "text-soft"}`}
                      value={useOf(c) ?? ""}
                      onChange={(e) => choose(c.name, e.target.value)}
                    >
                      <option value="">Not used</option>
                      {Object.entries(spec).map(([key, s]) => (
                        <option key={key} value={key}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="flex min-h-10 items-center text-soft">
                      {c.name ? "Repeated name" : "No name"}
                    </span>
                  )}
                </th>
              ))}
            </tr>
            <tr>
              {sheet.preview.map((c, i) => (
                <th
                  key={i}
                  scope="col"
                  className={`max-w-52 truncate border-b border-line px-3 pt-1 pb-2.5 font-medium not-first:border-l ${useOf(c) ? "bg-[#edebff]" : ""}`}
                >
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.preview[0]!.cells.map((_, r) => (
              <tr key={r}>
                {sheet.preview.map((c, i) => (
                  <td
                    key={i}
                    className={`max-w-52 truncate border-line px-3 py-2 not-first:border-l ${useOf(c) ? "bg-[#f7f6ff]" : "text-soft"}`}
                  >
                    {c.cells[r]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function NewBill() {
  const router = useRouter(),
    contracts = useLoad<ContractRow[]>("/contracts"),
    bills = useLoad<BillRow[]>("/bills");
  const [chosen, setChosen] = useState(""),
    [number, setNumber] = useState(""),
    [date, setDate] = useState(""),
    [problem, setProblem] = useState("");
  const [bill, setBill] = useState<Sheet<typeof BILL_COLUMNS> | null>(null),
    [orders, setOrders] = useState<Sheet<typeof ORDER_COLUMNS> | null>(null);
  const ready = contracts.data?.filter((c) => c.status === "active") ?? [],
    contract = ready.find((c) => c.id === chosen) ?? ready[0];

  const read = async <S extends Spec>(
    spec: S,
    file: File | null,
    saved: Record<string, string>,
    keep: (s: Sheet<S> | null) => void,
  ) => {
    setProblem("");
    if (!file) return keep(null);
    const table = await readTable(file, spec).catch(() => null),
      headers = table?.preview.filter((c) => c.usable).map((c) => c.name) ?? [];
    if (!table || headers.length < 2) {
      setProblem(
        `${file.name} does not look like an Excel or CSV file with named columns`,
      );
      return keep(null);
    }
    keep({
      ...table,
      columns: guessColumns(spec, headers, saved as Columns<S>),
    });
  };
  const useSample = async () => {
    const next =
      SAMPLE.bills.find(
        (s) => !bills.data?.some((b) => b.number === s.number),
      ) ?? SAMPLE.bills[0]!;
    try {
      const [b, o] = await Promise.all([
        sampleFile(next.bill),
        sampleFile(next.orders),
      ]);
      await read(BILL_COLUMNS, b, {}, setBill);
      await read(ORDER_COLUMNS, o, {}, setOrders);
      setNumber(next.number);
      setDate(next.date);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    setChosen(query.get("contract") ?? "");
    if (query.has("sample") && bills.data) void useSample(); // eslint-disable-line
  }, [!bills.data]); // eslint-disable-line

  const send = useAction(
    () => {
      const form = new FormData();
      form.set("contractId", contract?.id ?? "");
      form.set("number", number);
      form.set("date", date);
      form.set("columns", JSON.stringify(bill!.columns));
      form.set("bill", bill!.file);
      if (bill!.original) form.set("original", bill!.original);
      if (orders) {
        form.set("orderColumns", JSON.stringify(orders.columns));
        form.set("orders", orders.file);
      }
      return api<{ id: string }>("POST", "/bills", form);
    },
    ({ id }) => router.push(`/app/bills/${id}`),
  );

  if (!contracts.data) return <Loading error={contracts.error} />;
  const head = (
    <Heading
      back={{ href: "/app/bills", label: "Bills" }}
      title="Check a bill"
      lead="Every line is compared with the prices you confirmed."
    />
  );
  if (!contract) {
    const waiting = contracts.data.find(
      (c) => c.status === "needs_review" || c.status === "reading",
    );
    return (
      <>
        {head}
        <Empty
          title={
            waiting ? "Confirm your contract first" : "Add a contract first"
          }
          action={
            <Link
              href={
                waiting ? `/app/contracts/${waiting.id}` : "/app/contracts/new"
              }
              className="btn btn-ink"
            >
              {waiting ? "Check the rules" : "Add your contract"}
            </Link>
          }
        >
          A bill can only be checked against prices you have confirmed.
        </Empty>
      </>
    );
  }

  const complete =
      bill &&
      number.trim() &&
      date &&
      !missingColumns(BILL_COLUMNS, bill.columns).length &&
      (!orders || !missingColumns(ORDER_COLUMNS, orders.columns).length),
    saving = send.isPending || send.isSuccess;
  return (
    <>
      {head}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate();
        }}
        className="panel grid max-w-4xl gap-6 *:min-w-0 p-6 sm:p-9"
      >
        {ready.length > 1 && (
          <Field label="Contract">
            {(id) => (
              <select
                id={id}
                className="field"
                value={contract.id}
                onChange={(e) => setChosen(e.target.value)}
              >
                {ready.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.vendor.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <div className="grid gap-6 *:min-w-0 sm:grid-cols-2">
          <Field label="Invoice number">
            {(id) => (
              <input
                id={id}
                className="field"
                autoComplete="off"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
              />
            )}
          </Field>
          <Field label="Invoice date">
            {(id) => (
              <input
                id={id}
                type="date"
                className="field"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="grid gap-3 *:min-w-0">
          <FileBox
            label="Bill"
            hint="Excel or CSV file, one charge per row"
            accept={TABLES}
            file={bill?.file ?? null}
            onFile={(f) =>
              read(BILL_COLUMNS, f, contract.vendor.billColumns, setBill)
            }
          />
          {bill && (
            <ColumnPicker
              key={bill.file.name + bill.file.size}
              title="Bill columns"
              spec={BILL_COLUMNS}
              sheet={bill}
              onChange={setBill}
            />
          )}
        </div>
        <div className="grid gap-3 *:min-w-0">
          <FileBox
            optional
            label="Order file"
            hint="Excel or CSV with each order and its item count. Finds wrong quantities"
            accept={TABLES}
            file={orders?.file ?? null}
            onFile={(f) =>
              read(ORDER_COLUMNS, f, contract.vendor.orderColumns, setOrders)
            }
          />
          {orders && (
            <ColumnPicker
              key={orders.file.name + orders.file.size}
              title="Order columns"
              spec={ORDER_COLUMNS}
              sheet={orders}
              onChange={setOrders}
            />
          )}
        </div>
        <Problem>{problem || send.error?.message}</Problem>
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-ink" disabled={!complete || saving}>
            {saving ? "Checking" : "Check this bill"}
          </button>
          <button type="button" className="btn" onClick={useSample}>
            Use a sample bill
          </button>
        </div>
      </form>
    </>
  );
}
