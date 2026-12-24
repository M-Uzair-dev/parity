import { Bench } from "./Bench";

export const metadata = { title: "Glass test bench", robots: { index: false } };

export default async function Lab({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  return <Bench name={(await searchParams).case ?? "grid"} />;
}
