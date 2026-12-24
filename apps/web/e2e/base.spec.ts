import { expect, test } from "@playwright/test";

test("page has the brand basics", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(
    "Parity: your bills, checked against what you agreed",
  );
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(241, 245, 248)",
  );
  await expect(page.locator("body")).toHaveCSS("color", "rgb(23, 18, 43)");
});

test("nothing scrolls sideways on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
