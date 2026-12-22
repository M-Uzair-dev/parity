import { expect, test } from '@playwright/test';

/** Needs the API running. The contract is a stand-in, so no AI is used. */
test('columns are chosen on a preview of the file', async ({ page }) => {
  test.setTimeout(40_000);
  await page.route('**/api/contracts', route => route.fulfill({ json: [{ id: 'c1', status: 'active', createdAt: '2026-12-22', vendor: { id: 'v1', name: 'Harbourline', billColumns: {}, orderColumns: {} }, _count: { rules: 1, bills: 0 }, files: [] }] }));
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto('/app/bills/new');
  await page.getByLabel('Bill', { exact: true }).setInputFiles({ name: 'bill.csv', mimeType: 'text/csv', buffer: Buffer.from('Ref,What we did,How many,Total\nMF-1,PICKPACK,2,3.50\n,STORAGE,26,520.00\n') });

  const table = page.getByRole('region', { name: 'Bill columns' });
  await expect(table.getByRole('row').nth(1)).toHaveText('RefWhat we didHow manyTotal');
  await expect(table.getByRole('row').nth(3)).toHaveText('STORAGE26520.00');
  await expect(table.getByText('choose the description and quantity')).toBeVisible();
  await expect(table.getByLabel('What is the column Total?')).toHaveValue('total');
  await table.getByLabel('What is the column What we did?').selectOption('label');
  await table.getByLabel('What is the column Ref?').selectOption('quantity');
  await table.getByLabel('What is the column How many?').selectOption('quantity');
  await expect(table.getByLabel('What is the column Ref?')).toHaveValue('');
  await expect(table.getByText('all needed columns found')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/12-columns.png`, fullPage: true });
});
