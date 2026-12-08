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
