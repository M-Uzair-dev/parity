import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Needs the API running. The contract is a stand-in, so no AI is used. */
test("columns are chosen on a preview of the file", async ({ page }) => {
  test.setTimeout(40_000);
  await page.route("**/api/contracts", (route) =>
    route.fulfill({
      json: [
        {
          id: "c1",
          status: "active",
          createdAt: "2026-12-22",
          vendor: {
            id: "v1",
            name: "Harbourline",
            billColumns: {},
            orderColumns: {},
          },
          _count: { rules: 1, bills: 0 },
          files: [],
        },
      ],
    }),
  );
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/bills/new");
  await page
    .getByLabel("Bill", { exact: true })
    .setInputFiles({
      name: "bill.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Ref,What we did,How many,Total\nMF-1,PICKPACK,2,3.50\n,STORAGE,26,520.00\n",
      ),
    });

  const table = page.getByRole("region", { name: "Bill columns" });
  await expect(table.getByRole("row").nth(1)).toHaveText(
    "RefWhat we didHow manyTotal",
  );
  await expect(table.getByRole("row").nth(3)).toHaveText("STORAGE26520.00");
  await expect(
    table.getByText("choose the description and quantity"),
  ).toBeVisible();
  await expect(table.getByLabel("What is the column Total?")).toHaveValue(
    "total",
  );
  await table
    .getByLabel("What is the column What we did?")
    .selectOption("label");
  await table.getByLabel("What is the column Ref?").selectOption("quantity");
  await table
    .getByLabel("What is the column How many?")
    .selectOption("quantity");
  await expect(table.getByLabel("What is the column Ref?")).toHaveValue("");
  await expect(table.getByText("all needed columns found")).toBeVisible();
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/12-columns.png`,
      fullPage: true,
    });
});

test("sample files can be opened before they are used", async ({ page }) => {
  test.setTimeout(40_000);
  await page.route("**/api/contracts", (route) =>
    route.fulfill({
      json: [
        {
          id: "c1",
          status: "active",
          createdAt: "2026-12-22",
          vendor: {
            id: "v1",
            name: "Northdock",
            billColumns: {},
            orderColumns: {},
          },
          _count: { rules: 1, bills: 0 },
          files: [],
        },
      ],
    }),
  );
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app$/);
  const shot = async (name: string) => {
    if (process.env.SHOTS) {
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    }
  };

  await page.goto("/app/contracts/new?sample");
  await page
    .getByRole("button", { name: "Open northdock-contract.pdf" })
    .click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Open in a new tab" }),
  ).toHaveAttribute("href", /^blob:/);
  await shot("20-contract-open");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto("/app/bills/new?sample");
  for (const [file, rows, last] of [
    ["northdock-invoice-20931.csv", 166, "166"],
    ["orders-2026-03.csv", 0, ""],
  ] as const) {
    await page.getByRole("button", { name: `Open ${file}` }).click();
    const table = page.getByRole("dialog").getByRole("region", { name: file });
    await expect(table.getByRole("row").nth(1)).toContainText("10410");
    if (rows) {
      await expect(table.getByRole("row")).toHaveCount(rows + 1);
      await expect(table.getByRole("row").last()).toContainText(last);
    }
    await page.waitForTimeout(400); // the window has faded in
    const { violations } = await new AxeBuilder({ page })
      .include("dialog[open]")
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await shot(`21-${file}`);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close" })
      .click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await shot("22-bill-form");
});
