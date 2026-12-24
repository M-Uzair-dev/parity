import type { Metadata } from "next";
import { Contract } from "@/screens/Contract";

export const metadata: Metadata = { title: "Contract" };
export default function Page() {
  return <Contract />;
}
