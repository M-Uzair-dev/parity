"use client";

import { useEffect, useState } from "react";
import { formatRate, SIGN, type Currency, type Terms } from "@/pricing";
import { api, useAction, type RuleRow } from "@/lib/api";
import { clause } from "@/lib/words";
import { Dialog, Field, Problem } from "@/ui/kit";
import { toast } from "@/ui/motion";

const TYPES: Record<Terms["type"], string> = {
  per_unit: "Price for each unit",
  first_plus_additional: "First item, then each extra item",
  flat: "One fixed fee",
  tiered: "Price depends on volume",
  percentage: "Percentage of other charges",
  minimum: "Monthly minimum",
};
type Form = {
  name: string;
  type: Terms["type"];
  price: string;
  additionalPrice: string;
  unit: string;
  percent: string;
  tiers: { upTo: string; price: string }[];
  tierMode: "marginal" | "all_units";
  appliesTo: string[];
  effectiveFrom: string;
  effectiveTo: string;
};

const plain = (m: number) => formatRate(m).replace(/[$,]/g, "");
function start(rule: RuleRow | null): Form {
  const form: Form = {
    name: rule?.name ?? "",
    type: "per_unit",
    price: "",
    additionalPrice: "",
    unit: "order",
    percent: "",
    tiers: [
      { upTo: "1000", price: "" },
      { upTo: "", price: "" },
    ],
    tierMode: "marginal",
    appliesTo: [],
    effectiveFrom: rule?.effectiveFrom ?? "",
    effectiveTo: rule?.effectiveTo ?? "",
  };
  const t = rule?.terms;
  if (!t) return form;
  form.type = t.type;
  if (t.type === "flat" || t.type === "minimum") form.price = plain(t.amount);
  if (t.type === "per_unit") form.price = plain(t.unitPrice);
  if (t.type === "per_unit" || t.type === "tiered") form.unit = t.unit;
  if (t.type === "first_plus_additional") {
    form.price = plain(t.firstPrice);
    form.additionalPrice = plain(t.additionalPrice);
  }
  if (t.type === "tiered") {
    form.tiers = t.tiers.map((x) => ({
      upTo: x.upTo === null ? "" : String(x.upTo),
      price: plain(x.unitPrice),
    }));
    form.tierMode = t.tierMode;
  }
  if (t.type === "percentage") form.percent = String(t.rate / 100);
  if (t.type === "percentage" || t.type === "minimum")
    form.appliesTo = t.appliesTo;
  return form;
}

export function RuleDialog({
  contract,
  currency,
  rule,
  rules,
  onClose,
}: {
  contract: string;
  currency: Currency;
  rule: RuleRow | "new" | null;
  rules: RuleRow[];
  onClose: () => void;
}) {
  const current = rule === "new" ? null : rule,
    [form, setForm] = useState(() => start(current));
  const save = useAction(
    (body: unknown) =>
      current
        ? api("PUT", `/contracts/${contract}/rules/${current.id}`, body)
        : api("POST", `/contracts/${contract}/rules`, body),
    () => {
      toast(current ? "Price saved" : "Price added");
      onClose();
    },
  );
  useEffect(() => {
    if (rule) {
      setForm(start(rule === "new" ? null : rule));
      save.reset();
    }
  }, [rule]); // eslint-disable-line
  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const money = (label: string, key: "price" | "additionalPrice") => (
    <Field label={label}>
      {(id) => (
        <span className="relative block">
          <span
            aria-hidden
            className="absolute inset-y-0 left-3.5 grid place-items-center text-soft"
          >
            {SIGN[currency]}
          </span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            className="field pl-7!"
            value={form[key]}
            onChange={(e) => set({ [key]: e.target.value })}
          />
        </span>
      )}
    </Field>
  );
  const unit = (
    <Field label="Unit" hint="Such as order, item, pallet or hour">
      {(id, hint) => (
        <input
          id={id}
          aria-describedby={hint}
          className="field"
          value={form.unit}
          onChange={(e) => set({ unit: e.target.value })}
        />
      )}
    </Field>
  );
  const others = [
      ...new Map(
        rules
          .filter((r) => r.id !== current?.id && r.charge !== current?.charge)
          .map((r) => [r.charge, r.name]),
      ).entries(),
    ],
    based = form.type === "percentage" || form.type === "minimum";

  const submit = () =>
    save.mutate({
      name: form.name,
      type: form.type,
      price: form.price || null,
      additionalPrice: form.additionalPrice || null,
      unit: form.unit || null,
      percent: form.percent || null,
      tierMode: form.tierMode,
      tiers:
        form.type === "tiered"
          ? form.tiers.map((t) => ({
              upTo: t.upTo.trim()
                ? Math.trunc(Number(t.upTo.replace(/,/g, ""))) || 0
                : null,
              price: t.price,
            }))
          : null,
      appliesTo: based ? form.appliesTo : null,
      effectiveFrom: form.effectiveFrom || null,
      effectiveTo: form.effectiveTo || null,
    });

  return (
    <Dialog
      open={!!rule}
      onClose={onClose}
      title={current ? `Edit ${current.name}` : "Add a price"}
    >
      <form
        className="grid gap-4.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {current?.sourceQuote && (
          <blockquote className="rounded-xl bg-mist px-4 py-3 text-[15px]">
            {clause(current.sourceQuote)}
          </blockquote>
        )}
        <Field label="Service">
          {(id) => (
            <input
              id={id}
              className="field"
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="How it is priced">
          {(id) => (
            <select
              id={id}
              className="field"
              value={form.type}
              onChange={(e) => set({ type: e.target.value as Form["type"] })}
            >
              {Object.entries(TYPES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </Field>
        {form.type === "per_unit" && (
          <div className="grid gap-4.5 sm:grid-cols-2">
            {money("Price", "price")}
            {unit}
          </div>
        )}
        {form.type === "first_plus_additional" && (
          <div className="grid gap-4.5 sm:grid-cols-2">
            {money("First item", "price")}
            {money("Each extra item", "additionalPrice")}
          </div>
        )}
        {form.type === "flat" && money("Fee", "price")}
        {form.type === "minimum" && money("Minimum a month", "price")}
        {form.type === "percentage" && (
          <Field label="Percentage">
            {(id) => (
              <span className="relative block">
                <input
                  id={id}
                  inputMode="decimal"
                  className="field"
                  value={form.percent}
                  onChange={(e) => set({ percent: e.target.value })}
                />
                <span
                  aria-hidden
                  className="absolute inset-y-0 right-4 grid place-items-center text-soft"
                >
                  %
                </span>
              </span>
            )}
          </Field>
        )}
        {form.type === "tiered" && (
          <>
            <fieldset>
              <legend className="mb-1.5 font-medium">Prices by volume</legend>
              <div className="grid gap-2">
                {form.tiers.map((t, i) => {
                  const last = i === form.tiers.length - 1,
                    change = (c: Partial<typeof t>) =>
                      set({
                        tiers: form.tiers.map((x, k) =>
                          k === i ? { ...x, ...c } : x,
                        ),
                      });
                  return (
                    <div key={i} className="grid grid-cols-2 gap-2">
                      {last ? (
                        <p className="self-center text-soft">
                          Everything above
                        </p>
                      ) : (
                        <input
                          aria-label={`Tier ${i + 1}, up to`}
                          className="field"
                          inputMode="numeric"
                          placeholder="Up to"
                          value={t.upTo}
                          onChange={(e) => change({ upTo: e.target.value })}
                        />
                      )}
                      <input
                        aria-label={`Tier ${i + 1}, price`}
                        className="field"
                        inputMode="decimal"
                        placeholder="Price"
                        value={t.price}
                        onChange={(e) => change({ price: e.target.value })}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() =>
                    set({
                      tiers: [
                        ...form.tiers.slice(0, -1),
                        { upTo: "", price: "" },
                        form.tiers.at(-1)!,
                      ],
                    })
                  }
                >
                  Add a tier
                </button>
                {form.tiers.length > 2 && (
                  <button
                    type="button"
                    className="btn btn-small btn-plain"
                    onClick={() =>
                      set({
                        tiers: [...form.tiers.slice(0, -2), form.tiers.at(-1)!],
                      })
                    }
                  >
                    Remove a tier
                  </button>
                )}
              </div>
            </fieldset>
            {unit}
            <Field label="The lower price covers">
              {(id) => (
                <select
                  id={id}
                  className="field"
                  value={form.tierMode}
                  onChange={(e) =>
                    set({ tierMode: e.target.value as Form["tierMode"] })
                  }
                >
                  <option value="marginal">
                    Only the units above the limit
                  </option>
                  <option value="all_units">Every unit that month</option>
                </select>
              )}
            </Field>
          </>
        )}
        {based && others.length > 0 && (
          <fieldset>
            <legend className="font-medium">Based on</legend>
            <p className="mb-2 text-sm text-soft">
              Choose none to include every other charge
            </p>
            <div className="grid gap-1 sm:grid-cols-2">
              {others.map(([charge, name]) => (
                <label
                  key={charge}
                  className="flex min-h-10 cursor-pointer items-center gap-2.5"
                >
                  <input
                    type="checkbox"
                    className="size-4.5 accent-ink"
                    checked={form.appliesTo.includes(charge)}
                    onChange={(e) =>
                      set({
                        appliesTo: e.target.checked
                          ? [...form.appliesTo, charge]
                          : form.appliesTo.filter((c) => c !== charge),
                      })
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="grid gap-4.5 sm:grid-cols-2">
          <Field label="Starts on (optional)">
            {(id) => (
              <input
                id={id}
                type="date"
                className="field"
                value={form.effectiveFrom}
                onChange={(e) => set({ effectiveFrom: e.target.value })}
              />
            )}
          </Field>
          <Field label="Ends on (optional)">
            {(id) => (
              <input
                id={id}
                type="date"
                className="field"
                value={form.effectiveTo}
                onChange={(e) => set({ effectiveTo: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Problem>{save.error?.message}</Problem>
        <div className="flex gap-3">
          <button className="btn btn-ink" disabled={save.isPending}>
            Save price
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
