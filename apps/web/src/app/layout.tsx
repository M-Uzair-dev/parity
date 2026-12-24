import type { Metadata, Viewport } from "next";
import { Host_Grotesk, Martian_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { DESCRIPTION, SITE, TITLE } from "@/lib/site";
import "./globals.css";

const grotesk = Host_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
});
const print = Martian_Mono({ subsets: ["latin"], variable: "--font-print" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: TITLE, template: "%s | Parity" },
  description: DESCRIPTION,
  applicationName: "Parity",
  authors: [{ name: "Uzair Manan", url: "https://github.com/M-Uzair-dev" }],
  creator: "Uzair Manan",
  keywords: [
    "3PL invoice audit",
    "warehouse bill checker",
    "fulfilment overcharges",
    "3PL contract",
    "invoice dispute email",
  ],
  openGraph: { type: "website", siteName: "Parity", locale: "en_US" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#f1f5f8" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      data-scroll-behavior="smooth"
      lang="en"
      className={`${grotesk.variable} ${print.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
