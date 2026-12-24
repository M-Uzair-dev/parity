import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { AuthExample } from "@/ui/AuthExample";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-svh p-3 sm:p-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex flex-col px-4 py-5 sm:px-10 lg:px-14">
        <Logo href="/" />
        <div className="m-auto w-full max-w-[25rem] py-12">{children}</div>
      </div>
      <AuthExample />
    </main>
  );
}
