"use client";

import { useEffect, useRef, useState } from "react";
import { PRESETS, type Body } from "@/glass/optics";
import { GlassRenderer } from "@/glass/renderer";

declare global {
  interface Window {
    __lab?: { read(points: [number, number][], glass: boolean): number[][] };
  }
}

const W = 400,
  H = 300;
const PANE: Body = {
  x: 200,
  y: 150,
  halfWidth: 110,
  halfHeight: 32,
  radius: 32,
  ...PRESETS.control,
};
const LENS: Body = {
  x: 200,
  y: 150,
  halfWidth: 108,
  halfHeight: 108,
  radius: 108,
  ...PRESETS.lens,
  reveal: 0,
};

const drop = (x: number, y: number, r: number): Body => ({
  ...PRESETS.bead,
  x,
  y,
  halfWidth: r,
  halfHeight: r,
  radius: r,
  bezel: r,
  height: r * 0.7,
});
/** Brightness gives the position being looked at. */
const ruler = (ctx: CanvasRenderingContext2D) => {
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, "#000");
  g.addColorStop(1, "#fff");
  fill(ctx, g);
};

const CASES: Record<
  string,
  { bodies: Body[]; paint(ctx: CanvasRenderingContext2D): void }
> = {
  "flat-mist": { bodies: [PANE], paint: (ctx) => fill(ctx, "#f1f5f8") },
  "flat-ink": { bodies: [PANE], paint: (ctx) => fill(ctx, "#17122b") },
  "flat-sky": { bodies: [PANE], paint: (ctx) => fill(ctx, "#7fd0fb") },
  stripes: {
    bodies: [PANE],
    paint: (ctx) => {
      fill(ctx, "#fff");
      ctx.fillStyle = "#000";
      for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 2, H);
    },
  },
  grid: {
    bodies: [PANE],
    paint: (ctx) => {
      fill(ctx, "#fff");
      ctx.fillStyle = "#17122b";
      for (let y = 0; y < H; y += 12)
        for (let x = y % 24; x < W; x += 24) ctx.fillRect(x, y, 12, 12);
    },
  },
  ruler: { bodies: [LENS], paint: ruler },
  "two-drops": {
    bodies: [drop(145, 150, 100), drop(262, 150, 62)],
    paint: ruler,
  },
  "drop-and-button": {
    bodies: [
      drop(140, 160, 100),
      { ...PANE, x: 250, y: 110, halfWidth: 80, halfHeight: 30, radius: 30 },
    ],
    paint: ruler,
  },
};
function fill(ctx: CanvasRenderingContext2D, style: string | CanvasGradient) {
  ctx.fillStyle = style;
  ctx.fillRect(0, 0, W, H);
}

/** Renders one known scene so tests can measure the glass pixel by pixel. */
export function Bench({ name }: { name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const scene = CASES[name] ?? CASES.grid!;
    const glass = ref.current && GlassRenderer.create(ref.current);
    if (glass) {
      const page = Object.assign(document.createElement("canvas"), {
        width: W,
        height: H,
      });
      scene.paint(page.getContext("2d")!);
      glass.resize(W, H, 1);
      glass.setBase(page);
      glass.setRevealed(page);
      const draw = (on: boolean) => {
        glass.setBodies(on ? scene.bodies : []);
        glass.render();
      };
      window.__lab = {
        read(points, on) {
          draw(on);
          const { gl } = glass,
            px = new Uint8Array(4);
          return points.map(([x, y]) => {
            gl.readPixels(x, H - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return [...px.slice(0, 3)];
          });
        },
      };
      draw(true);
    }
    setReady(true);
    return () => {
      delete window.__lab;
    };
  }, [name]);

  return (
    <main data-ready={ready || undefined} style={{ padding: 40 }}>
      <h1>Glass test bench</h1>
      <canvas ref={ref} style={{ width: W, height: H }} />
    </main>
  );
}
