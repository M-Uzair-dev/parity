'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatMoney } from '@parity/pricing';
import { Logo } from '@/components/Logo';
import { ArrowDown } from '@/components/icons';
import { GlassScene, type Painter, type Scene, type SceneHandle } from '@/glass/GlassScene';
import { PRESETS } from '@/glass/optics';
import { spring } from '@/glass/spring';
import { LENS_ROWS, ROWS, lensPosition, paintHero, paintLight } from './hero-paint';

const STORAGE = 1;

export function Hero() {
  const scene = useRef<SceneHandle>(null);
  const [row, setRow] = useState(STORAGE);
  const active = useRef(STORAGE);
  const wake = useRef<() => void>(() => {});
  const shift = useRef(0);

  const paint = useCallback<Painter>((ctx, s, revealed) => paintHero(ctx, s, active.current, revealed), []);
  const layout = useRef<Scene | null>(null);
  const onLayout = useCallback((s: Scene) => { layout.current = s; wake.current(); }, []);

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer = 0;
    const goal = () => {
      const box = layout.current?.rect('invoice');
      if (!box) return null;
      const spot = lensPosition(box, active.current);
      return { ...spot, x: spot.x + shift.current };
    };
    const lens = spring(goal, at => {
      const radius = goal()?.radius ?? 0;
      const stretch = Math.min(Math.hypot(at.vx, at.vy) / 90, 0.14) * (Math.abs(at.vy) > Math.abs(at.vx) ? 0.6 : -0.6);
      scene.current?.setBody('lens', {
        ...PRESETS.lens, x: at.x, y: at.y, radius: radius * (1 - Math.abs(stretch)), bezel: radius, height: radius * 0.6,
        halfWidth: radius * (1 - stretch), halfHeight: radius * (1 + stretch),
      });
    }, { damping: 0.62 });
    wake.current = () => {
      const to = goal();
      if (!to) { scene.current?.setBody('lens', null); return; }
      if (still) { lens.jump(to); return; }
      if (lens.started()) { if (!timer) lens.wake(); return; }
      lens.jump({ x: to.x, y: -to.radius });
      timer = window.setTimeout(() => { timer = 0; lens.wake(); }, 700);
    };
    wake.current();
    return () => { clearTimeout(timer); lens.stop(); wake.current = () => {}; };
  }, []);

  const read = (next: number) => {
    const clamped = Math.min(Math.max(next, 0), LENS_ROWS - 1);
    if (clamped === active.current) return;
    active.current = clamped;
    setRow(clamped);
    scene.current?.repaint();
    wake.current();
  };
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const box = layout.current?.rect('invoice');
    if (!box) return;
    const area = e.currentTarget.getBoundingClientRect();
    const first = lensPosition(box, 0).y, step = lensPosition(box, 1).y - first;
    const y = box.y + (e.clientY - area.top);
    if (e.pointerType === 'mouse') { shift.current = ((e.clientX - area.left) / area.width - 0.5) * 24; wake.current(); }
    read(Math.round((y - first) / step));
  };
  const onKey = (e: KeyboardEvent) => {
    const next = { ArrowDown: row + 1, ArrowRight: row + 1, ArrowUp: row - 1, ArrowLeft: row - 1, Home: 0, End: LENS_ROWS - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    read(next);
  };

  const current = ROWS[row]!;

  return (
    <GlassScene ref={scene} paint={paint} paintPlain={paintLight} hasReveal onLayout={onLayout} aria-label="Introduction" className="overflow-hidden pb-36 lg:min-h-[max(42rem,min(100svh,60rem))] lg:pb-0" fallback={<BillTable />}>
      <div className="shell">
        <header className="flex items-center justify-between pt-8"><Logo /><a href="/sign-in" className="rounded-sm py-2 font-medium underline decoration-ink/25 underline-offset-[6px] transition-colors hover:decoration-ink">Sign in</a></header>
        <div className="grid items-center gap-14 pt-16 lg:min-h-[calc(max(42rem,min(100svh,60rem))-13rem)] lg:grid-cols-[6fr_7fr] lg:gap-12 lg:pt-0">
          <div data-dissolve>
            <h1 className="text-display">Your bills, <br className="max-lg:hidden" />checked against <br className="max-lg:hidden" />what you agreed.</h1>
            <p className="text-lead mt-7 max-w-[24em] text-[#3f395c]">Parity compares your warehouse bill with your contract and finds what you were overcharged.</p>
            <div className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-5">
              <a data-glass-control href="#evidence" className="inline-flex h-15 items-center gap-3 rounded-full px-8 font-medium">Check a sample bill <ArrowDown className="size-4.5" /></a>
              <a href="#how" className="rounded-sm py-2 font-medium underline decoration-ink/25 underline-offset-[6px] transition-colors hover:decoration-ink">See how it works</a>
            </div>
          </div>
          <div data-anchor="invoice" data-testid="lens-area" onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => { shift.current = 0; wake.current(); }}
            className="mx-auto aspect-[340/522] w-full max-w-[25rem] touch-pan-y sm:aspect-[580/522] sm:max-w-[38rem] lg:mr-0">
            <div role="slider" tabIndex={0} aria-label="Move the lens over the bill" aria-orientation="vertical" aria-valuemin={1} aria-valuemax={LENS_ROWS} aria-valuenow={row + 1}
              aria-valuetext={`${current.line.label}. Billed ${formatMoney(current.line.billedTotal)}, agreed ${current.agreedText}`} onKeyDown={onKey} className="size-full rounded-[28px]" />
          </div>
        </div>
      </div>
    </GlassScene>
  );
}

/** The same bill as real content: read by screen readers, and shown when the glass cannot run. */
function BillTable() {
  return (
    <div data-dissolve data-testid="bill-fallback" className="shell pb-32">
      <table className="w-full max-w-2xl rounded-2xl bg-paper text-left">
        <caption className="p-4 text-left font-medium">Sample bill, invoice 20931</caption>
        <thead><tr><th className="p-3">Charge</th><th className="p-3">Billed</th><th className="p-3">Agreed</th></tr></thead>
        <tbody>{ROWS.map(r => <tr key={r.line.lineId}><td className="p-3">{r.line.label}</td><td className="amount p-3">{formatMoney(r.line.billedTotal)}</td><td className="amount p-3">{r.agreedText}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
