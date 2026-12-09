const { expect, test } = require('@playwright/test');

test('a reviewer can start a private practice workspace and create a draft', async ({ page }) => {
  const url = process.env.ENTERPRISEOS_PRACTICE_URL;
  test.skip(!url, 'Set ENTERPRISEOS_PRACTICE_URL for the running browser demo.');
  test.setTimeout(120000);
  await page.goto(url, { timeout: 90000 });
  await expect(page.getByRole('heading', { name: 'Purchasing overview' })).toBeVisible();
  await page.getByRole('button', { name: 'Start testing', exact: true }).click();
  await expect(page.getByText('Practice mode', { exact: true })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Requisitions', exact: true }).click();
  await page.getByRole('button', { name: 'New requisition', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Review practice draft');
  await dialog.getByLabel('Supplier').selectOption({ label: 'Deccan Industrial Supplies' });
  await dialog.getByLabel('Item', { exact: true }).fill('Test safety latch');
  await dialog.getByLabel('Unit price').fill('200.00');
  await dialog.getByRole('button', { name: 'Save draft', exact: true }).click();
  await page.getByRole('button', { name: 'Review practice draft', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review practice draft' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to Approver', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Switch to Operator', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Purchasing overview' })).toBeVisible();
});
