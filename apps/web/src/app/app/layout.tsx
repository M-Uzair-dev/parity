import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { currentUser } from "@/lib/session";
import { Shell } from "@/ui/Shell";

export const metadata: Metadata = {
  title: { default: "Overview | Parity", template: "%s | Parity" },
  robots: { index: false },
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  return <Shell user={user}>{children}</Shell>;
}
