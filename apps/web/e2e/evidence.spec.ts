import { expect, test, type Page } from "@playwright/test";

const amount = (page: Page, label: string) =>
  page
    .locator("#evidence")
    .getByRole("textbox", { name: `Billed amount for ${label}` });
const total = (page: Page) => page.getByTestId("evidence-total");
test.beforeEach(({ page }) => page.goto("/"));

test("starts with the sample total, announced politely", async ({ page }) => {
  await expect(total(page)).toContainText("$129.40");
  await expect(total(page)).toHaveAttribute("aria-live", "polite");
});

test("correcting a price removes its overcharge", async ({ page }) => {
  await amount(page, "line 2").fill("630.00");
  await expect(total(page)).toContainText("$3.40");
});

test("commas are fine", async ({ page }) => {
  await amount(page, "line 2").fill("1,234.50");
  await expect(total(page)).toContainText("$607.90");
});

for (const bad of ["abc", "-5", ""])
  test(`"${bad}" asks for a real amount and keeps the last total`, async ({
    page,
  }) => {
    await amount(page, "line 2").fill("630.00");
    await amount(page, "line 2").fill(bad);
    await expect(
      page.locator("#evidence").getByText("Enter an amount such as 3.30"),
    ).toBeVisible();
    await expect(amount(page, "line 2")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(total(page)).toContainText("$3.40");
    await expect(page.locator("body")).not.toContainText("NaN");
  });

test("selecting a line shows its clause, page and working", async ({
  page,
}) => {
  await amount(page, "line 1").focus();
  const proof = page.getByTestId("proof");
  await expect(proof).toContainText(
    "Pick and pack is $2.50 for the first item and $0.40 for each additional item.",
  );
  await expect(proof).toContainText("Page 4");
  await expect(proof).toContainText("$2.50 + 2 x $0.40 = $3.30");
  await expect(proof).toContainText("$0.25");
});

test("a fee with no clause is for review, never $0.00", async ({ page }) => {
  await amount(page, "line 8").focus();
  const proof = page.getByTestId("proof");
  await expect(proof).toContainText("No contract basis");
  await expect(proof).not.toContainText("$0.00");
});

test("undercharges are shown but not added to the total", async ({ page }) => {
  await amount(page, "line 2").fill("600.00");
  await expect(total(page)).toContainText("$3.40");
  await expect(page.getByTestId("proof")).toContainText("$30.00 under");
});

test("reset restores the sample", async ({ page }) => {
  await amount(page, "line 2").fill("630.00");
  await page
    .locator("#evidence")
    .getByRole("button", { name: "Reset" })
    .click();
  await expect(amount(page, "line 2")).toHaveValue("756.00");
  await expect(total(page)).toContainText("$129.40");
});
