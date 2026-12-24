"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { describeTerms, type Currency } from "@/pricing";
import { Pencil, Plus, Trash } from "@/components/icons";
import {
  api,
  useAction,
  useLoad,
  type ContractDetail,
  type RuleRow,
} from "@/lib/api";
import { SAMPLE, sampleFile } from "@/lib/samples";
import { clause, count, day } from "@/lib/words";
import {
  Clear,
  Confirm,
  Dialog,
  FileBox,
  Glass,
  Heading,
  Loading,
  Problem,
  Tag,
  Tray,
  Working,
} from "@/ui/kit";
import { toast } from "@/ui/motion";
import { RuleDialog } from "./RuleDialog";

export function Contract() {
  const { id } = useParams<{ id: string }>(),
    router = useRouter();
  const { data, error } = useLoad<ContractDetail>(
    `/contracts/${id}`,
    (c) => c.status === "reading",
  );
  const [editing, setEditing] = useState<RuleRow | "new" | null>(null),
    [asking, setAsking] = useState<"delete" | "change" | null>(null);
  const confirm = useAction(
    () => api("POST", `/contracts/${id}/confirm`),
    () => toast("Prices confirmed. You can check bills now."),
  );
  const retry = useAction(() => api("POST", `/contracts/${id}/retry`));
  const remove = useAction(
    () => api("DELETE", `/contracts/${id}`),
    () => {
      toast("Contract deleted");
      router.push("/app/contracts");
    },
  );
  if (!data) return <Loading error={error} />;

  const { rules, status } = data,
    open = rules.filter((r) => r.status === "needs_answer"),
    unclear = rules.filter((r) => r.status === "unsupported"),
    ready = rules.filter((r) => r.status === "ready");
  const failedChange = data.files.findLast(
      (f) => f.kind === "amendment",
    )?.error,
    head = {
      back: { href: "/app/contracts", label: "Contracts" },
      title: data.vendor.name,
    };
  const files = (
    <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
      {data.files.map((f) => (
        <a
          key={f.id}
          href={`/api/contracts/${id}/files/${f.id}`}
          target="_blank"
          rel="noreferrer"
          className="link"
        >
          {f.kind === "base"
            ? "Open the contract"
            : `Open the change from ${day(f.createdAt)}`}
        </a>
      ))}
    </p>
  );
  const deleting = (
    <Confirm
      open={asking === "delete"}
      title="Delete this contract?"
      action="Delete contract"
      busy={remove.isPending}
      error={remove.error?.message}
      onClose={() => setAsking(null)}
      onYes={() => remove.mutate()}
    >
      Its rules, bills and disputes are deleted too. This cannot be undone.
    </Confirm>
  );

  if (status === "reading")
    return (
      <>
        <Heading {...head} />
        <Working title="Reading your contract">
          This usually takes under half a minute. You can leave this page and
          come back.
        </Working>
      </>
    );
  if (status === "failed")
    return (
      <>
        <Heading {...head} />
        <div className="panel grid max-w-2xl gap-6 p-6 sm:p-9">
          <Problem>{data.files.at(-1)?.error}</Problem>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-ink"
              disabled={retry.isPending}
              onClick={() => retry.mutate()}
            >
              Try again
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAsking("delete")}
            >
              Delete and start over
            </button>
          </div>
        </div>
        {deleting}
      </>
    );

  const reviewing = status === "needs_review";
  return (
    <>
      <Heading
        {...head}
        lead={
          <>
            {reviewing
              ? "Compare each price with its clause. Fix anything that is wrong, then confirm."
              : `${count(ready.length, "price")} confirmed. New bills are checked against these.`}
            {files}
          </>
        }
      >
        {!reviewing && (
          <>
            <Clear>
              <button
                type="button"
                className="btn btn-clear"
                onClick={() => setAsking("change")}
              >
                Add a price change
              </button>
            </Clear>
            <Link
              href={`/app/bills/new?contract=${id}`}
              className="btn btn-ink"
            >
              Check a bill
            </Link>
          </>
        )}
      </Heading>
      <div className="grid gap-6">
        {failedChange && (
          <Problem>
            The last price change could not be read, so nothing was changed.{" "}
            {failedChange}
          </Problem>
        )}
        {open.length > 0 && (
          <section className="rounded-[28px] bg-[radial-gradient(80%_120%_at_100%_0%,#a7dcfd,transparent_70%),radial-gradient(70%_120%_at_0%_0%,#cbc2ff,transparent_70%)] bg-[#e3eafb] p-5 sm:p-8">
            <h2 className="text-title">
              {open.length === 1
                ? "One clause can be read in two ways"
                : `${open.length} clauses can be read in different ways`}
            </h2>
            <div className="mt-5 grid gap-4">
              {open.map((r) => (
                <Question key={r.id} contract={id} rule={r} />
              ))}
            </div>
          </section>
        )}
        {ready.length > 0 && (
          <section className="panel p-4 sm:p-7">
            <h2 className="text-title px-2">Prices</h2>
            <ul className="enter mt-3 divide-y divide-line [--after:80ms]">
              {ready.map((r) => (
                <RuleItem
                  key={r.id}
                  contract={id}
                  currency={data.currency}
                  rule={r}
                  onEdit={() => setEditing(r)}
                />
              ))}
            </ul>
          </section>
        )}
        {unclear.length > 0 && (
          <section className="panel p-4 sm:p-7">
            <h2 className="text-title px-2">Not checked</h2>
            <p className="mt-1 px-2 text-soft">
              These clauses have no fixed price, so charges under them are
              marked for you to look at.
            </p>
            <ul className="enter mt-3 divide-y divide-line [--after:80ms]">
              {unclear.map((r) => (
                <RuleItem
                  key={r.id}
                  contract={id}
                  currency={data.currency}
                  rule={r}
                  onEdit={() => setEditing(r)}
                />
              ))}
            </ul>
          </section>
        )}
        {reviewing && open.length > 0 && (
          <p className="text-center text-[15px] text-[#3f395c]">
            Answer the open {open.length === 1 ? "question" : "questions"}{" "}
            before you confirm.
          </p>
        )}
        <Tray>
          {reviewing && (
            <button
              type="button"
              className="btn btn-ink"
              disabled={open.length > 0 || confirm.isPending || !ready.length}
              onClick={() => confirm.mutate()}
            >
              Confirm {count(ready.length, "price")}
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => setEditing("new")}
          >
            <Plus className="size-4.5" />
            Add a price
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setAsking("delete")}
          >
            Delete contract
          </button>
        </Tray>
        <Problem>{confirm.error?.message}</Problem>
      </div>
      <RuleDialog
        contract={id}
        currency={data.currency}
        rule={editing}
        rules={rules}
        onClose={() => setEditing(null)}
      />
      <ChangeDialog
        contract={id}
        open={asking === "change"}
        onClose={() => setAsking(null)}
      />
      {deleting}
    </>
  );
}

const Clause = ({ contract, rule }: { contract: string; rule: RuleRow }) =>
  rule.page > 0 ? (
    <blockquote className="text-[15px] leading-relaxed text-[#3f395c]">
      {clause(rule.sourceQuote)}
      {rule.fileId && (
        <a
          href={`/api/contracts/${contract}/files/${rule.fileId}#page=${rule.page}`}
          target="_blank"
          rel="noreferrer"
          className="link ml-2 whitespace-nowrap text-ink"
        >
          Page {rule.page}
        </a>
      )}
    </blockquote>
  ) : (
    <p className="text-[15px] text-soft">Added by you</p>
  );

function RuleItem({
  contract,
  currency,
  rule,
  onEdit,
}: {
  contract: string;
  currency: Currency;
  rule: RuleRow;
  onEdit: () => void;
}) {
  const remove = useAction(
      () => api("DELETE", `/contracts/${contract}/rules/${rule.id}`),
      () => toast(`${rule.name} removed`),
    ),
    [asking, setAsking] = useState(false);
  const dates = [
    rule.effectiveFrom && `from ${day(rule.effectiveFrom)}`,
    rule.effectiveTo && `until ${day(rule.effectiveTo)}`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <li className="grid gap-x-10 gap-y-2 px-2 py-5 lg:grid-cols-[5fr_6fr_auto]">
      <div>
        <h3 className="text-[15px] text-soft">{rule.name}</h3>
        <p className="text-lg leading-snug font-medium">
          {rule.terms ? describeTerms(rule.terms, currency) : rule.problem}
        </p>
        {(dates || rule.edited || (rule.answer && rule.terms)) && (
          <p className="mt-1.5 flex flex-wrap gap-2">
            {dates && (
              <Tag tone="calm">{dates[0]!.toUpperCase() + dates.slice(1)}</Tag>
            )}
            {rule.edited && <Tag tone="calm">Edited by you</Tag>}
            {rule.answer && rule.terms && <Tag tone="calm">Your answer</Tag>}
          </p>
        )}
      </div>
      <Clause contract={contract} rule={rule} />
      <div className="-my-1 flex gap-1">
        <button
          type="button"
          aria-label={`Edit ${rule.name}`}
          onClick={onEdit}
          className="tap grid size-11 place-items-center rounded-full hover:bg-mist"
        >
          <Pencil className="size-5" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${rule.name}`}
          onClick={() => setAsking(true)}
          className="tap grid size-11 place-items-center rounded-full hover:bg-mist"
        >
          <Trash className="size-5" />
        </button>
      </div>
      <Confirm
        open={asking}
        title={`Remove ${rule.name}?`}
        action="Remove"
        busy={remove.isPending}
        error={remove.error?.message}
        onClose={() => setAsking(false)}
        onYes={() => remove.mutate()}
      >
        Charges for this service will be marked as not in the contract.
      </Confirm>
    </li>
  );
}

function Question({ contract, rule }: { contract: string; rule: RuleRow }) {
  const answer = useAction(
      (option: number | null) =>
        api("POST", `/contracts/${contract}/rules/${rule.id}/answer`, {
          option,
        }),
      () => toast("Answer saved"),
    ),
    { question } = rule;
  if (!question) return null;
  return (
    <article>
      <Glass still radius={24} className="p-5 sm:p-6">
        <h3 className="text-[15px] text-[#3f395c]">{rule.name}</h3>
        <p className="mt-0.5 text-lg leading-snug font-medium">
          {question.text}
        </p>
        <div className="mt-3 border-l-2 border-[#8f83e0] pl-4">
          <Clause contract={contract} rule={rule} />
        </div>
        <div className="mt-5 flex flex-wrap gap-2.5">
          {question.options.map((o, i) => (
            <button
              key={o.label}
              type="button"
              className="btn h-auto max-w-full py-2.5 text-left whitespace-normal"
              disabled={answer.isPending}
              onClick={() => answer.mutate(i)}
            >
              {o.label}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-plain"
            disabled={answer.isPending}
            onClick={() => answer.mutate(null)}
          >
            Not sure
          </button>
        </div>
        <div className="mt-3 empty:hidden">
          <Problem>{answer.error?.message}</Problem>
        </div>
      </Glass>
    </article>
  );
}

function ChangeDialog({
  contract,
  open,
  onClose,
}: {
  contract: string;
  open: boolean;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const send = useAction(
    () => {
      const form = new FormData();
      if (file) form.set("file", file);
      return api("POST", `/contracts/${contract}/amendments`, form);
    },
    () => {
      setFile(null);
      onClose();
    },
  );
  return (
    <Dialog open={open} onClose={onClose} title="Add a price change">
      <p className="text-soft">
        Upload the notice or amendment. The old prices end the day before the
        new ones start, and everything else stays as it is.
      </p>
      <div className="my-5">
        <FileBox
          label="Price change"
          hint="PDF with selectable text, up to 10 MB"
          accept="application/pdf,.pdf"
          file={file}
          onFile={setFile}
        />
      </div>
      <Problem>{send.error?.message}</Problem>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          className="btn btn-ink"
          disabled={!file || send.isPending}
          onClick={() => send.mutate()}
        >
          Read the change
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            sampleFile(SAMPLE.change).then(setFile, () => undefined)
          }
        >
          Use the sample
        </button>
      </div>
    </Dialog>
  );
}
