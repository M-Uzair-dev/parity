"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { formatMoney, type Currency } from "@/pricing";
import { CheckCircle } from "@/components/icons";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What each figure showed last, so it only moves when it is new or has changed. */
const shownBefore = new Map<string, number>();
export function CountUp({
  id,
  value,
  currency,
}: {
  id: string;
  value: number;
  currency: Currency;
}) {
  const [shown, setShown] = useState(() => shownBefore.get(id) ?? 0);
  useEffect(() => {
    const from = shownBefore.get(id) ?? 0,
      start = performance.now();
    if (from === value || calm()) {
      shownBefore.set(id, value);
      setShown(value);
      return;
    }
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min((now - start) / 700, 1);
      setShown(
        t === 1
          ? value
          : from +
              Math.round(((value - from) * (1 - (1 - t) ** 4)) / 100) * 100,
      );
      if (t < 1) frame = requestAnimationFrame(step);
      else shownBefore.set(id, value);
    });
    return () => cancelAnimationFrame(frame);
  }, [id, value]);
  return <span className="tabular-nums">{formatMoney(shown, currency)}</span>;
}

/** Slides to the chosen item of its parent, which must be `relative`. */
export function Slide({ on, className }: { on: string; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = ref.current!,
      box = mark.parentElement!;
    const place = (still: boolean) => {
      const item = box.querySelector(
        '[aria-current="page"], [aria-pressed="true"]',
      );
      if (!item) return void (mark.style.opacity = "0");
      const a = box.getBoundingClientRect(),
        b = item.getBoundingClientRect();
      Object.assign(mark.style, {
        transition: still ? "none" : "",
        width: `${b.width}px`,
        height: `${b.height}px`,
        translate: `${b.left - a.left}px ${b.top - a.top}px`,
        opacity: "1",
      });
    };
    place(!mark.style.width);
    let first = true; // an observer always reports once at the start, which must not cut the slide short
    const watch = new ResizeObserver(() => {
      if (first) first = false;
      else place(true);
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);
  return (
    <span
      ref={ref}
      aria-hidden
      className={`pointer-events-none absolute top-0 left-0 transition-[translate,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${className}`}
    />
  );
}

type Note = { id: number; text: string };
let notes: Note[] = [];
const listeners = new Set<() => void>(),
  none: Note[] = [];
const change = (next: Note[]) => {
  notes = next;
  listeners.forEach((l) => l());
};
/** Says that something worked, also when the page changes right after it. */
export const toast = (text: string) =>
  change([...notes.slice(-2), { id: Date.now() + Math.random(), text }]);

export function Toasts() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => notes,
    () => none,
  );
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-5 z-50 grid justify-items-center gap-2 sm:inset-x-auto sm:right-6 sm:justify-items-end"
    >
      {list.map((n) => (
        <p
          key={n.id}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget)
              change(notes.filter((x) => x.id !== n.id));
          }}
          className="toast flex items-center gap-2.5 rounded-2xl bg-ink py-3 pr-5 pl-4 text-[15px] font-medium text-white shadow-[0_18px_40px_-14px_rgb(23_18_43/0.6)]"
        >
          <CheckCircle className="pop size-5 shrink-0 text-[#7fe0ad]" />
          {n.text}
        </p>
      ))}
    </div>
  );
}
