'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BILL_COLUMNS, guessColumns, missingColumns, ORDER_COLUMNS, type Columns } from '@parity/pricing';
import { api, useAction, useLoad, type BillRow, type ContractRow } from '@/lib/api';
import { readHeaders, SAMPLE, sampleFile } from '@/lib/samples';
import { Empty, Field, FileBox, Heading, Loading, Problem } from '@/ui/kit';

type Spec = typeof BILL_COLUMNS | typeof ORDER_COLUMNS;
type Sheet<S extends Spec> = { file: File; headers: string[]; columns: Columns<S> };

function ColumnPicker<S extends Spec>({ title, spec, sheet, onChange }: { title: string; spec: S; sheet: Sheet<S>; onChange: (s: Sheet<S>) => void }) {
  const missing = missingColumns(spec, sheet.columns), [open, setOpen] = useState(missing.length > 0);
  return (
    <details open={open} onToggle={e => setOpen(e.currentTarget.open)} className="rounded-2xl bg-mist px-5 py-3.5">
      <summary className="cursor-pointer font-medium">{title}: {missing.length ? <span className="text-[#a3101d]">choose {missing.join(' and ').toLowerCase()}</span> : <span className="font-normal text-soft">all needed columns found</span>}</summary>
      <div className="mt-4 mb-2 grid gap-4 *:min-w-0 sm:grid-cols-2">{Object.entries(spec).map(([key, s]) => (
        <Field key={key} label={s.required ? s.title : `${s.title} (optional)`}>{id => <select id={id} className="field" value={(sheet.columns as Record<string, string>)[key] ?? ''} onChange={e => onChange({ ...sheet, columns: { ...sheet.columns, [key]: e.target.value || undefined } })}><option value="">{s.required ? 'Choose a column' : 'Not in this file'}</option>{sheet.headers.map(h => <option key={h}>{h}</option>)}</select>}</Field>
      ))}</div>
    </details>
  );
}

export function NewBill() {
  const router = useRouter(), contracts = useLoad<ContractRow[]>('/contracts'), bills = useLoad<BillRow[]>('/bills');
  const [chosen, setChosen] = useState(''), [number, setNumber] = useState(''), [date, setDate] = useState(''), [problem, setProblem] = useState('');
  const [bill, setBill] = useState<Sheet<typeof BILL_COLUMNS> | null>(null), [orders, setOrders] = useState<Sheet<typeof ORDER_COLUMNS> | null>(null);
  const ready = contracts.data?.filter(c => c.status === 'active') ?? [], contract = ready.find(c => c.id === chosen) ?? ready[0];

  const read = async <S extends Spec>(spec: S, file: File | null, saved: Record<string, string>, keep: (s: Sheet<S> | null) => void) => {
    setProblem('');
    if (!file) return keep(null);
    const headers = await readHeaders(file);
    if (headers.length < 2) { setProblem(`${file.name} does not look like a CSV file with column names in its first row`); return keep(null); }
    keep({ file, headers, columns: guessColumns(spec, headers, saved as Columns<S>) });
  };
  const useSample = async () => {
    const next = SAMPLE.bills.find(s => !bills.data?.some(b => b.number === s.number)) ?? SAMPLE.bills[0]!;
    try {
      const [b, o] = await Promise.all([sampleFile(next.bill), sampleFile(next.orders)]);
      await read(BILL_COLUMNS, b, {}, setBill); await read(ORDER_COLUMNS, o, {}, setOrders);
      setNumber(next.number); setDate(next.date);
    } catch (e) { setProblem((e as Error).message); }
  };
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    setChosen(query.get('contract') ?? '');
    if (query.has('sample') && bills.data) void useSample(); // eslint-disable-line
  }, [!bills.data]); // eslint-disable-line

  const send = useAction(() => {
    const form = new FormData();
    form.set('contractId', contract?.id ?? ''); form.set('number', number); form.set('date', date);
    form.set('columns', JSON.stringify(bill!.columns)); form.set('bill', bill!.file);
    if (orders) { form.set('orderColumns', JSON.stringify(orders.columns)); form.set('orders', orders.file); }
    return api<{ id: string }>('POST', '/bills', form);
  }, ({ id }) => router.push(`/app/bills/${id}`));

  if (!contracts.data) return <Loading error={contracts.error} />;
  const head = <Heading back={{ href: '/app/bills', label: 'Bills' }} title="Check a bill" lead="Every line is compared with the prices you confirmed." />;
  if (!contract) { const waiting = contracts.data.find(c => c.status === 'needs_review' || c.status === 'reading'); return <>{head}<Empty title={waiting ? 'Confirm your contract first' : 'Add a contract first'} action={<Link href={waiting ? `/app/contracts/${waiting.id}` : '/app/contracts/new'} className="btn btn-ink">{waiting ? 'Check the rules' : 'Add your contract'}</Link>}>A bill can only be checked against prices you have confirmed.</Empty></>; }

  const complete = bill && number.trim() && date && !missingColumns(BILL_COLUMNS, bill.columns).length && (!orders || !missingColumns(ORDER_COLUMNS, orders.columns).length), saving = send.isPending || send.isSuccess;
  return (
    <>
      {head}
      <form onSubmit={e => { e.preventDefault(); send.mutate(); }} className="panel grid max-w-3xl gap-6 *:min-w-0 p-6 sm:p-9">
        {ready.length > 1 && <Field label="Contract">{id => <select id={id} className="field" value={contract.id} onChange={e => setChosen(e.target.value)}>{ready.map(c => <option key={c.id} value={c.id}>{c.vendor.name}</option>)}</select>}</Field>}
        <div className="grid gap-6 *:min-w-0 sm:grid-cols-2"><Field label="Invoice number">{id => <input id={id} className="field" autoComplete="off" value={number} onChange={e => setNumber(e.target.value)} />}</Field><Field label="Invoice date">{id => <input id={id} type="date" className="field" value={date} onChange={e => setDate(e.target.value)} />}</Field></div>
        <div className="grid gap-3 *:min-w-0">
          <FileBox label="Bill" hint="CSV file, one charge per row" accept=".csv,text/csv" file={bill?.file ?? null} onFile={f => read(BILL_COLUMNS, f, contract.vendor.billColumns, setBill)} />
          {bill && <ColumnPicker key={bill.file.name + bill.file.size} title="Bill columns" spec={BILL_COLUMNS} sheet={bill} onChange={setBill} />}
        </div>
        <div className="grid gap-3 *:min-w-0">
          <FileBox optional label="Order file" hint="CSV with each order and its item count. Finds wrong quantities" accept=".csv,text/csv" file={orders?.file ?? null} onFile={f => read(ORDER_COLUMNS, f, contract.vendor.orderColumns, setOrders)} />
          {orders && <ColumnPicker key={orders.file.name + orders.file.size} title="Order columns" spec={ORDER_COLUMNS} sheet={orders} onChange={setOrders} />}
        </div>
        <Problem>{problem || send.error?.message}</Problem>
        <div className="flex flex-wrap gap-3"><button className="btn btn-ink" disabled={!complete || saving}>{saving ? 'Checking' : 'Check this bill'}</button><button type="button" className="btn" onClick={useSample}>Use a sample bill</button></div>
      </form>
    </>
  );
}
