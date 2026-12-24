import type { Metadata } from "next";
import { Contracts } from "@/screens/Contracts";

export const metadata: Metadata = { title: "Contracts" };
export default function Page() {
  return <Contracts />;
}
