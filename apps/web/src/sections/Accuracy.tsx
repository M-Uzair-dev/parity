const AI = [
  "Reads the contract and finds each price",
  "Suggests what a label such as PCK-STD means",
  "Drafts emails and reads the replies",
];
const CODE = [
  "Confirms every quote really is in the contract",
  "Calculates every amount to the cent",
  "Checks the amounts in every email",
];
const HONEST = [
  [
    "Unclear clause",
    "It asks you what the wording means, and marks any finding that relies on your answer.",
  ],
  [
    "No contract basis",
    "It lists the fee for you to question. It never counts it as an overcharge.",
  ],
  [
    "Missing data",
    "It tells you which file it needs and leaves the line unchecked until then.",
  ],
] as const;

export function Accuracy() {
  return (
    <section id="accuracy" className="shell py-20 lg:py-28">
      <h2 className="text-heading">AI reads. Code does the maths.</h2>
      <div className="mt-12 grid overflow-hidden rounded-[28px] lg:mt-14 lg:grid-cols-2">
        <Half
          title="What AI does"
          items={AI}
          className="bg-[linear-gradient(160deg,#d6ceff,#bfb5fc)]"
        />
        <Half title="What code does" items={CODE} className="bg-paper" />
      </div>
      <div className="mt-20 grid gap-10 lg:grid-cols-[4fr_8fr] lg:gap-16">
        <h3 className="text-[clamp(1.75rem,2.6vw,2.25rem)] leading-tight font-medium tracking-tight text-balance">
          When Parity isn&rsquo;t sure, it says so.
        </h3>
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-3">
          {HONEST.map(([term, text]) => (
            <div key={term}>
              <dt className="font-semibold">{term}</dt>
              <dd className="mt-2 text-soft">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Half({
  title,
  items,
  className,
}: {
  title: string;
  items: string[];
  className: string;
}) {
  return (
    <div className={`p-8 sm:p-10 lg:p-12 ${className}`}>
      <div>
        <h3 className="text-lg opacity-80">{title}</h3>
        <ul className="text-title mt-8 space-y-6 lg:mt-14">
          {items.map((i) => (
            <li key={i} className="text-balance">
              {i}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
