"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { formatMoney } from "@/pricing";
import { Logo } from "@/components/Logo";
import { ArrowDown } from "@/components/icons";
import {
  GlassScene,
  type Painter,
  type Scene,
  type SceneHandle,
} from "@/glass/GlassScene";
import { PRESETS } from "@/glass/optics";
import { spring } from "@/glass/spring";
import { heroIntro } from "./hero-intro";
import {
  CHECKED,
  FOUND,
  LENS_ROWS,
  ROWS,
  UNSEEN,
  lensPosition,
  paintHero,
  paintLight,
} from "./hero-paint";

const STORAGE = 1;

export function Hero() {
  const scene = useRef<SceneHandle>(null);
  const [row, setRow] = useState(STORAGE);
  const active = useRef(STORAGE);
  const wake = useRef<() => void>(() => {});
  const shift = useRef(0);

  const look = useRef(CHECKED);
  const takeOver = useRef<() => void>(() => {});
  const bill = useRef<HTMLDivElement>(null);

  const paint = useCallback<Painter>(
    (ctx, s, revealed) =>
      paintHero(ctx, s, active.current, revealed, look.current),
    [],
  );
  const layout = useRef<Scene | null>(null);
  const onLayout = useCallback((s: Scene) => {
    layout.current = s;
    wake.current();
  }, []);

  useEffect(() => {
    let intro: ReturnType<typeof heroIntro> | null = null,
      frame = 0,
      watched = false,
      resume = () => {};
    const leading = () => intro !== null && !intro.swept();
    const goal = () => {
      const box = layout.current?.rect("invoice");
      if (!box) return null;
      const line = leading() ? intro!.line() : active.current,
        spot = lensPosition(box, line ?? 0);
      // before it drops, the lens waits just above the page
      return line === null
        ? { ...spot, y: -spot.radius * 1.3 }
        : { ...spot, x: spot.x + shift.current };
    };
    const lens = spring(
      goal,
      (at) => {
        const box = layout.current?.rect("invoice"),
          radius = goal()?.radius ?? 0;
        const stretch =
          Math.min(Math.hypot(at.vx, at.vy) / 90, 0.14) *
          (Math.abs(at.vy) > Math.abs(at.vx) ? 0.6 : -0.6);
        scene.current?.setBody("lens", {
          ...PRESETS.lens,
          x: at.x,
          y: at.y,
          radius: radius * (1 - Math.abs(stretch)),
          bezel: radius,
          height: radius * 0.6,
          halfWidth: radius * (1 - stretch),
          halfHeight: radius * (1 + stretch),
        });
        if (!box || !leading()) return;
        const first = lensPosition(box, 0).y,
          line = (at.y - first) / (lensPosition(box, 1).y - first),
          near = Math.min(Math.max(Math.round(line), 0), LENS_ROWS - 1);
        intro!.reach(line);
        if (near !== active.current) {
          active.current = near;
          scene.current?.repaint();
        }
      },
      { damping: 0.62 },
    );

    const play = () => {
      intro = heroIntro(FOUND, STORAGE, UNSEEN);
      look.current = intro.look();
      active.current = 0;
      let last = performance.now(),
        handed = false,
        drawn = "";
      const step = (now: number) => {
        frame = 0;
        if (!intro) return;
        const busy = intro.advance((now - last) / 1000, watched);
        last = now;
        look.current = intro.look();
        if (!handed && intro.swept()) {
          handed = true;
          active.current = STORAGE;
          scene.current?.repaint();
        }
        if (intro.done()) {
          intro = null;
          look.current = CHECKED;
          scene.current?.repaint();
          lens.wake();
          return;
        }
        const shown = JSON.stringify(look.current);
        if (shown !== drawn) {
          drawn = shown;
          scene.current?.repaint("base");
        }
        lens.wake();
        if (busy) frame = requestAnimationFrame(step);
      };
      resume = () => {
        if (!frame && intro) {
          last = performance.now();
          frame = requestAnimationFrame(step);
        }
      };
      resume();
      takeOver.current = () => {
        if (leading()) {
          intro!.finish();
          handed = true;
          active.current = STORAGE;
          scene.current?.repaint();
          resume();
        }
      };
    };
    wake.current = () => {
      if (!goal()) {
        scene.current?.setBody("lens", null);
        return;
      }
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      // someone who arrives further down the page finds the bill already checked
      if (!lens.started() && !still && scrollY < innerHeight / 2) play();
      if (!lens.started() || still) lens.jump(goal()!);
      else lens.wake();
    };
    // on a phone the bill starts below the fold, so the lens waits until most of it can be seen.
    // once the bill has been scrolled away there is no one left to play for
    const sight = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        if (watched && !e.isIntersecting) {
          sight.disconnect();
          intro?.skip();
          resume();
        }
        if (
          e.intersectionRatio > 0.6 ||
          e.intersectionRect.height > innerHeight * 0.55
        ) {
          watched = true;
          resume();
        }
      },
      { threshold: [0, 0.2, 0.3, 0.4, 0.5, 0.61, 0.8] },
    );
    sight.observe(bill.current!);
    wake.current();
    return () => {
      sight.disconnect();
      cancelAnimationFrame(frame);
      lens.stop();
      intro = null;
      look.current = CHECKED;
      active.current = STORAGE;
      wake.current = () => {};
      takeOver.current = () => {};
    };
  }, []);

  const playing = () => look.current !== CHECKED;
  const read = (next: number) => {
    const clamped = Math.min(Math.max(next, 0), LENS_ROWS - 1);
    if (clamped === active.current) return;
    active.current = clamped;
    setRow(clamped);
    scene.current?.repaint();
    wake.current();
  };
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    // a mouse that only passes by does not interrupt the opening, a press does
    if (playing() && e.type === "pointermove") return;
    takeOver.current();
    const box = layout.current?.rect("invoice");
    if (!box) return;
    const area = e.currentTarget.getBoundingClientRect();
    const first = lensPosition(box, 0).y,
      step = lensPosition(box, 1).y - first;
    const y = box.y + (e.clientY - area.top);
    if (e.pointerType === "mouse") {
      shift.current = ((e.clientX - area.left) / area.width - 0.5) * 24;
      wake.current();
    }
    read(Math.round((y - first) / step));
  };
  const onKey = (e: KeyboardEvent) => {
    const next = {
      ArrowDown: row + 1,
      ArrowRight: row + 1,
      ArrowUp: row - 1,
      ArrowLeft: row - 1,
      Home: 0,
      End: LENS_ROWS - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    takeOver.current();
    read(next);
  };

  const current = ROWS[row]!;

  return (
    <GlassScene
      ref={scene}
      paint={paint}
      hasReveal
      onLayout={onLayout}
      aria-label="Introduction"
      className="overflow-hidden pb-36 lg:min-h-[max(42rem,min(100svh,60rem))] lg:pb-0"
      fallback={<BillTable />}
    >
      <div className="shell">
        <header className="flex items-center justify-between pt-8">
          <Logo />
          <a
            href="/sign-in"
            className="rounded-sm py-2 font-medium underline decoration-ink/25 underline-offset-[6px] transition-colors hover:decoration-ink"
          >
            Sign in
          </a>
        </header>
        <div className="grid items-center gap-14 pt-16 lg:min-h-[calc(max(42rem,min(100svh,60rem))-13rem)] lg:grid-cols-[6fr_7fr] lg:gap-12 lg:pt-0">
          <div>
            <h1 className="text-display">
              <span className="arrive lg:block">Your bills, </span>
              <span className="arrive lg:block [--wait:90ms]">
                checked against{" "}
              </span>
              <span className="arrive lg:block [--wait:180ms]">
                what you agreed.
              </span>
            </h1>
            <p className="text-lead arrive mt-7 [--wait:320ms] max-w-[24em] text-[#3f395c]">
              Parity compares your warehouse bill with your contract and finds
              what you were overcharged.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-5">
              <a
                data-glass-control
                href="#evidence"
                className="inline-flex h-15 items-center gap-3 rounded-full px-8 font-medium"
              >
                Check a sample bill <ArrowDown className="size-4.5" />
              </a>
              <a
                href="#how"
                className="arrive rounded-sm [--wait:440ms] py-2 font-medium underline decoration-ink/25 underline-offset-[6px] transition-colors hover:decoration-ink"
              >
                See how it works
              </a>
            </div>
          </div>
          <div
            ref={bill}
            data-anchor="invoice"
            data-testid="lens-area"
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => {
              shift.current = 0;
              wake.current();
            }}
            className="mx-auto aspect-[340/522] w-full max-w-[25rem] touch-pan-y sm:aspect-[580/522] sm:max-w-[38rem] lg:mr-0"
          >
            <div
              role="slider"
              tabIndex={0}
              aria-label="Move the lens over the bill"
              aria-orientation="vertical"
              aria-valuemin={1}
              aria-valuemax={LENS_ROWS}
              aria-valuenow={row + 1}
              aria-valuetext={`${current.line.label}. Billed ${formatMoney(current.line.billedTotal)}, agreed ${current.agreedText}`}
              onKeyDown={onKey}
              className="size-full rounded-[28px]"
            />
          </div>
        </div>
      </div>
    </GlassScene>
  );
}

/** The same bill as real content: read by screen readers, and shown when the glass cannot run. */
function BillTable() {
  return (
    <div data-testid="bill-fallback" className="shell pb-32">
      <table className="w-full max-w-2xl rounded-2xl bg-paper text-left">
        <caption className="p-4 text-left font-medium">
          Sample bill, invoice 20931
        </caption>
        <thead>
          <tr>
            <th className="p-3">Charge</th>
            <th className="p-3">Billed</th>
            <th className="p-3">Agreed</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.line.lineId}>
              <td className="p-3">{r.line.label}</td>
              <td className="amount p-3">{formatMoney(r.line.billedTotal)}</td>
              <td className="amount p-3">{r.agreedText}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
