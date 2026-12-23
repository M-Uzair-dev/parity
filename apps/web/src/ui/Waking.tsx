'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { serverAwake } from '@/lib/server';
import { Working } from './kit';

/** Shown in place of the app while the server starts. The page then opens by itself. */
export function Waking() {
  const router = useRouter(), [down, setDown] = useState(false);
  useEffect(() => {
    let left = false;
    void (async () => {
      while (!left) {
        if (!(await serverAwake())) return void (left || setDown(true));
        if (!left) router.refresh();
        await new Promise(done => setTimeout(done, 4000));
      }
    })();
    return () => { left = true; };
  }, [router]);
  return (
    <main className="app grid min-h-svh place-items-center bg-[#e9eefb] p-4"><div className="w-full max-w-xl">
      {down
        ? <div role="alert" className="panel p-8 sm:p-12"><h1 className="text-title">The server did not start</h1><p className="mt-2 text-soft">Something is wrong on our side. Your work is safe. Please try again in a few minutes.</p><button type="button" className="btn btn-ink mt-7" onClick={() => location.reload()}>Try again</button></div>
        : <Working title="The server is waking up">Parity runs on a free server that sleeps when nobody is using it. Starting it takes about a minute, and then this page opens by itself.</Working>}
    </div></main>
  );
}
