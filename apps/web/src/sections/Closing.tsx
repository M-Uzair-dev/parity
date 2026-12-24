"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { ArrowOut, ArrowRight } from "@/components/icons";
import {
  GlassScene,
  type Painter,
  type Scene,
  type SceneHandle,
} from "@/glass/GlassScene";
import { PRESETS } from "@/glass/optics";
import { spring, type Moving } from "@/glass/spring";

/** Resting drops: centre as a share of the word box, radius as a share of its height. */
const DROPS = [
  [0.13, 0.3, 0.2],
  [0.47, 0.66, 0.15],
  [0.565, 0.6, 0.08],
  [0.93, 0.76, 0.18],
] as const;
const FREE = [0.7, 0.34, 0.25] as const;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const paintLight = (
  ctx: CanvasRenderingContext2D,
  { width: W, height: H }: Pick<Scene, "width" | "height">,
) => {
  ctx.fillStyle = "#e4ebfd";
  ctx.fillRect(0, 0, W, H);
  const R = Math.max(W, H);
  for (const [x, y, r, rgb] of [
    [0.05, 0.35, 0.6, "190,178,255"],
    [0.55, 0.45, 0.5, "140,212,255"],
    [0.95, 0.95, 0.5, "255,196,152"],
  ] as const) {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * R);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.5, `rgba(${rgb},.45)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const fade = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  fade.addColorStop(0, "#f1f5f8");
  fade.addColorStop(1, "rgba(241,245,248,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H * 0.3);
};

const paint: Painter = (ctx, scene) => {
  paintLight(ctx, scene);
  const word = scene.rect("word");
  if (!word) return;
  const family = getComputedStyle(document.documentElement).getPropertyValue(
    "--font-grotesk",
  );
  ctx.fillStyle = "#17122b";
  // The maker's name is drawn too, so the drop bends its letters.
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (const [part, text, weight] of [
    ["by", "Made by", 400],
    ["name", "Uzair Manan", 600],
  ] as const) {
    const at = scene.rect(part);
    if (!at) continue;
    ctx.letterSpacing = "0px";
    ctx.font = `${weight} 18px ${family}`;
    ctx.fillText(text, at.x, at.y + at.height / 2 + 6.5);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0px";
  ctx.font = `600 100px ${family}`;
  const m = ctx.measureText("Parity");
  const size =
    (100 * word.width) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  ctx.font = `600 ${size}px ${family}`;
  const n = ctx.measureText("Parity");
  ctx.fillText(
    "Parity",
    word.x +
      word.width / 2 +
      (n.actualBoundingBoxLeft - n.actualBoundingBoxRight) / 2,
    word.y + n.actualBoundingBoxAscent,
  );
};

export function Closing() {
  const scene = useRef<SceneHandle>(null);
  const layout = useRef<Scene | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const onName = useRef(false);
  const wake = useRef<() => void>(() => {});
  const [moving, setMoving] = useState(false);

  const onLayout = useCallback((s: Scene) => {
    layout.current = s;
    const w = s.rect("word");
    if (!w) return;
    DROPS.forEach(([x, y, r], i) => {
      const radius = r * w.height;
      scene.current?.setBody(`drop${i}`, {
        ...PRESETS.bead,
        x: w.x + x * w.width,
        y: w.y + y * w.height,
        halfWidth: radius,
        halfHeight: radius * 0.94,
        radius: radius * 0.94,
        bezel: radius * 0.94,
        height: radius * 0.72,
      });
    });
    wake.current();
  }, []);

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Without a mouse the drop has nothing to follow, so it rests on the maker's name.
    const touch = matchMedia("(hover: none)").matches;
    const landed = () => onName.current || (touch && !pointer.current);
    const home = () => {
      const w = layout.current?.rect("word");
      return w
        ? { x: w.x + FREE[0] * w.width, y: w.y + FREE[1] * w.height }
        : null;
    };
    const goal = () => {
      const m = landed() ? layout.current?.rect("maker") : null;
      return m
        ? { x: m.x + m.width / 2, y: m.y + m.height / 2 }
        : (pointer.current ?? home());
    };
    let at: Moving = { x: 0, y: 0, vx: 0, vy: 0 },
      spread = 0;
    /** A round drop, or a pill around the name when `spread` is 1. */
    const place = () => {
      const radius = (layout.current?.rect("word")?.height ?? 0) * FREE[2],
        m = layout.current?.rect("maker");
      if (!radius) return;
      const stretch =
        Math.min(Math.hypot(at.vx, at.vy) / 110, 0.18) *
        (Math.abs(at.vx) > Math.abs(at.vy) ? 1 : -1);
      const k = m ? spread : 0,
        round = radius * (1 - Math.abs(stretch));
      const halfWidth = mix(radius * (1 + stretch), (m?.width ?? 0) / 2, k),
        halfHeight = mix(radius * (1 - stretch), (m?.height ?? 0) / 2, k);
      scene.current?.setBody("free", {
        ...PRESETS.bead,
        x: at.x,
        y: at.y,
        halfWidth,
        halfHeight,
        radius: Math.min(mix(round, halfHeight, k), halfWidth, halfHeight),
        bezel: mix(round, 13, k),
        height: mix(radius * 0.68, 15, k),
        profile: mix(PRESETS.bead.profile, PRESETS.control.profile, k),
      });
    };
    const drop = spring(
      goal,
      (to) => {
        at = { ...to };
        place();
      },
      { stiffness: 0.035, damping: 0.84, onRest: () => setMoving(false) },
    );
    // Counted in hundredths, because a spring rests within a twentieth of its goal.
    const shape = spring(
      () => ({ x: landed() ? 100 : 0, y: 0 }),
      (to) => {
        spread = Math.min(Math.max(to.x / 100, 0), 1.04);
        place();
      },
      { stiffness: 0.05, damping: 0.8 },
    );
    wake.current = () => {
      const to = still || !drop.started() ? (landed() ? goal() : home()) : null;
      if (to) {
        shape.jump({ x: landed() ? 100 : 0, y: 0 });
        drop.jump(to);
        return;
      }
      if (!drop.started()) return;
      setMoving(true);
      drop.wake();
      shape.wake();
    };
    wake.current();
    return () => {
      drop.stop();
      shape.stop();
      wake.current = () => {};
    };
  }, []);

  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    pointer.current = { x: e.clientX - r.x, y: e.clientY - r.y };
    wake.current();
  };

  const land = (on: boolean) => {
    onName.current = on;
    wake.current();
  };

  return (
    <GlassScene
      ref={scene}
      paint={paint}
      onLayout={onLayout}
      data-testid="closing"
      data-motion={moving ? "moving" : "still"}
      aria-label="Get started"
      onPointerMove={onMove}
      onPointerLeave={() => {
        pointer.current = null;
        wake.current();
      }}
      className="overflow-hidden pt-32 pb-36 lg:pt-44"
    >
      <div className="shell">
        <div className="flex flex-wrap items-end justify-between gap-8">
          <h2 className="text-heading max-w-[9em]">
            Know what you should have paid.
          </h2>
          <a
            data-glass-control
            href="/sign-up"
            className="inline-flex h-15 items-center gap-3 rounded-full px-8 font-medium"
          >
            Try Parity <ArrowRight className="size-4.5" />
          </a>
        </div>
        <div
          data-anchor="word"
          aria-hidden
          className="mt-16 aspect-[2.72] w-full lg:mt-20"
        >
          <span className="hidden text-[31vw] leading-none font-semibold tracking-tight group-data-[scene=none]/scene:block">
            Parity
          </span>
        </div>
      </div>
      <footer className="shell mt-14 flex flex-col-reverse items-start gap-x-8 gap-y-6 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p>
          Parity is a portfolio project. All companies and bills shown are
          fictional.
        </p>
        <a
          data-anchor="maker"
          href="https://uzairmanan.com"
          target="_blank"
          rel="noopener"
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") land(true);
          }}
          onPointerLeave={() => land(false)}
          onFocus={(e) => land(e.currentTarget.matches(":focus-visible"))}
          onBlur={() => land(false)}
          className="group/maker inline-flex h-13 shrink-0 items-center gap-1.5 rounded-full px-6 text-lg leading-none sm:-mr-6"
        >
          <span
            data-anchor="by"
            className="group-data-[scene=webgl]/scene:opacity-0"
          >
            Made by
          </span>{" "}
          <span
            data-anchor="name"
            className="font-semibold group-data-[scene=webgl]/scene:opacity-0"
          >
            Uzair Manan
          </span>
          <ArrowOut className="size-4.5 transition-transform duration-300 group-hover/maker:translate-x-0.5 group-hover/maker:-translate-y-0.5" />
        </a>
      </footer>
    </GlassScene>
  );
}
