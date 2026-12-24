import { expect, test } from "@playwright/test";

test("questions open by keyboard", async ({ page }) => {
  await page.goto("/");
  const items = page.locator("#questions details");
  await expect(items).toHaveCount(4);
  for (const item of await items.all()) {
    await item.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(item).toHaveAttribute("open", "");
  }
});

test("every on-page link has a target", async ({ page }) => {
  await page.goto("/");
  const broken = await page.evaluate(() =>
    [...document.querySelectorAll('a[href^="#"]')]
      .map((a) => a.getAttribute("href")!)
      .filter((h) => !document.querySelector(h)),
  );
  expect(broken).toEqual([]);
});

test("no accuracy percentages are claimed", async ({ page }) => {
  await page.goto("/");
  expect(await page.locator("main").innerText()).not.toMatch(/\d\s?%/);
});

test("the sharing image is the right size", async ({ page, request }) => {
  await page.goto("/");
  const url = await page
    .locator('meta[property="og:image"]')
    .first()
    .getAttribute("content");
  const png = await (
    await request.get(new URL(url!).pathname + new URL(url!).search)
  ).body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("the droplets come to rest", async ({ page }) => {
  await page.goto("/");
  const scene = page.getByTestId("closing");
  await scene.scrollIntoViewIfNeeded();
  await expect(scene).not.toHaveAttribute("data-scene", "pending");
  test.skip(
    (await scene.getAttribute("data-scene")) === "none",
    "this browser build has no WebGL2",
  );
  const box = (await scene.boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 160);
  await page.mouse.move(box.x + 420, box.y + 200, { steps: 6 });
  await expect(scene).toHaveAttribute("data-motion", "moving");
  await expect(scene).toHaveAttribute("data-motion", "still", {
    timeout: 5000,
  });
});

test("the footer says who made it", async ({ page }) => {
  await page.goto("/");
  const maker = page.getByRole("link", { name: "Made by Uzair Manan" });
  await expect(maker).toHaveAttribute("href", "https://uzairmanan.com");
  await maker.scrollIntoViewIfNeeded();
  await expect(maker).toBeInViewport();
});
