"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useAction } from "@/lib/api";
import { SAMPLE, sampleFile } from "@/lib/samples";
import { Field, FileBox, Heading, Problem } from "@/ui/kit";

export function NewContract() {
  const router = useRouter();
  const [vendor, setVendor] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [problem, setProblem] = useState("");
  const send = useAction(
    () => {
      const form = new FormData();
      form.set("vendor", vendor);
      if (file) form.set("file", file);
      return api<{ id: string }>("POST", "/contracts", form);
    },
    ({ id }) => router.push(`/app/contracts/${id}`),
  );
  const sample = () =>
    sampleFile(SAMPLE.contract).then(
      (f) => {
        setFile(f);
        setVendor(SAMPLE.vendor);
        setProblem("");
      },
      (e: Error) => setProblem(e.message),
    );
  useEffect(() => {
    if (new URLSearchParams(location.search).has("sample")) void sample();
  }, []);

  return (
    <>
      <Heading
        back={{ href: "/app/contracts", label: "Contracts" }}
        title="Add a contract"
        lead="Upload the agreement or the price list your warehouse gave you."
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate();
        }}
        className="panel grid max-w-2xl gap-6 *:min-w-0 p-6 sm:p-9"
      >
        <Field label="Warehouse company">
          {(id) => (
            <input
              id={id}
              className="field"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="Northdock Fulfilment"
              autoComplete="off"
            />
          )}
        </Field>
        <FileBox
          label="Contract"
          hint="PDF with selectable text, up to 10 MB"
          accept="application/pdf,.pdf"
          file={file}
          onFile={setFile}
        />
        <p className="rounded-2xl bg-review-wash px-4 py-3 text-[15px] text-[#5e3d00]">
          Please do not upload real contracts. This is a portfolio project, and
          the free AI service may keep what it reads.
        </p>
        <Problem>{problem || send.error?.message}</Problem>
        <div className="flex flex-wrap gap-3">
          <button
            className="btn btn-ink"
            disabled={
              send.isPending || send.isSuccess || !file || !vendor.trim()
            }
          >
            {send.isPending || send.isSuccess
              ? "Uploading"
              : "Read the contract"}
          </button>
          <button type="button" className="btn" onClick={sample}>
            Use the sample contract
          </button>
        </div>
      </form>
    </>
  );
}
