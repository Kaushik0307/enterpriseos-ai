const { expect, test } = require('@playwright/test');

test('signed-in role opens a record page, reloads its link and can open its authorized form', async ({ page }) => {
  test.skip(!process.env.ENTERPRISEOS_WORKSPACE_URL, 'Set the dedicated local workspace URL and requester credentials.');
  await page.goto(process.env.ENTERPRISEOS_WORKSPACE_URL);
  await page.getByLabel('Username').fill('ananya.rao');
  await page.getByLabel('Password').fill(process.env.ENTERPRISEOS_REQUESTER_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Purchasing overview' })).toBeVisible();
  await expect(page.getByText('Ananya Rao', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activity log', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'DEMO-02 Nashik safety restock', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'DEMO-02 Nashik safety restock' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Requisition items' })).toBeVisible();
  await expect(page).toHaveURL(/#requisitions\/[a-f\d-]{36}$/i);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'DEMO-02 Nashik safety restock' })).toBeVisible();
  await page.getByRole('button', { name: '← Requisitions' }).click();
  await page.getByRole('button', { name: 'New requisition', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
