import { describe, expect, it } from "vitest";
import { errorGuard } from "../src/errors";

const make = () => {
  const lines: string[] = [];
  let stopped = 0;
  let now = 0;
  const guard = errorGuard({
    report: (line) => lines.push(line),
    stop: () => {
      stopped++;
    },
    now: () => now,
  });
  return {
    guard,
    lines,
    stopped: () => stopped,
    wait: (ms: number) => {
      now += ms;
    },
  };
};

describe("error guard", () => {
  it("writes a repeated error once, then says how often it came back", () => {
    const t = make();
    for (let i = 0; i < 20; i++) {
      t.guard(new Error("Redis is away"));
      t.wait(1000);
    }
    expect(t.lines).toEqual(["Redis is away"]);
    t.wait(15_000);
    t.guard(new Error("Redis is away"));
    expect(t.lines[1]).toBe("Redis is away (19 more times)");
  });
  it("writes a different error at once", () => {
    const t = make();
    t.guard(new Error("one"));
    t.guard(new Error("two"));
    expect(t.lines).toEqual(["one", "two"]);
  });
  it("stops the program when errors pour in", () => {
    const t = make();
    const error = new Error("missing package");
    for (let i = 0; i < 100_000; i++) t.guard(error);
    expect(t.stopped()).toBe(1);
    expect(t.lines.length).toBeLessThan(5);
  });
  it("keeps running through a long outage", () => {
    const t = make();
    for (let i = 0; i < 3600; i++) {
      t.guard(new Error("Redis is away"));
      t.wait(1000);
    }
    expect(t.stopped()).toBe(0);
    expect(t.lines.length).toBeLessThan(130);
  });
});
