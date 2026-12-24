"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useReady } from "@/components/use-ready";
import { api } from "@/lib/api";
import { Field, Problem } from "./kit";

export function AuthForm({
  mode,
  guest,
}: {
  mode: "sign-in" | "sign-up";
  /** Already looking around as a guest */ guest: boolean;
}) {
  const [busy, setBusy] = useState<"form" | "guest" | null>(null);
  const [error, setError] = useState("");
  const ready = useReady(),
    creating = mode === "sign-up";

  const go = async (which: "form" | "guest", path: string, body?: unknown) => {
    setBusy(which);
    setError("");
    try {
      await api("POST", path, body);
      location.assign("/app");
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void go(
      "form",
      `/auth/${mode}`,
      Object.fromEntries(new FormData(e.currentTarget)),
    );
  };

  return (
    <>
      <h1 className="text-[2.5rem] leading-[1.06] font-medium tracking-[-0.035em]">
        {creating
          ? guest
            ? "Save your work"
            : "Create your account"
          : "Welcome back"}
      </h1>
      <p className="mt-2 text-soft">
        {creating
          ? guest
            ? "Create an account and keep everything you have added."
            : "Check your first bill in a few minutes."
          : "Sign in to see your bills and disputes."}
      </p>
      <form
        method="post"
        onSubmit={submit}
        noValidate
        className="mt-8 grid gap-4.5"
      >
        {creating && (
          <Field label="Name">
            {(id) => (
              <input
                id={id}
                name="name"
                autoComplete="name"
                className="field"
                readOnly={!ready}
              />
            )}
          </Field>
        )}
        <Field label="Email">
          {(id) => (
            <input
              id={id}
              name="email"
              type="email"
              autoComplete="email"
              className="field"
              readOnly={!ready}
            />
          )}
        </Field>
        <Field
          label="Password"
          hint={creating ? "At least 8 characters" : undefined}
        >
          {(id, hint) => (
            <input
              id={id}
              name="password"
              type="password"
              aria-describedby={hint}
              autoComplete={creating ? "new-password" : "current-password"}
              className="field"
              readOnly={!ready}
            />
          )}
        </Field>
        <Problem>{error}</Problem>
        <button
          className="btn btn-ink mt-1 min-h-13"
          disabled={!ready || !!busy}
        >
          {busy === "form"
            ? "One moment"
            : creating
              ? "Create account"
              : "Sign in"}
        </button>
      </form>
      {guest ? (
        <Link href="/app" className="btn mt-3 min-h-13 w-full">
          Back to your work
        </Link>
      ) : (
        <button
          type="button"
          className="btn mt-3 min-h-13 w-full"
          disabled={!ready || !!busy}
          onClick={() => go("guest", "/auth/guest")}
        >
          {busy === "guest" ? "One moment" : "Continue as guest"}
        </button>
      )}
      <p className="mt-7 text-[15px]">
        {creating ? (
          <>
            Already have an account?{" "}
            <Link className="link font-medium" href="/sign-in">
              Sign in
            </Link>
          </>
        ) : (
          <>
            New here?{" "}
            <Link className="link font-medium" href="/sign-up">
              Create an account
            </Link>
          </>
        )}
      </p>
    </>
  );
}
