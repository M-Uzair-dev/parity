import { expect, test } from "@playwright/test";

test("links reach their sections", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [name, id] of [
    ["How it works", "how"],
    ["Evidence", "evidence"],
    ["Accuracy", "accuracy"],
  ] as const) {
    await nav.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(page.locator(`#${id} h2`).first()).toBeInViewport();
  }
});

test("the labels stay readable over anything on the page", async ({ page }) => {
  test.setTimeout(40_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({
    content: 'nav[aria-label="Main"] a { opacity: 0 }',
  });
  const box = (await page.locator('nav[aria-label="Main"] ul').boundingBox())!,
    height = await page.evaluate(
      () => document.documentElement.scrollHeight - innerHeight,
    );
  const clip = {
    x: box.x + 14,
    y: box.y + box.height / 2 - 12,
    width: box.width - 28,
    height: 24,
  };
  let worst = 21,
    at = 0;
  for (let i = 0; i <= 24; i++) {
    const top = (height * i) / 24;
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top);
    await page.waitForTimeout(60);
    const shot = (await page.screenshot({ clip })).toString("base64");
    // the darkest spot a letter could sit on, against the ink colour of the labels
    const contrast = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), {
        width: img.width,
        height: img.height,
      }).getContext("2d")!;
      c.drawImage(img, 0, 0);
      const d = c.getImageData(0, 0, img.width, img.height).data,
        part = (v: number) =>
          (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      let darkest = 1;
      for (let k = 0; k < d.length; k += 4)
        darkest = Math.min(
          darkest,
          0.2126 * part(d[k]!) +
            0.7152 * part(d[k + 1]!) +
            0.0722 * part(d[k + 2]!),
        );
      return (
        (darkest + 0.05) /
        (0.2126 * part(23) + 0.7152 * part(18) + 0.0722 * part(43) + 0.05)
      );
    }, shot);
    if (contrast < worst) {
      worst = contrast;
      at = top;
    }
  }
  expect(worst, `lowest contrast, at ${Math.round(at)}px`).toBeGreaterThan(4.5);
});
