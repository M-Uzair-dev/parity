"use client";

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { PRESETS, type Body } from "./optics";
import { GlassRenderer } from "./renderer";

export type Rect = { x: number; y: number; width: number; height: number };
export type Scene = {
  width: number;
  height: number;
  /** Position of the element marked data-anchor="name", in scene px. Null when it is hidden. */
  rect(name: string): Rect | null;
};
export type Painter = (
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  revealed: boolean,
) => void;
export type SceneHandle = {
  /** Adds, moves or removes a free-floating shape. */
  setBody(id: string, body: Body | null): void;
  /** Draws the backdrop again, after what it shows has changed. `base` leaves what is seen through the lens as it was. */
  repaint(only?: "base"): void;
  scene(): Scene | null;
};

type Props = {
  paint: Painter;
  hasReveal?: boolean;
  /** Called after every layout change, before drawing. */
  onLayout?: (scene: Scene) => void;
  /** Always there for screen readers. Seen only when the glass cannot run, so the page never changes height while loading. */
  fallback?: ReactNode;
  className?: string;
  children: ReactNode;
  ref?: Ref<SceneHandle>;
} & Omit<React.ComponentProps<"section">, "ref" | "children">;

/**
 * A section whose backdrop and glass are drawn together, so the glass really bends what is behind it in every browser.
 * Children marked data-glass-control get a clear glass body of their own size.
 */
export function GlassScene({
  paint,
  hasReveal = false,
  onLayout,
  fallback,
  className = "",
  children,
  ref,
  ...rest
}: Props) {
  const root = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handle = useRef<SceneHandle | null>(null);
  const latest = useRef({ paint, onLayout });
  latest.current = { paint, onLayout };
  const [mode, setMode] = useState<"pending" | "webgl" | "none">("pending");

  useImperativeHandle(
    ref,
    () => ({
      setBody: (id, body) => handle.current?.setBody(id, body),
      repaint: (only) => handle.current?.repaint(only),
      scene: () => handle.current?.scene() ?? null,
    }),
    [],
  );

  useEffect(() => {
    const host = root.current!,
      canvas = canvasRef.current!;
    const glass = GlassRenderer.create(canvas);
    if (!glass) {
      setMode("none");
      return;
    }

    const free = new Map<string, Body>();
    const pressed = new Set<Element>();
    const page = document.createElement("canvas"),
      ctx = page.getContext("2d", { alpha: false })!;
    let scene: Scene | null = null,
      dpr = 1,
      frame = 0,
      visible = false,
      dirty = false,
      stale = true,
      disposed = false;

    const measure = (el: Element): Rect => {
      const a = el.getBoundingClientRect(),
        b = canvas.getBoundingClientRect();
      return { x: a.x - b.x, y: a.y - b.y, width: a.width, height: a.height };
    };
    const controls = (): Body[] =>
      [...host.querySelectorAll("[data-glass-control]")].map((el) => {
        const r = measure(el),
          press = pressed.has(el);
        return {
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          halfWidth: (r.width / 2) * (press ? 1.03 : 1),
          halfHeight: (r.height / 2) * (press ? 0.93 : 1),
          radius: (r.height / 2) * (press ? 0.93 : 1),
          ...PRESETS.control,
        };
      });
    const draw = () => {
      frame = 0;
      if (disposed || !scene) return;
      if (!visible) {
        dirty = true;
        return;
      }
      dirty = false;
      glass.setBodies([...free.values(), ...controls()]);
      glass.render();
    };
    const invalidate = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const repaint = (only?: "base") => {
      if (!scene || disposed) return;
      for (const revealed of hasReveal && !only ? [false, true] : [false]) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        latest.current.paint(ctx, scene, revealed);
        if (revealed) glass.setRevealed(page);
        else glass.setBase(page);
      }
      invalidate();
    };
    const layout = () => {
      if (disposed) return;
      // a scene far off screen costs nothing until the reader gets near it
      if (!visible) {
        stale = true;
        return;
      }
      stale = false;
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) return;
      dpr = Math.min(devicePixelRatio, 2);
      glass.resize(width, height, dpr);
      page.width = glass.gl.canvas.width;
      page.height = glass.gl.canvas.height;
      scene = {
        width,
        height,
        rect: (name) => {
          const el = host.querySelector(`[data-anchor="${name}"]`);
          const r = el && measure(el);
          return r && r.width ? r : null;
        },
      };
      latest.current.onLayout?.(scene);
      repaint();
      draw();
      setMode("webgl");
    };

    handle.current = {
      setBody(id, body) {
        if (body) free.set(id, body);
        else free.delete(id);
        invalidate();
      },
      repaint,
      scene: () => scene,
    };

    const sizes = new ResizeObserver(layout);
    const sight = new IntersectionObserver(
      (entries) => {
        visible = entries.at(-1)!.isIntersecting;
        if (!visible) return;
        if (stale) layout();
        else if (dirty) invalidate();
      },
      { rootMargin: "50% 0px" },
    );
    document.fonts.ready.then(() => {
      if (disposed) return;
      sizes.observe(canvas);
      sight.observe(canvas);
    });

    const press = (e: Event) => {
      const el = (e.target as Element).closest("[data-glass-control]");
      if (el) {
        pressed.add(el);
        invalidate();
      }
    };
    const release = () => {
      if (pressed.size) {
        pressed.clear();
        invalidate();
      }
    };
    const lost = (e: Event) => {
      e.preventDefault();
      setMode("none");
    };
    const restored = () => {
      glass.setup();
      layout();
    };
    host.addEventListener("pointerdown", press);
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);

    return () => {
      disposed = true;
      handle.current = null;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sight.disconnect();
      host.removeEventListener("pointerdown", press);
      removeEventListener("pointerup", release);
      removeEventListener("pointercancel", release);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, [hasReveal]);

  return (
    <section
      ref={root}
      data-scene={mode}
      className={`group/scene relative isolate ${className}`}
      {...rest}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className="absolute inset-0 -z-10 size-full opacity-0 transition-opacity duration-500 group-data-[scene=webgl]/scene:opacity-100"
      />
      {children}
      {fallback && (
        <div className="sr-only group-data-[scene=none]/scene:not-sr-only">
          {fallback}
        </div>
      )}
    </section>
  );
}
