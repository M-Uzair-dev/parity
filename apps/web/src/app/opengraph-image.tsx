import { ImageResponse } from "next/og";
import { MARK } from "@/components/Logo";
import { SAMPLE_RULES } from "@/content/sample-bill";
import { TITLE } from "@/lib/site";
import { formatMoney } from "@/pricing";
import { ROWS } from "@/sections/hero-paint";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${TITLE}. Agreed $630.00, billed $756.00, you get back $126.00.`;

const { line, finding } = ROWS.find((r) => r.line.charge === "storage")!,
  page = SAMPLE_RULES.find((r) => r.charge === "storage")!.page;
const CARDS = [
  {
    title: "You agreed",
    detail: `Contract, page ${page}`,
    amount: finding!.expectedAmount!,
    colour: "#17122b",
  },
  {
    title: "They billed",
    detail: `${line.billedQuantity} pallets`,
    amount: line.billedTotal,
    colour: "#c81e2c",
  },
  {
    title: "You get back",
    detail: "Email ready to send",
    amount: finding!.difference!,
    colour: "#1a7f4b",
  },
];

/** The site's own typeface. Without it the picture is still made, in the standard one. */
async function font(weight: 500 | 600) {
  try {
    const css = await (
      await fetch(
        `https://fonts.googleapis.com/css2?family=Host+Grotesk:wght@${weight}`,
      )
    ).text();
    const url =
      /src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('(?:truetype|opentype)'\)/.exec(
        css,
      )?.[1];
    return url
      ? [
          {
            name: "Host Grotesk",
            weight,
            data: await (await fetch(url)).arrayBuffer(),
          },
        ]
      : [];
  } catch {
    return [];
  }
}

export default async function OpenGraphImage() {
  const fonts = (await Promise.all([font(500), font(600)])).flat();
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 64px 0 72px",
        color: "#17122b",
        fontFamily: "Host Grotesk",
        fontWeight: 500,
        backgroundColor: "#e9eefb",
        backgroundImage:
          "radial-gradient(circle at 8% 0%, #cbc2ff, rgba(203,194,255,0) 55%), radial-gradient(circle at 100% 30%, #a3dcfe, rgba(163,220,254,0) 55%), radial-gradient(circle at 45% 112%, #ffd2b0, rgba(255,210,176,0) 45%)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            fontSize: 42,
            fontWeight: 600,
            letterSpacing: -1,
          }}
        >
          <svg
            viewBox="358 323 541 596"
            width="52"
            height="57"
            fill="#17122b"
            fillRule="evenodd"
            style={{ marginRight: 18 }}
          >
            <path d={MARK} />
          </svg>
          Parity
        </div>
        <div
          style={{
            marginTop: 52,
            fontSize: 72,
            lineHeight: 1.05,
            letterSpacing: -3,
          }}
        >
          Your bills, checked against what you agreed.
        </div>
        <div
          style={{
            marginTop: 30,
            fontSize: 29,
            lineHeight: 1.35,
            color: "#3f395c",
          }}
        >
          Finds what your warehouse overcharged, shows the clause and writes the
          email.
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", width: 440 }}>
        {CARDS.map(({ title, detail, amount, colour }, i) => (
          <div
            key={title}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginTop: i ? 20 : 0,
              padding: "28px 30px",
              borderRadius: 30,
              border: "2px solid #fff",
              backgroundImage:
                "linear-gradient(120deg, rgba(255,255,255,0.95), rgba(255,255,255,0.6))",
              boxShadow: "0 22px 44px -18px rgba(80,80,160,0.35)",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 28 }}>{title}</div>
              <div style={{ marginTop: 4, fontSize: 20, color: "#3f395c" }}>
                {detail}
              </div>
            </div>
            <div
              style={{
                fontSize: 46,
                fontWeight: 600,
                letterSpacing: -1.8,
                color: colour,
              }}
            >
              {formatMoney(amount)}
            </div>
          </div>
        ))}
      </div>
    </div>,
    { ...size, ...(fonts.length && { fonts }) },
  );
}
