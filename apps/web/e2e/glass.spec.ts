import { expect, test, type Page } from "@playwright/test";

type Rgb = [number, number, number];
/** Reads rendered pixels from the glass test bench, in CSS px from the top left of a 400x300 scene. */
async function read(
  page: Page,
  name: string,
  points: [number, number][],
  glass = true,
): Promise<Rgb[]> {
  await page.goto(`/lab?case=${name}`);
  await page.waitForSelector("[data-ready]");
  const supported = await page.evaluate(() => !!window.__lab);
  test.skip(!supported, "this browser build has no WebGL2");
  return page.evaluate(
    ([p, g]) => window.__lab!.read(p as [number, number][], g as boolean),
    [points, glass] as const,
  ) as Promise<Rgb[]>;
}
const luma = (c: Rgb) => (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722) / 255;

for (const [name, rgb] of [
  ["mist", [241, 245, 248]],
  ["ink", [23, 18, 43]],
  ["sky", [127, 208, 251]],
] as const) {
  test(`no tint: glass over flat ${name} leaves its colour unchanged`, async ({
    page,
  }) => {
    const [px] = await read(page, `flat-${name}`, [[200, 150]]);
    rgb.forEach((v, i) => expect(Math.abs(v - px![i]!)).toBeLessThanOrEqual(1));
  });
}

test("no blur: fine stripes keep full contrast through a pane", async ({
  page,
}) => {
  const row = Array.from(
    { length: 40 },
    (_, i) => [180 + i, 150] as [number, number],
  );
  const l = (await read(page, "stripes", row)).map(luma);
  expect(Math.max(...l) - Math.min(...l)).toBeGreaterThan(0.95);
});

test("the edge bends what is behind it", async ({ page }) => {
  const edge = Array.from(
    { length: 200 },
    (_, i) => [100 + i, 122 + (i % 8)] as [number, number],
  );
  const clear = await read(page, "grid", edge, false);
  const bent = await read(page, "grid", edge, true);
  const change =
    bent.reduce((sum, c, i) => sum + Math.abs(luma(c) - luma(clear[i]!)), 0) /
    edge.length;
  expect(change).toBeGreaterThan(0.15);
});

test("the lens magnifies between 1.15x and 1.5x at its centre", async ({
  page,
}) => {
  // the ruler is a horizontal ramp, so brightness gives the position being sampled
  const [a, b] = await read(page, "ruler", [
    [180, 150],
    [220, 150],
  ]);
  const sampled = (luma(b!) - luma(a!)) * 400;
  const zoom = 40 / sampled;
  expect(zoom).toBeGreaterThan(1.15);
  expect(zoom).toBeLessThan(1.5);
});

for (const [name, y] of [
  ["two-drops", 150],
  ["drop-and-button", 118],
] as const) {
  test(`joined shapes are one lens: ${name}`, async ({ page }) => {
    // along a line through both shapes, neighbouring pixels must look at neighbouring places
    const seen = (
      await read(
        page,
        name,
        Array.from({ length: 190 }, (_, i) => [90 + i, y] as [number, number]),
      )
    ).map((c) => luma(c) * 400);
    const jumps = seen.slice(1).map((x, i) => Math.abs(x - seen[i]!));
    expect(Math.max(...jumps)).toBeLessThan(9);
  });
}
