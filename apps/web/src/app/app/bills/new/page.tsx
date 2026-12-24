import type { Metadata } from "next";
import { NewBill } from "@/screens/NewBill";

export const metadata: Metadata = { title: "Add a bill" };
export default function Page() {
  return <NewBill />;
}
