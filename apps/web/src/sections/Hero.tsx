'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatMoney } from '@parity/pricing';
import { Logo } from '@/components/Logo';
import { ArrowDown, CheckCircle, FileText, Search, Spark } from '@/components/icons';
import { GlassScene, type Painter, type Scene, type SceneHandle } from '@/glass/GlassScene';
import { PRESETS } from '@/glass/optics';
import { spring } from '@/glass/spring';
import { LENS_ROWS, ROWS, SAMPLE_AUDIT, lensPosition, paintHero, paintLight, type Row } from './hero-paint';

const STORAGE = 1;

const verdict = (row: Row) => {
  if (row.status === 'match') return { amount: 'Matches the contract', text: `${row.agreedText} is the agreed price.`, proof: 'Contract clause found' };
  if (row.status === 'review') return { amount: 'Needs review', text: 'The contract never mentions this fee.', proof: 'No clause found' };
  const amount = `+${formatMoney(row.finding!.difference!)}`;
  return { amount, text: 'Billed rate is higher than the contract rate.', proof: 'Contract clause found' };
};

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
    });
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
    const y = box.y + (e.clientY - area.top) + ((e.clientX - area.left) / area.width) * box.width * 0.079;
    if (e.pointerType === 'mouse') { shift.current = ((e.clientX - area.left) / area.width) * 22; wake.current(); }
    read(Math.round((y - first) / step));
  };
  const onKey = (e: KeyboardEvent) => {
    const next = { ArrowDown: row + 1, ArrowRight: row + 1, ArrowUp: row - 1, ArrowLeft: row - 1, Home: 0, End: LENS_ROWS - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    read(next);
  };

  const current = ROWS[row]!, say = verdict(current);
  const overs = ROWS.filter(r => r.status === 'over').length;

  return (
    <GlassScene ref={scene} paint={paint} paintPlain={paintLight} hasReveal onLayout={onLayout} aria-label="Introduction"
      className="overflow-hidden pb-40 lg:h-[max(47rem,min(100svh,62rem))] lg:pb-0"
      fallback={<BillTable />}>
      <header className="px-[clamp(1.25rem,4.4vw,4rem)] pt-7"><Logo className="h-11 w-auto" /></header>

      <div data-dissolve className="px-[clamp(1.25rem,4.4vw,4rem)] pt-14 lg:absolute lg:top-[24%] lg:w-[41%] lg:pt-0">
        <h1 className="text-display">Your bills, checked against what you agreed.</h1>
        <p className="text-lead mt-6 max-w-[27em] text-[#3f395c]">Upload your warehouse contract and your bill. Parity finds the charges that don&rsquo;t belong.</p>
        <a data-glass-control href="#evidence" className="mt-8 inline-flex h-15 items-center gap-3 rounded-full px-8 font-medium">
          Check a sample bill <ArrowDown className="size-4.5" />
        </a>
        <p className="mt-5 text-sm text-[#3f395c]">Two files to start: your contract and your bill.</p>
      </div>

      <div className="@container relative mx-auto mt-14 w-full max-w-[40rem] px-3 lg:absolute lg:top-[5.5%] lg:right-[2.2%] lg:mt-0 lg:w-[65.5%] lg:max-w-none lg:px-0">
        <div className="relative flex flex-col items-center lg:block lg:aspect-[950/610]">
          <Card anchor="contract" tilt={-3.5} delay={0.25} className="z-10 mb-3 flex w-[19rem] items-center gap-3 self-start p-3 lg:absolute lg:top-[1%] lg:left-0 lg:w-[31.5%] lg:p-[1.5cqw]">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#bcd7fd] text-[#2467d6]"><FileText className="size-5.5" /></span>
            <span className="min-w-0 flex-1 leading-tight"><b className="font-semibold">Contract matched</b><br /><span className="text-sm text-soft">Pricing clause on page 4</span></span>
            <CheckCircle className="size-6 shrink-0 text-match" />
          </Card>

          <Card anchor="checking" tilt={5} delay={0.5} className="z-10 hidden items-center gap-3 lg:absolute lg:top-[2%] lg:right-[3%] lg:flex lg:w-[30%] lg:p-[1.5cqw]">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#9478f5] text-white"><Search className="size-5" /></span>
            <span className="min-w-0 flex-1 leading-tight"><b className="font-semibold">Charges checked</b><br /><span className="text-sm text-soft">8 of 8 billed lines</span></span>
            <span aria-hidden className="checking-dots flex gap-1.5"><i /><i /><i /></span>
          </Card>

          <div data-anchor="invoice" data-testid="lens-area" onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => { shift.current = 0; wake.current(); }}
            className="aspect-[330/500] w-[94%] touch-pan-y sm:aspect-[440/508] lg:absolute lg:top-[13%] lg:left-[18%] lg:w-[48%]">
            <div role="slider" tabIndex={0} aria-label="Move the lens over the bill" aria-orientation="vertical" aria-valuemin={1} aria-valuemax={LENS_ROWS} aria-valuenow={row + 1}
              aria-valuetext={`${current.line.label}. Billed ${formatMoney(current.line.billedTotal)}, agreed ${current.agreedText}`}
              onKeyDown={onKey} className="size-full -rotate-[4.5deg] rounded-[20px]" />
          </div>

          <Card anchor="finding" testId="hero-finding" tilt={0} delay={1.5} tone={current.status} className="z-10 -mt-24 w-[88%] max-w-[23rem] p-5 lg:absolute lg:top-[72.5%] lg:left-[14%] lg:mt-0 lg:w-[37%] lg:max-w-none lg:p-[1.9cqw]">
            <div className="flex gap-4" aria-live="polite">
              <Spark className="mt-0.5 size-6 shrink-0" />
              <div className="leading-snug">
                <p className="text-sm font-semibold">{current.line.label}</p>
                <p className={`font-semibold tracking-tight ${current.status === 'over' ? 'text-[2rem] leading-10 text-over' : 'text-2xl leading-10'} ${current.status === 'match' ? 'text-match' : ''}`}>{say.amount}</p>
                <p className="text-sm">{say.text}</p>
                <p className="mt-2 flex items-center gap-2 text-sm font-medium text-match"><CheckCircle className="size-4.5" />{say.proof}</p>
              </div>
            </div>
          </Card>

          <Card anchor="total" testId="hero-total" tilt={-2} delay={0.9} className="z-10 mt-6 w-[88%] max-w-[23rem] p-5 lg:absolute lg:top-[26%] lg:right-0 lg:mt-0 lg:w-[30.5%] lg:max-w-none lg:p-[2cqw]">
            <p className="text-sm font-medium text-soft">Overcharged on this bill</p>
            <p className="mt-1 text-[clamp(2rem,4.6cqw,2.75rem)] leading-none font-semibold tracking-tight">{formatMoney(SAMPLE_AUDIT.overcharged)}</p>
            <div aria-hidden className="mt-4 flex gap-1.5">{ROWS.map(r => <span key={r.line.lineId} className={`h-6 flex-1 rounded-[3px] ${{ over: 'bg-over', match: 'bg-[#c9d3ea]', review: 'bg-amber' }[r.status]}`} />)}</div>
            <p className="mt-3 text-sm text-soft">Found on {overs} of {ROWS.length} lines. Sample bill.</p>
          </Card>

          <p data-dissolve className="text-title mt-12 max-w-[13em] text-center lg:absolute lg:top-[70%] lg:right-[1%] lg:mt-0 lg:w-[28%] lg:text-left">Find the money your warehouse owes you.</p>
        </div>
      </div>
    </GlassScene>
  );
}

function Card({ anchor, testId, tilt, delay, tone, className, children }: { anchor: string; testId?: string; tilt: number; delay: number; tone?: Row['status']; className: string; children: React.ReactNode }) {
  return (
    <div data-dissolve data-anchor={anchor} data-testid={testId} data-tone={tone} className={`pearl rise rounded-[20px] ${className}`} style={{ '--tilt': `${tilt}deg`, animationDelay: `${delay}s` } as React.CSSProperties}>
      {children}
    </div>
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
