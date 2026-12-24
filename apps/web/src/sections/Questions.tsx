import { Plus } from "@/components/icons";

const QUESTIONS = [
  [
    "Does AI calculate the amounts?",
    "No. AI reads the contract and drafts the emails. Ordinary code does every calculation, and you can see the working behind each one.",
  ],
  [
    "What if a clause is unclear?",
    "Parity asks you once, saves your answer for later bills and marks any finding that depends on it.",
  ],
  [
    "Does Parity email my warehouse?",
    "No. It writes the email and tells you what to attach. You send it from your own inbox.",
  ],
  [
    "Which files do I need?",
    "Your contract as a PDF with selectable text, and the bill as an Excel or CSV file. Add your order export to catch wrong quantities as well as wrong prices.",
  ],
] as const;

export function Questions() {
  return (
    <section
      id="questions"
      className="shell grid gap-10 py-20 lg:grid-cols-[4fr_8fr] lg:gap-16 lg:py-28"
    >
      <h2 className="text-heading">Questions</h2>
      <div className="border-t border-[#cfd6e4]">
        {QUESTIONS.map(([q, a]) => (
          <details key={q} className="group border-b border-[#cfd6e4]">
            <summary className="text-title flex cursor-pointer list-none items-center justify-between gap-6 py-6 [&::-webkit-details-marker]:hidden">
              {q}
              <Plus className="size-6 shrink-0 transition-transform duration-300 group-open:rotate-45" />
            </summary>
            <p className="max-w-[38em] pb-7 text-soft">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
