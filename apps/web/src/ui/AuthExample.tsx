import { formatMoney } from "@/pricing";
import { CheckCircle, FileText, Receipt } from "@/components/icons";
import { SAMPLE_RULES } from "@/content/sample-bill";
import { ROWS } from "@/sections/hero-paint";
import { Glass } from "./kit";

const { line, finding } = ROWS.find((r) => r.line.charge === "storage")!,
  rule = SAMPLE_RULES.find((r) => r.charge === "storage")!;
const pallets = line.billedQuantity,
  each = (total: number) =>
    `${pallets} pallets at ${formatMoney(total / pallets)}`;

/** Beside the form on wide screens: what Parity does, shown with one line of the sample bill. */
export function AuthExample() {
  const steps = [
    {
      Icon: FileText,
      title: "You agreed",
      detail: each(finding!.expectedAmount!),
      source: `Contract, page ${rule.page}`,
      amount: finding!.expectedAmount!,
      colour: "",
    },
    {
      Icon: Receipt,
      title: "They billed",
      detail: each(line.billedTotal),
      source: "Invoice 20931",
      amount: line.billedTotal,
      colour: "text-over",
    },
    {
      Icon: CheckCircle,
      title: "You get back",
      detail: "The dispute email is written for you",
      source: "Credit on your next bill",
      amount: finding!.difference!,
      colour: "text-match",
    },
  ];
  return (
    <section
      aria-labelledby="example"
      className="app relative isolate grid content-center overflow-hidden rounded-[32px] bg-[#e9eefb] bg-[radial-gradient(38rem_30rem_at_12%_0%,#cbc2ff,transparent_72%),radial-gradient(40rem_34rem_at_100%_34%,#a3dcfe,transparent_72%),radial-gradient(34rem_24rem_at_40%_104%,#ffd2b0,transparent_70%)] p-10 max-lg:hidden xl:p-16"
    >
      <div className="enter mx-auto w-full max-w-[34rem]">
        <h2
          id="example"
          className="text-[clamp(2rem,2.7vw,2.75rem)] leading-[1.08] font-medium tracking-[-0.035em]"
        >
          {pallets} pallets, billed at the wrong price.
        </h2>
        <p className="mt-3 max-w-[28em] text-[#3f395c]">
          Nobody checks a bill with hundreds of lines by hand. Parity checks
          every one.
        </p>
        <ol className="enter mt-9 grid gap-4 [--after:160ms]">
          {steps.map(({ Icon, title, detail, source, amount, colour }) => (
            <li key={title}>
              <Glass
                still
                radius={24}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 px-5 py-5 xl:px-6"
              >
                <span className="grid size-11 place-items-center rounded-full bg-white/80">
                  <Icon className={`size-5.5 ${colour}`} />
                </span>
                <span className="min-w-0">
                  <span className="block text-lg leading-snug font-medium">
                    {title}
                  </span>
                  <span className="block text-[15px] text-[#3f395c]">
                    {detail}
                  </span>
                  <span className="block text-[15px] text-[#3f395c]">
                    {source}
                  </span>
                </span>
                <span
                  className={`text-[clamp(1.5rem,2vw,2rem)] font-semibold tracking-[-0.035em] tabular-nums ${colour}`}
                >
                  {formatMoney(amount)}
                </span>
              </Glass>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-[15px] text-[#3f395c]">
          From the sample bill. Continue as a guest to try it yourself.
        </p>
      </div>
    </section>
  );
}
