'use client';

import { useEffect, useRef } from 'react';
import { Bars, Bolt, Shield } from '@/components/icons';
import { DomGlass } from '@/glass/DomGlass';

const LINKS = [
  { href: '#how', label: 'How it works', Icon: Bolt },
  { href: '#evidence', label: 'Evidence', Icon: Shield },
  { href: '#accuracy', label: 'Accuracy', Icon: Bars },
];

/**
 * Clear glass cannot carry a label over running text. So text marked data-dissolve melts away around the bar,
 * while colour and panel edges keep passing behind it and bend.
 */
function useDissolve(bar: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const near = new Set<HTMLElement>();
    let frame = 0;
    const update = () => {
      frame = 0;
      const b = bar.current?.getBoundingClientRect();
      if (!b) return;
      for (const el of near) {
        const r = el.getBoundingClientRect();
        const touching = r.bottom > b.top - 40 && r.top < b.bottom + 40 && r.right > b.left - 60 && r.left < b.right + 60;
        const mask = touching
          ? `radial-gradient(${b.width / 2 + 70}px ${b.height / 2 + 46}px at ${b.x + b.width / 2 - r.x}px ${b.y + b.height / 2 - r.y}px, transparent 0 62%, #000 100%)`
          : '';
        if (el.style.maskImage !== mask) el.style.maskImage = mask;
      }
    };
    const queue = () => { frame ||= requestAnimationFrame(update); };
    const watch = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) near.add(target as HTMLElement);
        else { near.delete(target as HTMLElement); (target as HTMLElement).style.maskImage = ''; }
      }
      update();
    }, { rootMargin: '-70% 0px 0px 0px' });
    document.querySelectorAll('[data-dissolve]').forEach(el => watch.observe(el));
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); removeEventListener('scroll', queue); removeEventListener('resize', queue); };
  }, [bar]);
}

export function Nav() {
  const bar = useRef<HTMLElement>(null);
  useDissolve(bar);
  return (
    <nav ref={bar} aria-label="Main" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
      <DomGlass>
        <ul className="flex h-15 items-center px-3 sm:px-4">
          {LINKS.map(({ href, label, Icon }) => (
            <li key={href}>
              <a href={href} className="flex h-11 items-center gap-2 rounded-full px-3 text-[15px] font-medium whitespace-nowrap sm:px-4.5"><Icon className="size-5 max-sm:hidden" />{label}</a>
            </li>
          ))}
        </ul>
      </DomGlass>
    </nav>
  );
}
