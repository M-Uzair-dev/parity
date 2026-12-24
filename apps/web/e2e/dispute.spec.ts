import { expect, test } from "@playwright/test";

const email = (page: import("@playwright/test").Page) =>
  page.getByRole("textbox", { name: "Dispute email" });
test.beforeEach(({ page }) => page.goto("/"));

test("every draft is different and claims the same total", async ({ page }) => {
  const seen = new Set([await email(page).inputValue()]);
  for (const name of ["Simpler", "Shorter", "Firmer", "Friendlier"]) {
    await page.getByRole("button", { name, exact: true }).click();
    seen.add(await email(page).inputValue());
  }
  expect(seen.size).toBe(5);
  for (const text of seen) {
    expect(text).toContain("$129.40");
    expect(text.match(/total[^.]*?\$([\d,.]+\d)/i)?.[1] ?? "129.40").toBe(
      "129.40",
    );
  }
});

test("your own edits come back with Undo", async ({ page }) => {
  await email(page).fill("My own words, $129.40.");
  await page.getByRole("button", { name: "Firmer", exact: true }).click();
  await expect(email(page)).not.toHaveValue("My own words, $129.40.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(email(page)).toHaveValue("My own words, $129.40.");
});

test("a changed amount gives a warning, not a block", async ({ page }) => {
  await email(page).fill("You owe us $200.00.");
  await expect(
    page.getByText("This doesn\u2019t match your findings ($129.40)."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy email" })).toBeEnabled();
});

test("copy puts the visible text on the clipboard", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy email" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(
    (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(
      "\r",
      "",
    ),
  ).toBe(await email(page).inputValue());
});

test("a refused clipboard selects the text and says what to press", async ({
  page,
}) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("no")) },
    }),
  );
  await page.getByRole("button", { name: "Copy email" }).click();
  await expect(page.getByText("Press Ctrl+C to copy")).toBeVisible();
  const [start, end, length] = await email(page).evaluate(
    (el: HTMLTextAreaElement) => [
      el.selectionStart,
      el.selectionEnd,
      el.value.length,
    ],
  );
  expect([start, end]).toEqual([0, length]);
});
