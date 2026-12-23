const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
let asked: Promise<boolean> | null = null, answered = 0;

/** The free server sleeps when nobody uses it and needs up to a minute to start. Resolves once it answers, or to false after three minutes. */
export function serverAwake(): Promise<boolean> {
  if (answered && Date.now() - answered > 600_000) { asked = null; answered = 0; }
  return (asked ??= (async () => {
    for (const end = Date.now() + 180_000; Date.now() < end; await pause(2000)) {
      try { if ((await fetch('/api/health', { cache: 'no-store' })).status < 500) { answered = Date.now(); return true; } } catch { /* not up yet */ }
    }
    asked = null;
    return false;
  })());
}
