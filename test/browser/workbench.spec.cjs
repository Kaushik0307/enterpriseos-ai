const { expect, test } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { join } = require('node:path');
const cds = require('@sap/cds');
const start = require('../../server');

let server;
let base;

test.beforeAll(async () => {
  process.env.ENTERPRISEOS_NOTIFICATION_WORKER = '1';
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
  await expect(page.getByRole('heading', { name: 'Purchasing overview', exact: true })).toBeVisible();
  await openSection(page, 'Requisitions');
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

async function evidence(page, name) {
  if (process.env.ENTERPRISEOS_QA_EVIDENCE === '1') {
    await page.screenshot({ path: join('docs', 'qa', 'evidence', name + '.png') });
  }
}

async function portfolioEvidence(page, name) {
  if (process.env.ENTERPRISEOS_PORTFOLIO_EVIDENCE === '1') {
    await page.screenshot({ path: join('portfolio-site', 'media', name + '.png'), animations: 'disabled' });
  }
}

test('offers both social providers alongside email codes when enabled', async ({ page }) => {
  await page.route('**/workbench/config', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), localDemo: false, signInRequired: true,
      managedAccounts: true, githubAccess: true, googleAccess: true, emailCodeAccess: true } });
  });
  await page.route('**/odata/v4/procurement/session()', route => route.fulfill({ status: 401 }));
  await page.route('**/workbench/auth/google', async route => {
    expect(route.request().postDataJSON()).toEqual({ invite: 'A'.repeat(43) });
    await route.fulfill({ status: 404, json: { error: { message: 'Google sign-in requires provider setup.' } } });
  });
  await page.goto(base + '/workbench/');
  await expect(page.getByRole('button', { name: 'Continue with GitHub' })).toBeVisible();
  await page.getByText('Join with an invitation', { exact: true }).click();
  await page.getByLabel('Invitation code').fill('A'.repeat(43));
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByText('Google sign-in requires provider setup.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with email' }).click();
  await expect(page.getByLabel('Email address')).toBeFocused();
  await page.getByRole('button', { name: 'Other sign-in options' }).click();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
});

test('opens sample data from the signed-in owner’s workspace menu', async ({ page }) => {
  const address = 'owner@example.test';
  const approverAddress = 'approver@example.test';
  const authorization = `Basic ${Buffer.from('demo.auditor:workbench-demo').toString('base64')}`;
  let signedIn = false;
  let sampleLoaded = false;
  const sample = { code: 'SAMPLE_0123456789ABCDEF', name: 'Sample procurement workspace', owner: true };
  await page.route('**/workbench/config', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), localDemo: false, signInRequired: true, emailCodeAccess: true } });
  });
  await page.route('**/odata/v4/procurement/**', async route => {
    if (!signedIn) return route.fulfill({ status: 401, json: { error: { message: 'Sign in to continue.' } } });
    const headers = { ...route.request().headers(), authorization };
    if (sampleLoaded && new URL(route.request().url()).pathname.endsWith('/session()')) {
      const response = await route.fetch({ headers });
      return route.fulfill({ response, json: { ...await response.json(), organization: sample.code, organizationName: sample.name } });
    }
    await route.continue({ headers });
  });
  await page.route('**/workbench/auth/**', async route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').at(-1);
    if (endpoint === 'workspaces') {
      const workspaces = [{ code: 'ASTER', name: 'Aster', owner: true }];
      if (sampleLoaded) workspaces.push(sample);
      return route.fulfill({ json: { current: sampleLoaded ? sample.code : 'ASTER', workspaces } });
    }
    const body = route.request().postDataJSON();
    if (endpoint === 'request-code') {
      expect(body).toEqual({ email: address });
      return route.fulfill({ status: 202 });
    }
    if (endpoint === 'verify-code') {
      expect(body).toEqual({ email: address, code: '123456', invite: '' });
      signedIn = true;
    }
    if (endpoint === 'invite-approver') {
      expect(body).toEqual({ email: approverAddress });
      return route.fulfill({ status: 201, json: { invitation: 'test-invitation' } });
    }
    if (endpoint === 'sample-workspace') {
      expect(body).toEqual({});
      sampleLoaded = true;
    }
    if (endpoint === 'logout') signedIn = false;
    return route.fulfill({ status: 204 });
  });
  await page.goto(base + '/workbench/');
  await expect(page.getByRole('heading', { name: 'Sign in or register' })).toBeVisible();
  await page.getByLabel('Email address').fill(address);
  await page.getByRole('button', { name: 'Send sign-in code' }).click();
  await expect(page.getByLabel('Email code')).toBeFocused();
  await page.getByLabel('Email code').fill('123456');
  await page.getByRole('button', { name: 'Verify and sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Purchasing overview', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Workspaces', exact: true }).click();
  await page.getByLabel('Approver’s email').fill(approverAddress);
  await page.getByRole('button', { name: 'Create approver invitation' }).click();
  await expect(page.getByLabel('One-time invitation code').last()).toHaveValue('test-invitation');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Sample procurement workspace', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Workspaces', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load sample data' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Workspace', exact: true }).selectOption('ASTER');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in or register' })).toBeVisible();
});

test('runs the procurement workflow through the workbench and isolates Harbor data', async ({ page }, info) => {
  const browserErrors = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  const title = "Factory floor tooling <fixture> O'Brien";
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  await page.goto(base + '/workbench/');
  await expect(page.getByRole('button', { name: 'Open workspace' })).toBeVisible();
  await evidence(page, '01-landing');
  await portfolioEvidence(page, 'workspace');
  await startDemo(page);
  await evidence(page, '02-dashboard');
  await page.getByRole('button', { name: 'New requisition' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByRole('dialog').getByLabel('Supplier').selectOption({ label: 'Northline Industrial' });
  await page.getByLabel('Item', { exact: true }).fill('Calibrated hose clamps');
  await page.getByLabel('Quantity', { exact: true }).fill('3');
  await page.getByLabel('Unit price').fill('31.75');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status')).toHaveText('Draft saved.');
  await expect(page.locator('#content fixture')).toHaveCount(0);
  await evidence(page, '03-requisitions');
  await page.getByRole('button', { name: title, exact: true }).click();
  await evidence(page, '04-requisition-details');
  await confirm(page, 'Submit requisition');
  await expect(page.getByRole('status')).toHaveText('Requisition submitted.');

  await switchAccount(page, 'approver');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await evidence(page, '05-approval');
  await portfolioEvidence(page, 'approval');
  await page.getByRole('button', { name: 'Approve requisition' }).click();
  await expect(page.getByRole('status')).toHaveText('Requisition approved.');

  await switchAccount(page, 'requester');
  await openSection(page, 'Notifications');
  const decision = page.getByRole('button', { name: 'Requisition approved', exact: true });
  await expect.poll(async () => {
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    return decision.count();
  }).toBe(1);
  await expect(page.getByRole('cell', { name: 'Unread', exact: true })).toBeVisible();
  if (process.env.ENTERPRISEOS_WORKFLOW_EVIDENCE === '1') await page.screenshot({ path: 'docs/workflow/notifications.png' });
  await decision.click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Mark as read', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Read', exact: true })).toBeVisible();

  await switchAccount(page, 'buyer');
  await page.getByRole('button', { name: title, exact: true }).click();
  await confirm(page, 'Issue purchase order');
  await expect(page.getByRole('status')).toHaveText('Purchase order issued.');

  await switchAccount(page, 'receiver');
  await openSection(page, 'Purchase orders');
  await page.getByRole('button', { name: title, exact: true }).click();
  await evidence(page, '06-purchase-order');
  await page.getByRole('button', { name: 'Record receipt' }).click();
  await evidence(page, '07-goods-receipt');
  await page.getByLabel('Supplier receipt reference').fill(`GR-${suffix}-1`);
  await page.getByLabel('Received units').fill('2');
  await page.getByRole('button', { name: 'Post receipt' }).click();
  await expect(page.getByRole('status')).toHaveText('Goods receipt posted.');

  await switchAccount(page, 'ap');
  await openSection(page, 'Purchase orders');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('button', { name: 'Register invoice' }).click();
  await evidence(page, '08-register-invoice');
  await page.getByLabel('Supplier invoice reference').fill(`INV-${suffix}`);
  await page.getByLabel('Billed units').fill('3');
  await page.getByLabel('Declared invoice total').fill('95.25');
  await page.getByRole('button', { name: 'Register invoice' }).click();
  await expect(page.getByRole('status')).toHaveText('Invoice registered with exceptions.');
  await openSection(page, 'Invoices');
  await page.getByRole('button', { name: `INV-${suffix}` }).click();
  await expect(page.getByText('Line 1: billed units exceed received units.')).toBeVisible();
  await evidence(page, '09-invoice-exception');
  await portfolioEvidence(page, 'exception');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Purchasing overview' })).toBeVisible();
  await expect(page.getByRole('button', { name: `INV-${suffix}`, exact: true })).toBeVisible();
  await portfolioEvidence(page, 'overview');
  await page.getByRole('button', { name: `INV-${suffix}`, exact: true }).click();
  await expect(page.getByLabel('Search')).toHaveValue(`INV-${suffix}`);
  await expect(page.getByRole('button', { name: `INV-${suffix}`, exact: true })).toBeVisible();
  await openSection(page, 'Policy assistant');
  await page.getByLabel('Policy question').fill('Which policy covers duplicate invoice references?');
  await page.getByRole('button', { name: 'Find policy' }).click();
  await expect(page.getByText('AP-04 · Duplicate invoice references')).toBeVisible();
  await evidence(page, '10-policy-assistant');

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
  await evidence(page, '11-matched-invoice');

  await switchAccount(page, 'auditor');
  await openSection(page, 'Activity log');
  await expect(page.getByText('invoice reconciled')).toBeVisible();
  await evidence(page, '12-audit-history');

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
  if (process.env.ENTERPRISEOS_WORKFLOW_EVIDENCE === '1') await page.screenshot({ path: 'docs/workflow/mobile-workbench.png' });
  await evidence(page, '13-mobile');
  await page.setViewportSize({ width: 768, height: 1024 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await evidence(page, '14-tablet');
});

test('loads local Anime.js motion, honors reduced motion and keeps dialog focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const original = Element.prototype.animate;
    window.dialogAnimations = 0;
    Element.prototype.animate = function (...args) {
      if (this.id === 'editor-content') window.dialogAnimations++;
      return original.apply(this, args);
    };
  });
  const response = page.waitForResponse(result => result.url() === `${base}/workbench/assets/anime.esm.min.js`);
  await startDemo(page);
  await page.getByRole('button', { name: 'New requisition' }).click();
  expect((await response).ok()).toBeTruthy();
  await expect(page.getByLabel('Title')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.dialogAnimations)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { window.dialogAnimations = 0; });
  await page.getByRole('button', { name: 'New requisition' }).click();
  await expect(page.getByLabel('Title')).toBeFocused();
  expect(await page.evaluate(() => window.dialogAnimations)).toBe(0);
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
    await evidence(page, '15-fiori-list');
    const requisition = page.getByRole('row').filter({ hasText: title });
    await requisition.getByRole('button', { name: /navigation/i }).click();
    await expect(page.getByText('Decision note', { exact: true })).toBeVisible();
    await evidence(page, '16-fiori-object-page');
    assertClean(faults);
  } finally {
    await context.close();
  }
});

test('clears the previous organization records before a delayed account refresh', async ({ page }) => {
  const title = 'Aster-only account switch fixture';
  await startDemo(page);
  await page.getByRole('button', { name: 'New requisition' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByRole('dialog').getByLabel('Supplier').selectOption({ label: 'Northline Industrial' });
  await page.getByLabel('Item', { exact: true }).fill('QA item');
  await page.getByLabel('Unit price').fill('10.00');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('button', { name: title })).toBeVisible();

  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/procurement/Requisitions?*', async route => {
    await waiting;
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Switch account' }).click();
    await page.getByRole('dialog').getByRole('combobox', { name: 'Demo account', exact: true }).selectOption('harbor');
    await page.getByRole('button', { name: 'Switch', exact: true }).click();
    await expect(page.getByText('Harbor Supply Co.', { exact: true })).toBeVisible();
    await expect(page.locator('#content')).not.toContainText(title, { timeout: 750 });
  } finally {
    release();
  }
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('reads the original seeded invoice in the running demonstration without changes', async ({ page }) => {
  test.skip(process.env.ENTERPRISEOS_QA_LIVE !== '1', 'Live demo check is explicit and read-only.');
  const demoOrigin = process.env.ENTERPRISEOS_QA_ORIGIN || 'http://127.0.0.1:4177';
  const writes = [];
  page.on('request', request => {
    if (request.url().startsWith(demoOrigin + '/odata/') && request.method() !== 'GET') writes.push(request.method());
  });
  await page.goto(demoOrigin + '/workbench/');
  await page.getByLabel('Demo account', { exact: true }).selectOption('ap');
  await page.getByRole('button', { name: 'Open workspace' }).click();
  await openSection(page, 'Invoices');
  await page.getByRole('button', { name: 'INV-DEMO-01', exact: true }).click();
  await expect(page.getByText('Line 1: billed units exceed received units.', { exact: true })).toBeVisible();
  await evidence(page, '17-live-seeded-exception');
  expect(writes).toEqual([]);
});

async function fixtureAction(page, role, action, data) {
  const headers = { Authorization: 'Basic ' + Buffer.from(`demo.${role}:workbench-demo`).toString('base64') };
  const response = await page.request.post(`${base}/odata/v4/procurement/${action}`, { headers, data });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

function supplierFixture(title, quantity = 1) {
  return {
    title, supplierID: '180e6aaa-8893-4d4e-a2cb-6034ff982110', currency: 'INR',
    lines: [{ description: 'Advanced fixture item', quantity, unitPrice: '25.00' }],
  };
}

test('revises a rejected requisition in the browser and submits the edited draft', async ({ page }) => {
  const draft = await fixtureAction(page, 'requester', 'createRequisition', supplierFixture('Revision browser fixture'));
  const submitted = await fixtureAction(page, 'requester', 'submitRequisition', {
    requisitionID: draft.ID, expectedVersion: draft.version,
  });
  await fixtureAction(page, 'approver', 'decideRequisition', {
    requisitionID: draft.ID, expectedVersion: submitted.version, approve: false, reason: 'Adjust quantity',
  });
  await startDemo(page);
  await page.getByRole('button', { name: draft.title, exact: true }).click();
  await expect(page.getByText('Adjust quantity')).toBeVisible();
  await page.getByRole('button', { name: 'Revise requisition', exact: true }).click();
  await expect(page.getByLabel('Item', { exact: true })).toHaveValue('Advanced fixture item');
  await page.getByLabel('Quantity', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status')).toHaveText('Revision saved as draft.');
  await page.getByRole('button', { name: draft.title, exact: true }).click();
  await confirm(page, 'Submit requisition');
  await expect(page.getByRole('row').filter({ hasText: draft.title })).toContainText('Submitted');
  if (process.env.ENTERPRISEOS_M5_EVIDENCE === '1') await page.screenshot({ path: 'docs/m5/revised-requisition.png' });
});

test('filters and sorts at the server and moves past the first page', async ({ page }) => {
  const prefix = "Paging fixture O'Brien";
  for (let index = 1; index <= 12; index++) {
    await fixtureAction(page, 'requester', 'createRequisition',
      supplierFixture(`${prefix} ${String(index).padStart(2, '0')}`));
  }
  await startDemo(page);
  await page.getByLabel('Search').fill(prefix);
  await expect(page.getByLabel('Page size')).toBeHidden();
  await page.getByText('More filters', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Page size').selectOption('10');
  await page.getByLabel('Sort by').selectOption('name');
  await page.getByLabel('Status').selectOption('DRAFT');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByText('Showing 1–10 of 12')).toBeVisible();
  await expect(page.getByText('More filters (3)', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `${prefix} 01`, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `${prefix} 11`, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Showing 11–12 of 12')).toBeVisible();
  await expect(page.getByRole('button', { name: `${prefix} 11`, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
  if (process.env.ENTERPRISEOS_M5_EVIDENCE === '1') await page.screenshot({ path: 'docs/m5/record-pagination.png' });
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByText('Showing 1–10 of 12')).toBeVisible();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.getByLabel('Search')).toHaveValue('');
});

test('registers two invoices against one order in the workbench and closes it', async ({ page }) => {
  const draft = await fixtureAction(page, 'requester', 'createRequisition', supplierFixture('Partial billing browser fixture', 2));
  const submitted = await fixtureAction(page, 'requester', 'submitRequisition', {
    requisitionID: draft.ID, expectedVersion: draft.version,
  });
  const approved = await fixtureAction(page, 'approver', 'decideRequisition', {
    requisitionID: draft.ID, expectedVersion: submitted.version, approve: true,
  });
  const order = await fixtureAction(page, 'buyer', 'issueOrder', { requisitionID: draft.ID, expectedVersion: approved.version });
  const auth = { Authorization: 'Basic ' + Buffer.from('demo.receiver:workbench-demo').toString('base64') };
  const lineResponse = await page.request.get(`${base}/odata/v4/procurement/PurchaseOrderLines?$filter=purchaseOrder_ID%20eq%20${order.ID}`, { headers: auth });
  expect(lineResponse.ok()).toBeTruthy();
  const orderLine = (await lineResponse.json()).value[0];
  await fixtureAction(page, 'receiver', 'postReceipt', {
    orderID: order.ID, expectedVersion: order.version, reference: 'GR-MULTI-BROWSER',
    lines: [{ orderLine: orderLine.ID, quantity: 2 }],
  });
  await startDemo(page);
  await switchAccount(page, 'ap');
  await openSection(page, 'Purchase orders');
  for (const reference of ['INV-MULTI-BROWSER-A', 'INV-MULTI-BROWSER-B']) {
    await page.getByRole('button', { name: order.title, exact: true }).click();
    await page.getByRole('button', { name: 'Register invoice', exact: true }).click();
    await page.getByLabel('Supplier invoice reference').fill(reference);
    await page.getByLabel('Billed units').fill('1');
    await page.getByLabel('Declared invoice total').fill('25.00');
    await page.getByRole('button', { name: 'Register invoice', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('status')).toHaveText('Invoice matched.');
  }
  await switchAccount(page, 'buyer');
  await openSection(page, 'Purchase orders');
  await page.getByRole('button', { name: order.title, exact: true }).click();
  await expect(page.getByText('INV-MULTI-BROWSER-A, INV-MULTI-BROWSER-B', { exact: true })).toBeVisible();
  await confirm(page, 'Close order');
  await expect(page.getByRole('row').filter({ hasText: order.title })).toContainText('Closed');
  if (process.env.ENTERPRISEOS_M5_EVIDENCE === '1') await page.screenshot({ path: 'docs/m5/partial-billing.png' });
});

test('displays persisted analytics, exports supplier commitments and drills into orders', async ({ page }) => {
  const draft = await fixtureAction(page, 'requester', 'createRequisition', supplierFixture('Analytics browser fixture'));
  const submitted = await fixtureAction(page, 'requester', 'submitRequisition', {
    requisitionID: draft.ID, expectedVersion: draft.version,
  });
  const approved = await fixtureAction(page, 'approver', 'decideRequisition', {
    requisitionID: draft.ID, expectedVersion: submitted.version, approve: true,
  });
  await fixtureAction(page, 'buyer', 'issueOrder', { requisitionID: draft.ID, expectedVersion: approved.version });
  await startDemo(page);
  await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toBeHidden();
  await switchAccount(page, 'auditor');
  await page.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Procurement analytics' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Monthly commitments' })).toBeVisible();
  await expect(page.getByRole('meter').first()).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('supplier-commitments.csv');
  if (process.env.ENTERPRISEOS_M6_EVIDENCE === '1') await page.screenshot({ path: 'docs/m6/procurement-analytics.png' });
  await portfolioEvidence(page, 'analytics');
  await page.getByRole('button', { name: 'Northline Industrial', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Purchase orders', exact: true })).toBeVisible();
  await expect(page.getByText(/^Report period/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analytics browser fixture', exact: true })).toBeVisible();
});

function assertClean(errors) {
  expect(errors).toEqual([]);
}
