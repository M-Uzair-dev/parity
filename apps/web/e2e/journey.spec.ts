import { expect, test } from '@playwright/test';

/** The whole product, with the real API and the real AI. Needs the API running and a GOOGLE_API_KEY. */
const shots = process.env.SHOTS;

test('a guest checks a bill, disputes it, gets the credit and keeps the account', async ({ page }) => {
  test.setTimeout(170_000);
  const problems: string[] = [];
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', e => problems.push(e.message));
  const slow = { timeout: 45_000 };
  const shot = async (name: string) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); } };

  await page.goto('/sign-in');
  await shot('01-sign-in');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('heading', { name: 'Start with your warehouse contract' })).toBeVisible();
  await shot('02-start');

  await page.getByRole('link', { name: 'Use the sample contract' }).click();
  await expect(page.getByText('northdock-contract.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Read the contract' }).click();
  await expect(page.getByRole('heading', { name: 'One clause can be read in two ways' })).toBeVisible(slow);
  await shot('03-rules');
  await expect(page.getByRole('button', { name: /^Confirm \d+ prices$/ })).toBeDisabled();
  await page.getByRole('button', { name: /only|first 100|above/i }).first().click();
  await page.getByRole('button', { name: /^Confirm \d+ prices$/ }).click();
  await page.getByRole('link', { name: 'Check a bill' }).click();

  await page.getByRole('button', { name: 'Use a sample bill' }).click();
  await expect(page.getByText('all needed columns found')).toHaveCount(2);
  await shot('04-new-bill');
  await page.getByRole('button', { name: 'Check this bill' }).click();
  await expect(page.getByRole('heading', { name: 'What do these labels mean?' })).toBeVisible(slow);
  await expect(page.getByLabel('ACCT-REVIEW')).toHaveValue('-');
  await shot('05-labels');
  await page.getByRole('button', { name: 'Confirm and check the bill' }).click();
  await expect(page.getByText('$145.16').first()).toBeVisible(slow);
  await expect(page.getByTestId('line-proof')).toContainText('$630.00');
  await shot('06-results');

  await page.getByRole('button', { name: 'Write the dispute email' }).click();
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(/\$145\.16/, slow);
  await shot('07-dispute');
  await page.getByLabel('Email', { exact: true }).press('End');
  await page.getByLabel('Email', { exact: true }).pressSequentially(' Thank you.');
  await expect(page.getByText('Edited by you, saved')).toBeVisible();
  await page.getByRole('button', { name: 'I’ve sent it' }).click();
  await page.getByLabel('Paste their reply').fill('Hello, you are right about all of it. We will credit the full amount on the April invoice.');
  await shot('08-waiting');
  await page.getByRole('button', { name: 'Read the reply' }).click();
  await expect(page.getByText('$145.16 agreed')).toBeVisible(slow);

  await page.getByRole('link', { name: 'Add the next bill' }).click();
  await page.getByRole('button', { name: 'Use a sample bill' }).click();
  await expect(page.getByLabel('Invoice number')).toHaveValue('21044');
  await page.getByRole('button', { name: 'Check this bill' }).click();
  await expect(page.getByText('Credits given back')).toBeVisible(slow);
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await expect(page.getByText('Closed the dispute for bill 20931: $145.16 recovered')).toBeVisible();
  await shot('09-overview');

  await page.getByRole('link', { name: 'Save your work' }).click();
  await page.getByLabel('Name').fill('Test Person');
  await page.getByLabel('Email').fill(`test-${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Test Person')).toBeVisible();
  await expect(page.getByRole('link', { name: '20931', exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
