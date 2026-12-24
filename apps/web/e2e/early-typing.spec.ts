import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // a slow connection: the page is readable and editable before its scripts arrive
  await page.route("**/*.js*", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
});

test("words typed before the page finishes loading are kept", async ({
  page,
}) => {
  const email = page.getByRole("textbox", { name: "Dispute email" });
  await email.fill("My own words, $129.40.");
  await page.waitForSelector('[data-scene="webgl"], [data-scene="none"]');
  await expect(email).toHaveValue("My own words, $129.40.");
  await page.getByRole("button", { name: "Firmer", exact: true }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(email).toHaveValue("My own words, $129.40.");
});

test("an amount typed before the page finishes loading is counted", async ({
  page,
}) => {
  await page
    .getByRole("textbox", { name: "Billed amount for line 2" })
    .fill("630.00");
  await page.waitForSelector('[data-scene="webgl"], [data-scene="none"]');
  await expect(page.getByTestId("evidence-total")).toContainText("$3.40");
});
