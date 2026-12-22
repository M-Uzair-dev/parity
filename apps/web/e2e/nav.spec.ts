import { expect, test } from '@playwright/test';

test('links reach their sections', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const [name, id] of [['How it works', 'how'], ['Evidence', 'evidence'], ['Accuracy', 'accuracy']] as const) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(page.locator(`#${id} h2`).first()).toBeInViewport();
  }
});

test('the bar bends the page behind it, and stays clear in the middle', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'bending live content is a Chromium feature');
  await page.goto('/');
  await page.waitForSelector('nav [data-bending]');
  await page.addStyleTag({ content: `
    main, footer { visibility: hidden !important }
    body { background: repeating-linear-gradient(90deg, #17122b 0 8px, #fff 8px 16px) fixed !important }
    nav a { visibility: hidden !important }` });
  const box = (await page.locator('nav').boundingBox())!;
  const clip = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  const withBar = (await page.screenshot({ clip })).toString('base64');
  await page.addStyleTag({ content: 'nav { display: none !important }' });
  const without = (await page.screenshot({ clip })).toString('base64');

  const change = await page.evaluate(async ([a, b]) => {
    const load = async (d: string) => {
      const img = new Image(); img.src = `data:image/png;base64,${d}`; await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!; c.drawImage(img, 0, 0);
      return c.getImageData(0, 0, img.width, img.height);
    };
    const [p, q] = await Promise.all([load(a!), load(b!)]);
    const mean = (x0: number, x1: number, y0: number, y1: number) => {
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, n++) { const i = (y * p.width + x) * 4; sum += Math.abs(p.data[i]! - q.data[i]!) / 255; }
      return sum / n;
    };
    const midY = p.height >> 1, midX = p.width >> 1;
    return { edge: mean(4, 18, midY - 10, midY + 10), middle: mean(midX - 40, midX + 40, midY - 1, midY + 1) };
  }, [withBar, without]);
  expect(change.edge).toBeGreaterThan(0.15);
  expect(change.middle).toBeLessThan(0.03);
});

test('no running text sits behind a label', async ({ page }) => {
  test.setTimeout(30_000);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const clashes: string[] = [];
  for (let i = 0; i <= 20; i++) {
    await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), (height * i) / 20);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    clashes.push(...await page.evaluate(() => {
      const bar = document.querySelector('nav[aria-label="Main"]')!.getBoundingClientRect();
      const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent!.trim()) continue;
        const el = n.parentElement!;
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('.sr-only, [data-scene="webgl"] [data-testid="bill-fallback"]')) continue;
        const range = document.createRange(); range.selectNodeContents(n);
        const hit = [...range.getClientRects()].some(r => r.right > bar.left + 20 && r.left < bar.right - 20 && r.bottom > bar.top + 12 && r.top < bar.bottom - 12);
        if (!hit) continue;
        let masked = false;
        for (let p: Element | null = el; p; p = p.parentElement) if (getComputedStyle(p).maskImage.includes('gradient')) masked = true;
        if (!masked) found.push(n.textContent!.trim().slice(0, 40));
      }
      return found;
    }));
  }
  expect([...new Set(clashes)]).toEqual([]);
});
