import type { Metadata } from "next";
import { NewContract } from "@/screens/NewContract";

export const metadata: Metadata = { title: "Add a contract" };
export default function Page() {
  return <NewContract />;
}
