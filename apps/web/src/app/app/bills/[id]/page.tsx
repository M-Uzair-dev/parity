import type { Metadata } from "next";
import { Bill } from "@/screens/Bill";

export const metadata: Metadata = { title: "Bill" };
export default function Page() {
  return <Bill />;
}
