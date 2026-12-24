import type { Metadata } from "next";
import { Disputes } from "@/screens/Disputes";

export const metadata: Metadata = { title: "Disputes" };
export default function Page() {
  return <Disputes />;
}
