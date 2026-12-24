import type { ReactNode } from "react";
import { AlertCircle, CheckCircle } from "@/components/icons";

export function Mistakes() {
  return (
    <section data-testid="mistakes" className="shell py-24 lg:py-36">
      <h2 className="text-heading max-w-[14em]">
        Small mistakes, repeated thousands of times.
      </h2>
      <div className="mt-12 grid gap-5 lg:mt-16 lg:grid-cols-12">
        <Scene
          wide
          tone="bg-[linear-gradient(135deg,#d9d2ff,#b9b0fb_55%,#a9c4ff)]"
          title="An old price"
          text="Storage was billed at $18.00 a pallet. The contract says $15.00."
        >
          <PriceTags />
        </Scene>
        <Scene
          tone="bg-[linear-gradient(160deg,#cdebff,#8fd2fd)]"
          title="A wrong quantity"
          text="Twelve cartons were billed. The order needed nine."
        >
          <Cartons />
        </Scene>
        <Scene
          tone="bg-[linear-gradient(150deg,#ffe6d2,#ffc49b)]"
          title="The same charge twice"
          text="One order was billed for packing on two different lines."
        >
          <Twice />
        </Scene>
        <Scene
          wide
          tone="bg-[linear-gradient(140deg,#e4ebf8,#c4d3f2)]"
          title="A fee nobody agreed to"
          text="A $45.00 account review fee appears nowhere in the contract."
        >
          <MissingFee />
        </Scene>
      </div>
    </section>
  );
}

/** Wide scenes put the words beside the drawing, narrow ones put them below it. */
function Scene({
  wide = false,
  tone,
  title,
  text,
  children,
}: {
  wide?: boolean;
  tone: string;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <article
      className={`flex flex-col overflow-hidden rounded-[28px] lg:h-[27rem] ${tone} ${wide ? "lg:col-span-7 lg:flex-row-reverse" : "lg:col-span-5"}`}
    >
      <div
        aria-hidden
        className="relative h-[18rem] min-w-0 shrink-0 lg:h-auto lg:flex-1 lg:shrink"
      >
        {children}
      </div>
      <div
        className={`p-7 lg:p-8 ${wide ? "lg:flex lg:w-[17.5rem] lg:flex-col lg:justify-end" : ""}`}
      >
        <h3 className="text-title">{title}</h3>
        <p className="mt-1.5 max-w-[30em]">{text}</p>
      </div>
    </article>
  );
}

function PriceTags() {
  const tag =
    "pearl absolute flex items-center gap-4 rounded-l-[80px] rounded-r-[20px] sm:gap-6";
  const hole = (
    <span className="size-5 shrink-0 rounded-full bg-[#a99ff6] shadow-[inset_0_2px_3px_rgb(23_18_43/0.4)]" />
  );
  return (
    <>
      <div
        className={`${tag} top-[11%] left-[7%] -rotate-6 py-5 pr-8 pl-5 sm:py-7 sm:pr-10 sm:pl-7`}
      >
        {hole}
        <p className="leading-none">
          <span className="text-soft">Agreed</span>
          <span className="mt-2 block text-[2.5rem] font-semibold tracking-tight text-match sm:text-[3.25rem]">
            $15.00
          </span>
        </p>
      </div>
      <div
        data-tone="over"
        className={`${tag} right-[6%] bottom-[10%] rotate-3 py-6 pr-9 pl-6 sm:py-8 sm:pr-12 sm:pl-8`}
      >
        {hole}
        <p className="leading-none">
          <span className="text-soft">Billed</span>
          <span className="mt-2 block text-[3rem] font-semibold tracking-tight text-over sm:text-[4.25rem]">
            $18.00
          </span>
        </p>
      </div>
    </>
  );
}

/** Twelve cartons, 3 wide, 2 deep and 2 high. The front three on top were billed but never needed. */
function Cartons() {
  const S = 46,
    dx = S * 0.866,
    dy = S * 0.5;
  const boxes = Array.from({ length: 12 }, (_, i) => ({
    i,
    a: i % 3,
    b: Math.floor(i / 3) % 2,
    level: Math.floor(i / 6),
  }));
  const backToFront = boxes.toSorted(
    (p, q) => p.level - q.level || p.a + p.b - (q.a + q.b),
  );
  return (
    <svg viewBox="-140 -110 300 270" className="absolute inset-0 size-full p-3">
      <path
        d={`M${-2.2 * dx} ${2 * dy + S * 0.55} L${dx} ${-dy + S * 0.55} L${3.3 * dx} ${2.6 * dy} L${dx * 1.1} ${5.4 * dy + 4}Z`}
        fill="#2b6fa8"
        opacity="0.2"
      />
      {backToFront.map(({ i, a, b, level }) => {
        const extra = level === 1 && b === 1;
        const x = (a - b) * dx,
          y = (a + b) * dy - level * S - (extra ? 13 : 0);
        const [top, left, right, tape] = extra
          ? ["#ffa3a3", "#ea545e", "#cc2431", "#ffcfcf"]
          : ["#fff4e0", "#efd0a0", "#d9b179", "#fffdf8"];
        return (
          <g
            key={i}
            data-carton={extra ? "extra" : "needed"}
            transform={`translate(${x} ${y})`}
            stroke="#fff"
            strokeOpacity="0.6"
            strokeWidth="0.9"
            strokeLinejoin="round"
          >
            <path d={`M0 ${-dy} L${dx} 0 L0 ${dy} L${-dx} 0Z`} fill={top} />
            <path
              d={`M${-dx} 0 L0 ${dy} V${dy + S} L${-dx} ${S}Z`}
              fill={left}
            />
            <path
              d={`M${dx} 0 L0 ${dy} V${dy + S} L${dx} ${S}Z`}
              fill={right}
            />
            <path
              d={`M${-dx * 0.58} ${-dy * 0.42} L${dx * 0.42} ${dy * 0.58} L${dx * 0.58} ${dy * 0.42} L${-dx * 0.42} ${-dy * 0.58}Z`}
              fill={tape}
              stroke="none"
            />
            <path
              d={`M${dx * 0.42} ${dy * 0.58} L${dx * 0.58} ${dy * 0.42} V${dy * 0.42 + S * 0.28} L${dx * 0.42} ${dy * 0.58 + S * 0.28}Z`}
              fill={tape}
              stroke="none"
              opacity="0.75"
            />
          </g>
        );
      })}
    </svg>
  );
}

function Twice() {
  const slip =
    "pearl absolute flex w-[21rem] max-w-[80%] items-center justify-between rounded-2xl px-6 py-5";
  const body = (
    <>
      <p className="leading-snug font-medium">
        Pick and pack, 2 items
        <br />
        <span className="text-sm font-normal text-soft">Order 10483</span>
      </p>
      <span className="amount text-[15px]">$2.90</span>
    </>
  );
  return (
    <>
      <div className={`${slip} top-[17%] left-[7%] -rotate-3`}>{body}</div>
      <div
        data-tone="over"
        className={`${slip} right-[8%] bottom-[14%] rotate-2`}
      >
        {body}
        <AlertCircle className="absolute -top-3 -right-3 size-8 text-over" />
      </div>
    </>
  );
}

function MissingFee() {
  const clauses = [
    "Pick and pack",
    "Pallet storage",
    "Return handling",
    "Inbound receiving",
  ];
  return (
    <>
      <div className="absolute inset-0 max-lg:overflow-hidden">
        <div className="absolute top-[10%] left-[6%] h-[30rem] w-[19rem] max-w-[76%] -rotate-3 rounded-sm bg-paper p-6 shadow-[0_30px_60px_-24px_rgb(40_60_120/0.5)] sm:p-7">
          <p className="text-lg font-semibold">Schedule of charges</p>
          <ul className="mt-3 text-[15px]">
            {clauses.map((c) => (
              <li
                key={c}
                className="flex items-center justify-between border-b border-line py-2"
              >
                {c}
                <CheckCircle className="size-4.5 text-match" />
              </li>
            ))}
            <li className="mt-2 h-9 rounded-md border-[1.5px] border-dashed border-[#c79a2d] bg-review-wash" />
          </ul>
        </div>
      </div>
      <div
        data-tone="review"
        className="pearl absolute right-[5%] bottom-[9%] rotate-3 rounded-2xl px-6 py-4 leading-tight"
      >
        <p className="font-semibold">Account review fee</p>
        <p className="mt-1 text-sm text-review">No contract basis</p>
        <p className="mt-2 text-3xl font-semibold tracking-tight">$45.00</p>
      </div>
    </>
  );
}
