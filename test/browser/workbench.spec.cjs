const { expect, test } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const start = require('../../server');

let server;
let base;

test.beforeAll(async () => {
  server = await start({ port: 0, in_memory: true });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (cds.db) await cds.db.disconnect();
});

async function startDemo(page) {
  await page.goto(base + '/workbench/');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Requisitions', exact: true })).toBeVisible();
}

async function switchAccount(page, role) {
  await page.getByRole('button', { name: 'Switch account' }).click();
  await page.getByRole('dialog').getByRole('combobox', { name: 'Demo account', exact: true }).selectOption(role);
  await page.getByRole('button', { name: 'Switch', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Requisitions', exact: true })).toBeVisible();
}

async function openSection(page, name) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

async function confirm(page, name) {
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('runs the procurement workflow through the workbench and isolates Harbor data', async ({ page }, info) => {
  const browserErrors = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  const title = 'Factory floor tooling';
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  await startDemo(page);
  await page.getByRole('button', { name: 'New requisition' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Supplier').selectOption({ label: 'Northline Industrial' });
  await page.getByLabel('Item', { exact: true }).fill('Calibrated hose clamps');
  await page.getByLabel('Quantity', { exact: true }).fill('3');
  await page.getByLabel('Unit price').fill('31.75');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved.');
  await page.getByRole('button', { name: title, exact: true }).click();
  await confirm(page, 'Submit requisition');
  await expect(page.getByRole('status')).toHaveText('Requisition submitted.');

  await switchAccount(page, 'approver');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Approve requisition' }).click();
  await expect(page.getByRole('status')).toHaveText('Requisition approved.');

  await switchAccount(page, 'buyer');
  await page.getByRole('button', { name: title, exact: true }).click();
  await confirm(page, 'Issue purchase order');
  await expect(page.getByRole('status')).toHaveText('Purchase order issued.');

  await switchAccount(page, 'receiver');
  await openSection(page, 'Purchase orders');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('button', { name: 'Record receipt' }).click();
  await page.getByLabel('Supplier receipt reference').fill(`GR-${suffix}-1`);
  await page.getByLabel('Received units').fill('2');
  await page.getByRole('button', { name: 'Post receipt' }).click();
  await expect(page.getByRole('status')).toHaveText('Goods receipt posted.');

  await switchAccount(page, 'ap');
  await openSection(page, 'Purchase orders');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('button', { name: 'Register invoice' }).click();
  await page.getByLabel('Supplier invoice reference').fill(`INV-${suffix}`);
  await page.getByRole('button', { name: 'Register invoice' }).click();
  await expect(page.getByRole('status')).toHaveText('Invoice registered with exceptions.');
  await openSection(page, 'Invoices');
  await page.getByRole('button', { name: `INV-${suffix}` }).click();
  await expect(page.getByText('Line 1: billed units exceed received units.')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await openSection(page, 'Policy assistant');
  await page.getByLabel('Policy question').fill('Which policy covers duplicate invoice references?');
  await page.getByRole('button', { name: 'Find policy' }).click();
  await expect(page.getByText('AP-04 · Duplicate invoice references')).toBeVisible();

  await switchAccount(page, 'receiver');
  await openSection(page, 'Purchase orders');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('button', { name: 'Record receipt' }).click();
  await page.getByLabel('Supplier receipt reference').fill(`GR-${suffix}-2`);
  await page.getByLabel('Received units').fill('1');
  await page.getByRole('button', { name: 'Post receipt' }).click();
  await expect(page.getByRole('status')).toHaveText('Goods receipt posted.');

  await switchAccount(page, 'ap');
  await openSection(page, 'Invoices');
  await page.getByRole('button', { name: `INV-${suffix}` }).click();
  await page.getByRole('button', { name: 'Review exception' }).click();
  await page.getByLabel('Correction reason').fill('Final shipment posted and confirmed.');
  await page.getByRole('button', { name: 'Reconcile invoice' }).click();
  await expect(page.getByRole('status')).toHaveText('Invoice reconciled.');
  await expect(page.getByRole('table').getByText('Matched', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('matched-invoice.png') });

  await switchAccount(page, 'harbor');
  await expect(page.getByText('Harbor Supply Co.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: title })).toHaveCount(0);
  assertClean(browserErrors);
});

test('fits a mobile viewport and supports keyboard entry', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startDemo(page);
  await page.getByRole('button', { name: 'New requisition' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('mobile-workbench.png') });
});

test('loads the real Fiori elements report with authenticated OData metadata', async ({ browser }) => {
  test.skip(process.env.ENTERPRISEOS_TEST_FIORI !== '1', 'Enable online SAPUI5 CDN verification explicitly.');
  const context = await browser.newContext({
    httpCredentials: { username: 'demo.auditor', password: 'workbench-demo', origin: base },
  });
  try {
    const page = await context.newPage();
    const faults = [];
    page.on('pageerror', error => faults.push(error.message));
    const title = 'Fiori report verification';
    const seed = await context.request.post(base + '/odata/v4/procurement/createRequisition', {
      headers: { Authorization: 'Basic ' + Buffer.from('demo.requester:workbench-demo').toString('base64') },
      data: {
        title, supplierID: '180e6aaa-8893-4d4e-a2cb-6034ff982110', currency: 'INR',
        lines: [{ description: 'Fixture item', quantity: 1, unitPrice: '25.00' }],
      },
    });
    expect(seed.ok()).toBeTruthy();
    const metadata = page.waitForResponse(response => response.url().startsWith(base) && response.url().includes('$metadata') && response.ok());
    await page.goto(base + '/fiori/', { waitUntil: 'domcontentloaded' });
    await metadata;
    await expect(page.getByRole('button', { name: 'Go', exact: true }).first()).toBeVisible({ timeout: 25000 });
    await expect(page.getByText(title, { exact: true })).toBeInViewport();
    const requisition = page.getByRole('row').filter({ hasText: title });
    await requisition.getByRole('button', { name: /navigation/i }).click();
    await expect(page.getByText('Decision note', { exact: true })).toBeVisible();
    assertClean(faults);
  } finally {
    await context.close();
  }
});

function assertClean(errors) {
  expect(errors).toEqual([]);
}
