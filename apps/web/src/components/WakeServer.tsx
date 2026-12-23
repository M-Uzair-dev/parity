'use client';

import { useEffect } from 'react';

const SIGNS = ['pointermove', 'touchstart', 'keydown', 'scroll'];

/** Starts the sleeping server as soon as a real visitor moves, so it is often ready by the time they sign up. */
export function WakeServer() {
  useEffect(() => {
    const stop = new AbortController();
    const wake = () => { stop.abort(); void fetch('/api/health', { cache: 'no-store' }).catch(() => undefined); };
    for (const sign of SIGNS) addEventListener(sign, wake, { signal: stop.signal, passive: true });
    return () => stop.abort();
  }, []);
  return null;
}
