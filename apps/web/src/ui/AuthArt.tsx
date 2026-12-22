'use client';

import { useCallback, useRef } from 'react';
import { MARK } from '@/components/Logo';
import { GlassScene, type Painter, type Scene, type SceneHandle } from '@/glass/GlassScene';
import { PRESETS } from '@/glass/optics';

const light = (ctx: CanvasRenderingContext2D, { width: W, height: H }: Pick<Scene, 'width' | 'height'>) => {
  ctx.fillStyle = '#dfe5fb';
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, rgb] of [[0.1, 0.05, 0.75, '184,172,251'], [0.95, 0.35, 0.7, '134,208,253'], [0.35, 1, 0.6, '255,191,147']] as const) {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * Math.max(W, H));
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.5, `rgba(${rgb},.45)`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
};
/** Where the mark sits: centred, two thirds of the panel high. */
const place = ({ width: W, height: H }: Pick<Scene, 'width' | 'height'>) => { const size = Math.min(H * 0.62, W * 0.72) / 596; return { size, x: (W - 541 * size) / 2, y: (H - 596 * size) / 2 }; };
const paint: Painter = (ctx, scene) => {
  light(ctx, scene);
  const { size, x, y } = place(scene);
  ctx.save();
  ctx.translate(x - 358 * size, y - 323 * size);
  ctx.scale(size, size);
  ctx.fillStyle = '#17122b';
  ctx.fill(new Path2D(MARK), 'evenodd');
  ctx.restore();
};
/** Three clear drops resting on the mark: centre and radius in the mark's own units. */
const DROPS = [[430, 175, 118], [96, 470, 84], [250, 330, 46]] as const;

export function AuthArt() {
  const scene = useRef<SceneHandle>(null);
  const onLayout = useCallback((s: Scene) => {
    const { size, x, y } = place(s);
    DROPS.forEach(([dx, dy, r], i) => { const radius = r * size; scene.current?.setBody(`drop${i}`, { ...PRESETS.bead, x: x + dx * size, y: y + dy * size, halfWidth: radius, halfHeight: radius * 0.96, radius: radius * 0.96, bezel: radius, height: radius * 0.7, merge: radius * 0.4 }); });
  }, []);
  return <GlassScene ref={scene} paint={paint} paintPlain={light} onLayout={onLayout} aria-hidden className="overflow-hidden rounded-[32px] max-lg:hidden"><span /></GlassScene>;
}
