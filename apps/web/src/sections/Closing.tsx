'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowDown } from '@/components/icons';
import { GlassScene, type Painter, type Scene, type SceneHandle } from '@/glass/GlassScene';
import { PRESETS } from '@/glass/optics';
import { spring } from '@/glass/spring';

/** Resting drops: centre as a share of the word box, radius as a share of its height. */
const DROPS = [[0.13, 0.3, 0.2], [0.47, 0.66, 0.15], [0.565, 0.6, 0.08], [0.93, 0.76, 0.18]] as const;
const FREE = [0.7, 0.34, 0.25] as const;

const paintLight = (ctx: CanvasRenderingContext2D, { width: W, height: H }: Pick<Scene, 'width' | 'height'>) => {
  ctx.fillStyle = '#e4ebfd';
  ctx.fillRect(0, 0, W, H);
  const R = Math.max(W, H);
  for (const [x, y, r, rgb] of [[0.05, 0.35, 0.6, '190,178,255'], [0.55, 0.45, 0.5, '140,212,255'], [0.95, 0.95, 0.5, '255,196,152']] as const) {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * R);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.5, `rgba(${rgb},.45)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const fade = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  fade.addColorStop(0, '#f1f5f8');
  fade.addColorStop(1, 'rgba(241,245,248,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H * 0.3);
};

const paint: Painter = (ctx, scene) => {
  paintLight(ctx, scene);
  const word = scene.rect('word');
  if (!word) return;
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-grotesk');
  ctx.fillStyle = '#17122b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '0px';
  ctx.font = `600 100px ${family}`;
  const m = ctx.measureText('Parity');
  const size = (100 * word.width) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  ctx.font = `600 ${size}px ${family}`;
  const n = ctx.measureText('Parity');
  ctx.fillText('Parity', word.x + word.width / 2 + (n.actualBoundingBoxLeft - n.actualBoundingBoxRight) / 2, word.y + n.actualBoundingBoxAscent);
};

export function Closing() {
  const scene = useRef<SceneHandle>(null);
  const layout = useRef<Scene | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const wake = useRef<() => void>(() => {});
  const [moving, setMoving] = useState(false);

  const onLayout = useCallback((s: Scene) => {
    layout.current = s;
    const w = s.rect('word');
    if (!w) return;
    DROPS.forEach(([x, y, r], i) => {
      const radius = r * w.height;
      scene.current?.setBody(`drop${i}`, { ...PRESETS.bead, x: w.x + x * w.width, y: w.y + y * w.height, halfWidth: radius, halfHeight: radius * 0.94, radius: radius * 0.94, bezel: radius, height: radius * 0.72, merge: radius * 0.5 });
    });
    wake.current();
  }, []);

  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const home = () => { const w = layout.current?.rect('word'); return w ? { x: w.x + FREE[0] * w.width, y: w.y + FREE[1] * w.height } : null; };
    const drop = spring(() => pointer.current ?? home(), at => {
      const radius = (layout.current?.rect('word')?.height ?? 0) * FREE[2];
      if (!radius) return;
      const stretch = Math.min(Math.hypot(at.vx, at.vy) / 110, 0.18) * (Math.abs(at.vx) > Math.abs(at.vy) ? 1 : -1);
      scene.current?.setBody('free', { ...PRESETS.bead, x: at.x, y: at.y, halfWidth: radius * (1 + stretch), halfHeight: radius * (1 - stretch), radius: radius * (1 - Math.abs(stretch)), bezel: radius, height: radius * 0.68, merge: radius * 0.4 });
    }, { stiffness: 0.035, damping: 0.84, onRest: () => setMoving(false) });
    wake.current = () => {
      const h = home();
      if (!h) return;
      if (!drop.started() || still) { drop.jump(h); return; }
      setMoving(true);
      drop.wake();
    };
    wake.current();
    return () => { drop.stop(); wake.current = () => {}; };
  }, []);

  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    pointer.current = { x: e.clientX - r.x, y: e.clientY - r.y };
    wake.current();
  };

  return (
    <GlassScene ref={scene} paint={paint} paintPlain={paintLight} onLayout={onLayout} data-testid="closing" data-motion={moving ? 'moving' : 'still'} aria-label="Get started"
      onPointerMove={onMove} onPointerLeave={() => { pointer.current = null; wake.current(); }} className="overflow-hidden pt-32 pb-36 lg:pt-44">
      <div className="shell">
        <div data-dissolve className="flex flex-wrap items-end justify-between gap-8">
          <h2 className="text-heading max-w-[9em]">Know what you should have paid.</h2>
          <a data-glass-control href="#evidence" className="inline-flex h-15 items-center gap-3 rounded-full px-8 font-medium">Check a sample bill <ArrowDown className="size-4.5 rotate-180" /></a>
        </div>
        <div data-anchor="word" data-dissolve aria-hidden className="mt-16 aspect-[2.72] w-full lg:mt-20"><span className="hidden text-[31vw] leading-none font-semibold tracking-tight group-data-[scene=none]/scene:block">Parity</span></div>
      </div>
      <footer data-dissolve className="shell mt-14 text-sm"><p>Parity is a portfolio project. All companies and bills shown are fictional.</p></footer>
    </GlassScene>
  );
}
