const { expect, test } = require('@playwright/test');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

test('portfolio walkthrough changes scenarios and fits a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(pathToFileURL(resolve('portfolio-site/index.html')).href);
  await expect(page.getByRole('heading', { name: /Every purchase/ })).toBeVisible();
  const exception = page.getByRole('button', { name: /Review a mismatch/ });
  await exception.focus();
  await page.keyboard.press('Enter');
  await expect(exception).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Review a mismatch' })).toBeVisible();
  const evidence = page.getByRole('img', { name: /billed units exceed received units/ });
  await evidence.scrollIntoViewIfNeeded();
  await expect.poll(() => evidence.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('deployed CAP preview opens the synthetic exception and analytics without sign-in', async ({ page }) => {
  const previewUrl = process.env.ENTERPRISEOS_PREVIEW_URL;
  test.skip(!previewUrl, 'Provide the workbench URL for a deployed preview smoke check.');
  test.setTimeout(120_000);
  await page.goto(previewUrl, { timeout: 90_000 });
  await expect(page.getByRole('heading', { name: 'Purchasing overview' })).toBeVisible();
  await expect(page.getByText('Read-only demo', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch account' })).toHaveCount(0);
  await page.getByRole('button', { name: 'INV-DEMO-01', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Invoices', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'INV-DEMO-01', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Invoice INV-DEMO-01', exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Invoice items' })).toBeVisible();
  await expect(page.getByText('Line 1: billed units exceed received units.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review exception' })).toHaveCount(0);
  await page.getByRole('navigation').getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Procurement analytics' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
});
