"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FileText, Home, Mail, Receipt } from "@/components/icons";
import { MARK } from "@/components/Logo";
import { DomGlass } from "@/glass/DomGlass";
import { api, type User } from "@/lib/api";
import { Dialog, Problem } from "./kit";
import { Slide, Toasts } from "./motion";

const LINKS = [
  { href: "/app", label: "Overview", Icon: Home },
  { href: "/app/contracts", label: "Contracts", Icon: FileText },
  { href: "/app/bills", label: "Bills", Icon: Receipt },
  { href: "/app/disputes", label: "Disputes", Icon: Mail },
];

/** A soft glow that stays still while the page moves, and one gentle curve behind the top bar for its glass to bend. */
const Light = () => (
  <>
    <div
      aria-hidden
      className="fixed inset-0 -z-20 bg-[#eff3fa] bg-[radial-gradient(60rem_36rem_at_16%_-4%,#cfc8ff,transparent_72%),radial-gradient(62rem_38rem_at_90%_0%,#ace0fe,transparent_72%),radial-gradient(56rem_40rem_at_0%_86%,#cdeafd,transparent_72%),radial-gradient(58rem_42rem_at_100%_96%,#ddd8ff,transparent_72%)]"
    />
    <svg
      aria-hidden
      viewBox="0 0 1440 300"
      preserveAspectRatio="none"
      className="absolute inset-x-0 top-0 -z-10 h-72 w-full mask-[linear-gradient(#000_35%,transparent)]"
    >
      <path
        d="M0 74C260 14 520 6 790 52s430 58 650-22v270H0z"
        fill="#fff"
        opacity=".45"
      />
    </svg>
  </>
);

/** A guest cannot come back after signing out, so they are offered an account first. */
function SignOut({
  guest,
  open,
  onClose,
}: {
  guest: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const [state, setState] = useState<{ busy: boolean; error?: string }>({
    busy: false,
  });
  const leave = async () => {
    setState({ busy: true });
    try {
      await api("POST", "/auth/sign-out");
      location.assign("/");
    } catch (e) {
      setState({ busy: false, error: (e as Error).message });
    }
  };
  const out = (
    <button
      type="button"
      className={guest ? "btn" : "btn btn-ink"}
      disabled={state.busy}
      onClick={leave}
    >
      {state.busy ? "Signing out" : guest ? "Sign out anyway" : "Sign out"}
    </button>
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={guest ? "Sign out without saving?" : "Sign out of Parity?"}
    >
      <p className="text-soft">
        {guest
          ? "You are using Parity as a guest. After you sign out, you cannot get back to your contracts, bills and disputes. Create an account to keep them."
          : "Your contracts, bills and disputes stay here for when you come back."}
      </p>
      <div className="mt-4 empty:hidden">
        <Problem>{state.error}</Problem>
      </div>
      <div className="mt-7 flex flex-wrap gap-3">
        {guest ? (
          <>
            <Link href="/sign-up" className="btn btn-ink">
              Save your work
            </Link>
            {out}
          </>
        ) : (
          <>
            {out}
            <button type="button" className="btn" onClick={onClose}>
              Stay signed in
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function Shell({ user, children }: { user: User; children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 2000 } } }),
  );
  const path = usePathname(),
    [leaving, setLeaving] = useState(false);
  return (
    <QueryClientProvider client={client}>
      <div className="app relative isolate min-h-screen overflow-x-clip pb-24">
        <Light />
        <header className="shell flex flex-wrap items-center justify-between gap-y-5 pt-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Link
            href="/app"
            aria-label="Parity, overview"
            className="inline-flex items-center gap-2.5 justify-self-start rounded-lg"
          >
            <svg
              viewBox="358 323 541 596"
              className="h-8 w-auto"
              fill="currentColor"
              fillRule="evenodd"
              aria-hidden
            >
              <path d={MARK} />
            </svg>
            <span className="text-[1.4rem] font-semibold tracking-tight">
              Parity
            </span>
          </Link>
          <nav aria-label="App" className="max-lg:order-last max-lg:w-full">
            <DomGlass shine className="mx-auto w-fit">
              <div className="relative">
                <Slide
                  on={path}
                  className="after:absolute after:inset-x-2.5 after:bottom-1 after:h-[2.5px] after:rounded-full after:bg-ink sm:after:inset-x-4"
                />
                <ul className="flex h-14 items-center px-2 sm:px-3">
                  {LINKS.map(({ href, label, Icon }) => {
                    const on =
                      href === "/app" ? path === href : path.startsWith(href);
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          aria-current={on ? "page" : undefined}
                          className="group flex h-11 items-center gap-2 px-2.5 text-[15px] font-medium sm:px-4"
                        >
                          <Icon className="size-5 transition-transform duration-200 group-hover:-translate-y-0.5 max-sm:hidden" />
                          {label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </DomGlass>
          </nav>
          <DomGlass shine tint className="justify-self-end">
            <div className="flex h-11 items-center gap-4 px-5 text-[15px]">
              {user.isGuest ? (
                <Link href="/sign-up" className="link font-medium">
                  Save your work
                </Link>
              ) : (
                <span className="max-w-40 truncate font-medium max-sm:hidden">
                  {user.name}
                </span>
              )}
              <button
                type="button"
                onClick={() => setLeaving(true)}
                className="link"
              >
                Sign out
              </button>
            </div>
          </DomGlass>
        </header>
        <main className="shell enter">{children}</main>
        <SignOut
          guest={user.isGuest}
          open={leaving}
          onClose={() => setLeaving(false)}
        />
        <Toasts />
      </div>
    </QueryClientProvider>
  );
}
