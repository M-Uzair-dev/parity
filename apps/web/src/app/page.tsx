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
    </>
  );
}
