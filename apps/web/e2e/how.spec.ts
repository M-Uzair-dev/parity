import { expect, test } from "@playwright/test";

const steps = [
  "Upload the contract",
  "Approve the rules",
  "Check the bill",
  "Send the dispute",
];

test("the four steps are always real content, in order", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#how ol h3")).toHaveText(steps);
});

test("scrolling to a step makes it current and shows its screen", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "phones show each screen inline");
  await page.goto("/");
  for (const [i, name] of steps.entries()) {
    const step = page.locator("#how ol > li").nth(i);
    await step.evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(step).toHaveAttribute("aria-current", "step");
    await expect(page.locator(`#how [data-screen="${i}"]`)).toHaveCSS(
      "opacity",
      "1",
    );
    await expect(
      page.locator('#how [data-screen][data-on="true"]'),
    ).toHaveCount(1);
    expect(name).toBeTruthy();
  }
});

test("on a phone every step carries its own screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("#how ol [data-inline-screen]")).toHaveCount(4);
  for (const screen of await page.locator("#how ol [data-inline-screen]").all())
    await expect(screen).toBeVisible();
});
