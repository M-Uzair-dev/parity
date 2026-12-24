export type Moving = { x: number; y: number; vx: number; vy: number };
type Point = { x: number; y: number };

const STEP = 1 / 60;

/**
 * A small weight on a spring, stepped at a fixed rate so it feels the same at 60 and 120 Hz.
 * Runs only while it is moving.
 */
export function spring(
  goal: () => Point | null,
  draw: (at: Moving) => void,
  { stiffness = 0.075, damping = 0.78, onRest = () => {} } = {},
) {
  let at: Moving | null = null,
    frame = 0,
    last = 0,
    carry = 0;

  const settle = (p: Point) => {
    at = { x: p.x, y: p.y, vx: 0, vy: 0 };
    draw(at);
  };
  const tick = (now: number) => {
    const to = goal();
    if (!to || !at) {
      frame = 0;
      return;
    }
    carry = Math.min(carry + (now - last) / 1000, 0.1);
    last = now;
    for (; carry >= STEP; carry -= STEP) {
      at.vx = (at.vx + (to.x - at.x) * stiffness) * damping;
      at.vy = (at.vy + (to.y - at.y) * stiffness) * damping;
      at.x += at.vx;
      at.y += at.vy;
    }
    if (
      Math.abs(at.vx) +
        Math.abs(at.vy) +
        Math.abs(to.x - at.x) +
        Math.abs(to.y - at.y) >
      0.05
    ) {
      draw(at);
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
      settle(to);
      onRest();
    }
  };

  return {
    /** Puts the weight somewhere without moving it there. */
    jump: settle,
    started: () => at !== null,
    wake() {
      if (frame || !at) return;
      last = performance.now();
      carry = 0;
      frame = requestAnimationFrame(tick);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
