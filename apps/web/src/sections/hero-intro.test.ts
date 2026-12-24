import { describe, expect, it } from "vitest";
import { heroIntro } from "./hero-intro";

const make = () => heroIntro([2_500, 1_260_000, 0, 0], 1, 31_500);
const run = (intro: ReturnType<typeof make>, seconds: number, lens = true) => {
  for (let i = 0; i < seconds * 60; i++) {
    intro.advance(1 / 60);
    const line = intro.line();
    if (lens && line !== null) intro.reach(line);
  }
};

describe("hero opening", () => {
  it("starts with an unchecked bill", () => {
    expect(make().look()).toEqual({
      card: 0,
      band: 0,
      marks: [0, 0, 0, 0],
      total: 0,
      tabs: 0,
    });
  });
  it("marks a line only when the lens has reached it", () => {
    const intro = make();
    run(intro, 1, false);
    intro.reach(0);
    run(intro, 1, false);
    expect(intro.look().marks).toEqual([1, 0, 0, 0]);
    expect(intro.look().total).toBe(2_500);
  });
  it("ends on the finished bill, with the lens on its line", () => {
    const intro = make();
    run(intro, 12);
    expect(intro.done()).toBe(true);
    expect(intro.line()).toBe(1);
    expect(intro.look()).toEqual({
      card: 1,
      band: 1,
      marks: [1, 1, 1, 1],
      total: 1_294_000,
      tabs: 1,
    });
  });
  it("still marks every line when the lens falls behind", () => {
    const intro = make();
    run(intro, 12, false);
    expect(intro.look().marks).toEqual([1, 1, 1, 1]);
  });
  it("hands over early when someone takes the lens", () => {
    const intro = make();
    run(intro, 2.5);
    intro.finish();
    expect(intro.swept()).toBe(true);
    run(intro, 1.2, false);
    expect(intro.look()).toEqual({
      card: 1,
      band: 1,
      marks: [1, 1, 1, 1],
      total: 1_294_000,
      tabs: 1,
    });
  });
  it("waits with an unchecked bill until someone can see it", () => {
    const intro = make();
    let busy = true;
    for (let i = 0; i < 300; i++) busy = intro.advance(1 / 60, false);
    expect(busy).toBe(false);
    expect(intro.line()).toBeNull();
    expect(intro.look()).toEqual({
      card: 1,
      band: 0,
      marks: [0, 0, 0, 0],
      total: 0,
      tabs: 0,
    });
    run(intro, 12);
    expect(intro.done()).toBe(true);
  });
  it("stops about a second on every line", () => {
    const intro = make(),
      still = [0, 0, 0, 0];
    for (let i = 0; i < 720 && !intro.swept(); i++) {
      intro.advance(1 / 60);
      const line = intro.line();
      if (
        line !== null &&
        line >= 0 &&
        Math.abs(line - Math.round(line)) < 0.001
      )
        still[Math.round(line)]! += 1 / 60;
    }
    for (const seconds of still) expect(seconds).toBeGreaterThan(1);
  });
  it("adds the lines that are not shown only after the lens leaves the last one", () => {
    const intro = make();
    let onLast = 0;
    for (let i = 0; i < 720; i++) {
      run(intro, 1 / 60);
      if (intro.line() === 3) onLast = intro.look().total;
    }
    expect(onLast).toBe(1_262_500);
    expect(intro.look().total).toBe(1_294_000);
  });
  it("goes straight to the end when the computer cannot keep up", () => {
    const intro = make();
    let spent = 0;
    while (!intro.done() && spent < 60) {
      intro.advance(0.4);
      spent += 0.4;
    }
    expect(spent).toBeLessThan(2);
  });
  it("forgives a single long pause, like a hidden tab", () => {
    const intro = make();
    run(intro, 2);
    intro.advance(30);
    run(intro, 0.1);
    expect(intro.swept()).toBe(false);
  });
  it("never counts backwards", () => {
    const intro = make();
    let before = 0;
    for (let i = 0; i < 720; i++) {
      run(intro, 1 / 60);
      const { total } = intro.look();
      expect(total).toBeGreaterThanOrEqual(before);
      before = total;
    }
  });
});
