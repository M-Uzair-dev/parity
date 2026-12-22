import type { Metadata, Viewport } from 'next';
import { Host_Grotesk, Martian_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const grotesk = Host_Grotesk({ subsets: ['latin'], variable: '--font-grotesk' });
const print = Martian_Mono({ subsets: ['latin'], variable: '--font-print' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3100'),
  title: 'Parity: your bills, checked against what you agreed',
  description: 'Parity compares every line of your warehouse bill with your contract, shows the clause behind each overcharge and writes the dispute email.',
};
export const viewport: Viewport = { themeColor: '#f1f5f8' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html data-scroll-behavior="smooth" lang="en" className={`${grotesk.variable} ${print.variable}`}>
      <body>{children}</body>
    </html>
  );
}
