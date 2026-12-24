import { expect, test } from "@playwright/test";

test("four mistakes, in order", async ({ page }) => {
  await page.goto("/");
  const section = page.getByTestId("mistakes");
  await expect(section.locator("h2")).toHaveText(
    "Small mistakes, repeated thousands of times.",
  );
  await expect(section.locator("h3")).toHaveText([
    "An old price",
    "A wrong quantity",
    "The same charge twice",
    "A fee nobody agreed to",
  ]);
});

test("the quantity drawing shows 12 cartons, 3 of them never needed", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("[data-carton]")).toHaveCount(12);
  await expect(page.locator('[data-carton="extra"]')).toHaveCount(3);
});
