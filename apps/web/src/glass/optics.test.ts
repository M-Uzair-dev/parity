import { expect, test } from "vitest";
import { IOR, PRESETS, domeHeight, refractOffset, sdRoundBox } from "./optics";

const pill = {
  x: 0,
  y: 0,
  halfWidth: 100,
  halfHeight: 30,
  radius: 30,
  ...PRESETS.control,
};

test("distance is zero on the edge, negative inside, positive outside", () => {
  expect(sdRoundBox(100, 0, pill)).toBeCloseTo(0);
  expect(sdRoundBox(0, 0, pill)).toBe(-30);
  expect(sdRoundBox(110, 0, pill)).toBeCloseTo(10);
});
test("flat glass does not move what is behind it", () =>
  expect(refractOffset(0, 50, IOR.green)).toBe(0));
test("steeper glass bends light further", () =>
  expect(refractOffset(2, 50, IOR.green)).toBeGreaterThan(
    refractOffset(0.5, 50, IOR.green),
  ));
test("blue bends more than red", () =>
  expect(refractOffset(1, 50, IOR.blue)).toBeGreaterThan(
    refractOffset(1, 50, IOR.red),
  ));
test("a control is flat in the middle and falls to nothing at the edge", () => {
  expect(domeHeight(-26, pill)).toBeCloseTo(PRESETS.control.height);
  expect(domeHeight(-29, pill)).toBeCloseTo(PRESETS.control.height);
  expect(domeHeight(0, pill)).toBe(0);
});
