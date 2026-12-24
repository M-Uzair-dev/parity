import type { Metadata } from "next";
import { DisputeDesk } from "@/screens/DisputeDesk";

export const metadata: Metadata = { title: "Dispute" };
export default function Page() {
  return <DisputeDesk />;
}
