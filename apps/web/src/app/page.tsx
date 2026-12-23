import type { Metadata } from 'next';
import { WakeServer } from '@/components/WakeServer';
import { Accuracy } from '@/sections/Accuracy';
import { Closing } from '@/sections/Closing';
import { Dispute } from '@/sections/Dispute';
import { Evidence } from '@/sections/Evidence';
import { Hero } from '@/sections/Hero';
import { HowItWorks } from '@/sections/HowItWorks';
import { Mistakes } from '@/sections/Mistakes';
import { Nav } from '@/sections/Nav';
import { Questions } from '@/sections/Questions';
import { DESCRIPTION, SITE } from '@/lib/site';

export const metadata: Metadata = { alternates: { canonical: '/' }, openGraph: { type: 'website', siteName: 'Parity', locale: 'en_US', url: '/' } };

/** Tells search engines what this is. */
const ABOUT = {
  '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Parity', url: SITE, description: DESCRIPTION, image: `${SITE}/opengraph-image`,
  applicationCategory: 'BusinessApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@type': 'Person', name: 'Uzair Manan', url: 'https://github.com/M-Uzair-dev' },
};

export default function Page() {
  return (
    <>
      <main id="top">
        <Hero />
        <Mistakes />
        <HowItWorks />
        <Evidence />
        <Dispute />
        <Accuracy />
        <Questions />
        <Closing />
      </main>
      <Nav />
      <WakeServer />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ABOUT) }} />
    </>
  );
}
