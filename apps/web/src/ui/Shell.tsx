'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { FileText, Home, Mail, Receipt } from '@/components/icons';
import { MARK } from '@/components/Logo';
import { DomGlass } from '@/glass/DomGlass';
import { api, type User } from '@/lib/api';

const LINKS = [
  { href: '/app', label: 'Overview', Icon: Home },
  { href: '/app/contracts', label: 'Contracts', Icon: FileText },
  { href: '/app/bills', label: 'Bills', Icon: Receipt },
  { href: '/app/disputes', label: 'Disputes', Icon: Mail },
];

/** A soft glow that stays still while the page moves, and one gentle curve behind the top bar for its glass to bend. */
const Light = () => (
  <>
    <div aria-hidden className="fixed inset-0 -z-20 bg-[#eff3fa] bg-[radial-gradient(60rem_36rem_at_16%_-4%,#cfc8ff,transparent_72%),radial-gradient(62rem_38rem_at_90%_0%,#ace0fe,transparent_72%),radial-gradient(56rem_40rem_at_0%_86%,#cdeafd,transparent_72%),radial-gradient(58rem_42rem_at_100%_96%,#ddd8ff,transparent_72%)]" />
    <svg aria-hidden viewBox="0 0 1440 300" preserveAspectRatio="none" className="absolute inset-x-0 top-0 -z-10 h-72 w-full mask-[linear-gradient(#000_35%,transparent)]"><path d="M0 74C260 14 520 6 790 52s430 58 650-22v270H0z" fill="#fff" opacity=".45" /></svg>
  </>
);

export function Shell({ user, children }: { user: User; children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 2000 } } }));
  const path = usePathname();
  const leave = async () => { await api('POST', '/auth/sign-out'); location.assign('/'); };
  return (
    <QueryClientProvider client={client}>
      <div className="relative isolate min-h-screen overflow-x-clip pb-24">
        <Light />
        <header className="shell flex flex-wrap items-center justify-between gap-y-5 pt-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Link href="/app" aria-label="Parity, overview" className="inline-flex items-center gap-2.5 justify-self-start rounded-lg"><svg viewBox="358 323 541 596" className="h-8 w-auto" fill="currentColor" fillRule="evenodd" aria-hidden><path d={MARK} /></svg><span className="text-[1.4rem] font-semibold tracking-tight">Parity</span></Link>
          <nav aria-label="App" className="max-lg:order-last max-lg:w-full">
            <DomGlass shine className="mx-auto w-fit">
              <ul className="flex h-14 items-center px-2 sm:px-3">
                {LINKS.map(({ href, label, Icon }) => {
                  const on = href === '/app' ? path === href : path.startsWith(href);
                  return <li key={href}><Link href={href} aria-current={on ? 'page' : undefined} className="relative flex h-11 items-center gap-2 px-2.5 text-[15px] font-medium after:absolute after:inset-x-2.5 after:bottom-1 after:h-[2.5px] after:rounded-full after:bg-ink after:opacity-0 aria-[current]:after:opacity-100 sm:px-4 sm:after:inset-x-4"><Icon className="size-5 max-sm:hidden" />{label}</Link></li>;
                })}
              </ul>
            </DomGlass>
          </nav>
          <DomGlass shine tint className="justify-self-end"><div className="flex h-11 items-center gap-4 px-5 text-[15px]">
            {user.isGuest ? <Link href="/sign-up" className="link font-medium">Save your work</Link> : <span className="max-w-40 truncate font-medium max-sm:hidden">{user.name}</span>}
            <button type="button" onClick={leave} className="link">Sign out</button>
          </div></DomGlass>
        </header>
        <main className="shell">{children}</main>
      </div>
    </QueryClientProvider>
  );
}
