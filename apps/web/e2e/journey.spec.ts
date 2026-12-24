import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The whole product, with the real API and the real AI. Needs the API running and a GOOGLE_API_KEY. */
const shots = process.env.SHOTS;
// The free AI allowance is counted per minute, so these tests run one after the other and can wait out a full minute.
const slow = { timeout: 75_000 };
test.describe.configure({ mode: "default" });

/** Each finished screen is checked for accessibility, sideways scrolling and, when SHOTS is set, photographed. */
async function look(page: Page, name: string) {
  await page.waitForTimeout(300);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => Number(a.effect?.getComputedTiming().endTime) < 2000)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect
    .soft(
      violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .slice(0, 3)
            .map((n) => n.target)
            .join(" | ")}`,
      ),
      name,
    )
    .toEqual([]);
  const cut = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "main :is(p, h1, h2, h3, a, button, input, select, textarea, dd, li)",
      ),
    ]
      .filter((e) => {
        const { width, right } = e.getBoundingClientRect();
        return (
          width > 1 && right > innerWidth + 1 && !e.closest("[data-scrolls]")
        );
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? "").slice(0, 40)}`),
  );
  expect.soft(cut, `${name} is cut off at the side`).toEqual([]);
}
async function readSample(page: Page) {
  await page.goto("/app/contracts/new?sample");
  await expect(page.getByText("northdock-contract.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Read the contract" }).click();
  await expect(
    page.getByRole("heading", { name: "One clause can be read in two ways" }),
  ).toBeVisible(slow);
}

test("a guest checks a bill, disputes it, gets the credit and keeps the account", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  const shot = (name: string) => look(page, name);

  await page.goto("/sign-in");
  await shot("01-sign-in");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(
    page.getByRole("heading", { name: "Start with your warehouse contract" }),
  ).toBeVisible();
  await shot("02-start");

  await page.getByRole("link", { name: "Use the sample contract" }).click();
  await expect(page.getByText("northdock-contract.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Read the contract" }).click();
  await expect(
    page.getByRole("heading", { name: "One clause can be read in two ways" }),
  ).toBeVisible(slow);
  await shot("03-rules");
  await expect(
    page.getByRole("button", { name: /^Confirm \d+ prices$/ }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: /only|first 100|above/i })
    .first()
    .click();
  await page.getByRole("button", { name: /^Confirm \d+ prices$/ }).click();
  await page.getByRole("link", { name: "Check a bill" }).click();

  await page.getByRole("button", { name: "Use a sample bill" }).click();
  await expect(page.getByText("all needed columns found")).toHaveCount(2);
  await shot("04-new-bill");
  await page.getByRole("button", { name: "Check this bill" }).click();
  await expect(
    page.getByRole("heading", { name: "What do these labels mean?" }),
  ).toBeVisible(slow);
  await expect(page.getByLabel("ACCT-REVIEW")).toHaveValue("-");
  await shot("05-labels");
  await page
    .getByRole("button", { name: "Confirm and check the bill" })
    .click();
  await expect(page.getByText("$145.16").first()).toBeVisible(slow);
  await expect(
    page.getByTestId("line-proof").filter({ visible: true }),
  ).toContainText("$630.00");
  await shot("06-results");

  const bill = page.url().split("/").at(-1);
  await page.getByRole("button", { name: "Write the dispute email" }).click();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    /\$145\.16/,
    slow,
  );
  const dispute = page.url().split("/").at(-1);
  await shot("07-dispute");
  await page.getByLabel("Email", { exact: true }).press("End");
  await page
    .getByLabel("Email", { exact: true })
    .pressSequentially(" Thank you.");
  await expect(page.getByText("Edited by you, saved")).toBeVisible();
  await page.getByRole("button", { name: "I’ve sent it" }).click();
  await page
    .getByLabel("Paste their reply")
    .fill(
      "Hello, you are right about all of it. We will credit the full amount on the April invoice.",
    );
  await shot("08-waiting");
  await page.getByRole("button", { name: "Read the reply" }).click();
  await expect(page.getByText("$145.16 agreed")).toBeVisible(slow);

  await page.getByRole("link", { name: "Add the next bill" }).click();
  await page.getByRole("button", { name: "Use a sample bill" }).click();
  await expect(page.getByLabel("Invoice number")).toHaveValue("21044");
  await page.getByRole("button", { name: "Check this bill" }).click();
  await expect(page.getByText("Credits given back")).toBeVisible(slow);
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(
    page.getByText("Closed the dispute for bill 20931: $145.16 recovered"),
  ).toBeVisible();
  await shot("09-overview");

  await page.getByRole("link", { name: "Save your work" }).click();
  await page.getByLabel("Name").fill("Test Person");
  await page.getByLabel("Email").fill(`test-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("a long password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Save your work" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("link", { name: "20931", exact: true }),
  ).toBeVisible();
  expect(problems).toEqual([]);

  // Somebody else, signed in and holding the right addresses, gets nothing.
  const stranger = await playwright.request.newContext({ baseURL });
  await stranger.post("/api/auth/guest");
  const mine = (await (await page.request.get("/api/contracts")).json())[0].id;
  for (const path of [
    `contracts/${mine}`,
    `bills/${bill}`,
    `bills/${bill}/lines`,
    `bills/${bill}/original`,
    `bills/${bill}/evidence.csv`,
    `disputes/${dispute}`,
  ]) {
    expect((await page.request.get(`/api/${path}`)).status(), path).toBe(200);
    expect((await stranger.get(`/api/${path}`)).status(), path).toBe(404);
  }
  for (const path of [`contracts/${mine}`, `bills/${bill}`])
    expect((await stranger.delete(`/api/${path}`)).status(), path).toBe(404);
  expect(
    (
      await stranger.post(`/api/disputes/${dispute}/close`, {
        data: { amount: "0" },
      })
    ).status(),
  ).toBe(404);
  for (const path of ["contracts", "bills", "disputes"])
    expect(await (await stranger.get(`/api/${path}`)).json(), path).toEqual([]);
  await stranger.dispose();
});

test("a price change is used from its start date", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(
    page.getByRole("heading", { name: "Start with your warehouse contract" }),
  ).toBeVisible();
  await readSample(page);
  await page
    .getByRole("button", { name: /only|first 100|above/i })
    .first()
    .click();
  await page.getByRole("button", { name: /^Confirm \d+ prices$/ }).click();
  await page.getByRole("button", { name: "Add a price change" }).click();
  await page.getByRole("button", { name: "Use the sample" }).click();
  await page.getByRole("button", { name: "Read the change" }).click();
  await expect(page.getByText("$16.00 per pallet")).toBeVisible(slow);
  await expect(page.getByText("Until Mar 31, 2026")).toHaveCount(2);
  await expect(page.getByText("From Apr 1, 2026")).toHaveCount(2);
  await look(page, "10-price-change");
  await page.getByRole("button", { name: /^Confirm \d+ prices$/ }).click();
  const id = page.url().split("/").at(-1);

  // The April bill uses the new prices, so nothing on it is overcharged.
  const file = async (name: string, mimeType = "text/csv") => ({
    name,
    mimeType,
    buffer: await (await page.request.get(`/samples/${name}`)).body(),
  });
  await expect(page.getByRole("link", { name: "Check a bill" })).toBeVisible();
  const sent = await page.request.post("/api/bills", {
    multipart: {
      contractId: id!,
      number: "21044",
      date: "2026-04-30",
      bill: await file("northdock-invoice-21044.csv"),
      orders: await file("orders-2026-04.csv"),
      columns: JSON.stringify({
        label: "Service Code",
        quantity: "Qty",
        total: "Amount",
        orderId: "Order ID",
        date: "Service Date",
      }),
      orderColumns: JSON.stringify({ orderId: "Order ID", items: "Items" }),
    },
  });
  expect(sent.ok(), await sent.text()).toBe(true);
  await page.goto(`/app/bills/${(await sent.json()).id}`);
  await page
    .getByRole("button", { name: "Confirm and check the bill" })
    .click(slow);
  await expect(
    page.getByRole("heading", { name: "No overcharges on this bill" }),
  ).toBeVisible(slow);
  await look(page, "11-clean-bill");
});
