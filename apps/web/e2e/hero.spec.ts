import { expect, test } from '@playwright/test';

const lens = 'Move the lens over the bill';

test('the main button leads to the evidence section', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Check a sample bill' }).first().click();
  await expect(page).toHaveURL(/#evidence$/);
  await expect(page.locator('#evidence h2')).toBeInViewport();
});

test('totals come from the sample bill', async ({ page }) => {
  await page.goto('/');
  const total = page.getByTestId('hero-total');
  await expect(total).toContainText('$129.40');
  await expect(total).toContainText('4 of 8 lines');
});

test('the lens moves by keyboard and the finding follows it', async ({ page }) => {
  await page.goto('/');
  const slider = page.getByRole('slider', { name: lens });
  const finding = page.getByTestId('hero-finding');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Pallet storage, 42. Billed $756.00, agreed $630.00');
  await expect(finding).toContainText('+$126.00');
  await slider.focus();
  await page.keyboard.press('ArrowDown');
  await expect(slider).toHaveAttribute('aria-valuetext', 'Return handling. Billed $5.75, agreed $5.75');
  await expect(finding).toContainText('Matches the contract');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowUp');
  await expect(slider).toHaveAttribute('aria-valuenow', '1');
});

test('reduced motion shows the finished state at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByTestId('hero-finding')).toHaveCSS('opacity', '1', { timeout: 300 });
});

test('without WebGL the heading, button and a real bill are visible', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (original as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Check a sample bill' }).first()).toBeVisible();
  const bill = page.getByTestId('bill-fallback');
  await expect(bill).toBeVisible();
  await expect(bill).toContainText('$756.00');
});

test('the bill does not trap touch scrolling', async ({ page }) => {
  await page.goto('/');
  const touch = await page.getByTestId('lens-area').evaluate(el => getComputedStyle(el).touchAction);
  expect(['auto', 'manipulation', 'pan-y']).toContain(touch);
});
