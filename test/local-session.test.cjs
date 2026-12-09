const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const cds = require('@sap/cds');
const { signedInWorkspace } = require('../server');
const { passwordRecord } = require('../srv/local-session.cjs');
const { deliverNotifications } = require('../dist/srv/notifications');

const password = 'synthetic-test-password';
const observer = 'aditi.sharma';
const accounts = [
  ['ananya.rao', 'Ananya Rao', 'Requester', 'ASTER'],
  ['kavya.nair', 'Kavya Nair', 'Buyer', 'ASTER'],
  ['requester@example.test', 'Email requester', 'Requester', 'ASTER'],
  ['operator@example.test', 'Demo operator', ['Requester', 'Approver', 'Buyer', 'Receiver', 'AccountsPayable', 'Auditor'], 'ASTER'],
  [observer, 'Aditi Sharma', 'Auditor', 'HARBOR'],
].map(([username, name, role, organization]) => ({
  username, name, roles: [role].flat(), organization, ...passwordRecord(password),
  ...([role].flat().includes('Approver') && { approvalCurrency: 'INR', approvalLimit: '250000.00' }),
}));

let server;
let base;
const odata = '/odata/v4/procurement/';

before(async () => {
  server = await signedInWorkspace(accounts, { port: 0 });
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (cds.db) await cds.db.disconnect();
});

function post(path, body, { cookie, origin = base } = {}) {
  return fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
}

async function login(username) {
  const response = await post('/workbench/auth/login', { username, password });
  assert.equal(response.status, 204);
  const header = response.headers.get('set-cookie');
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=Strict/i);
  return header.split(';')[0];
}

const get = (path, cookie) => fetch(base + odata + path, { headers: cookie ? { Cookie: cookie } : {} });

test('sign-in isolates organizations, enforces role permissions and invalidates sessions', async () => {
  assert.equal((await get('Requisitions')).status, 401);
  assert.equal((await post('/workbench/auth/login', { username: observer, password }, { origin: 'https://elsewhere.invalid' })).status, 403);
  assert.equal((await post('/workbench/auth/login', { username: observer, password: 'incorrect' })).status, 401);

  const requester = await login('ananya.rao');
  const profile = await get('session()', requester).then(response => response.json());
  assert.equal(profile.displayName, 'Ananya Rao');
  assert.equal(profile.organizationName, 'Sahyadri Components');
  assert.deepEqual(profile.roles, ['Requester']);
  assert.equal((await get('AuditEvents', requester)).status, 403);
  const sample = { code: 'PUN-401', name: 'Pune Test Instruments' };
  assert.equal((await post(odata + 'createSupplier', sample, { cookie: requester })).status, 403);

  const buyer = await login('kavya.nair');
  assert.equal((await post(odata + 'createSupplier', sample, { cookie: buyer, origin: 'https://elsewhere.invalid' })).status, 403);
  const created = await post(odata + 'createSupplier', sample, { cookie: buyer });
  assert.equal(created.status, 200);
  const supplier = await created.json();
  assert.equal(supplier.organization, 'ASTER');
  assert.equal((await post(odata + 'createSupplier', sample, { cookie: buyer })).status, 409);
  const other = await login(observer);
  assert.equal((await get(`Suppliers(${supplier.ID})`, other)).status, 404);
  assert.equal((await get('AuditEvents', buyer)).status, 200);

  assert.equal((await post('/workbench/auth/logout', {}, { cookie: buyer })).status, 204);
  assert.equal((await get('session()', buyer)).status, 401);
});

test('accepts a provisioned email address without changing its role', async () => {
  const cookie = await login('REQUESTER@example.test');
  const profile = await get('session()', cookie).then(response => response.json());
  assert.equal(profile.username, 'requester@example.test');
  assert.equal(profile.displayName, 'Email requester');
  assert.deepEqual(profile.roles, ['Requester']);
  assert.equal((await get('AuditEvents', cookie)).status, 403);
});

test('replays the published demo cases through signed-in CAP actions', async () => {
  const operator = await login('operator@example.test');
  const from = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const through = new Date().toISOString().slice(0, 10);
  const report = await get(`analytics(from=${from},through=${through},supplierID=null)`, operator).then(response => response.json());
  assert.equal(report.requisitions, 10);
  assert.equal(report.pendingApprovals, 3);
  assert.equal(report.purchaseOrders, 5);
  assert.equal(report.invoiceExceptions, 2);
  assert.deepEqual(report.currencies, [{
    currency: 'INR', committedValue: '12380.00', matchedValue: '6050.00', exceptionValue: '5850.00',
  }]);
  const requests = (await get('Requisitions', operator).then(response => response.json())).value;
  const demo = number => requests.find(row => row.title.startsWith('DEMO-' + number));
  assert.equal(demo('01').status, 'DRAFT');
  assert.equal(demo('02').status, 'SUBMITTED');
  assert.equal(demo('03').status, 'REJECTED');
  const decide = row => ({ requisitionID: row.ID, expectedVersion: row.version, approve: true });
  const command = (event, body, cookie = operator) => post(odata + event, body, { cookie });
  assert.equal((await command('decideRequisition', decide(demo('04')))).status, 403);
  assert.equal((await command('decideRequisition', decide(demo('02')))).status, 200);

  const ananya = await login('ananya.rao');
  await deliverNotifications(cds.db);
  const inbox = (await get('Notifications?$filter=resource eq ' + demo('02').ID, ananya)
    .then(response => response.json())).value;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].event, 'REQUISITION_APPROVED');
  assert.equal((await get(`Requisitions(${demo('01').ID})`, await login(observer))).status, 404);

  const orders = (await get('PurchaseOrders', operator).then(response => response.json())).value;
  const order = orders.find(row => row.title.startsWith('DEMO-06'));
  const ready = orders.find(row => row.title.startsWith('DEMO-07'));
  assert.equal(orders.find(row => row.title.startsWith('DEMO-05')).status, 'CLOSED');
  assert.equal(order.status, 'PART_RECEIVED');
  const readOrder = ID => get(`PurchaseOrders(${ID})`, operator).then(response => response.json());
  const [line] = (await get(`PurchaseOrderLines?$filter=purchaseOrder_ID eq ${order.ID}`, operator)
    .then(response => response.json())).value;
  const [invoice] = (await get(`Invoices?$filter=reference eq 'DEMO-INV-061'`, operator).then(response => response.json())).value;
  const version = row => ({ orderID: row.ID, expectedVersion: row.version });
  assert.equal((await command('closeOrder', version(order))).status, 409);
  assert.equal((await command('postReceipt', {
    ...version(order), reference: 'DEMO-GR-062', lines: [{ orderLine: line.ID, quantity: 1 }],
  })).status, 200);
  const updated = await readOrder(order.ID);
  assert.equal(updated.status, 'RECEIVED');
  assert.equal((await command('closeOrder', version(updated))).status, 409);
  const reconciled = await command('reconcileInvoice', {
    invoiceID: invoice.ID, expectedVersion: invoice.version, currency: 'INR', declaredTotal: '5550.00',
    reason: 'Final unit received and verified.', lines: [{ orderLine: line.ID, quantity: 3, unitPrice: '1850.00' }],
  });
  assert.equal(reconciled.status, 200);
  assert.equal((await reconciled.json()).status, 'MATCHED');
  assert.equal((await command('closeOrder', version(await readOrder(order.ID)))).status, 200);
  assert.equal((await readOrder(order.ID)).status, 'CLOSED');
  assert.equal((await command('closeOrder', version(ready))).status, 200);

  assert.equal((await command('createSupplier', { code: 'DEMO-PUNE-CAL', name: 'Sample duplicate' })).status, 409);
  const policy = await command('askPolicy', { question: 'What is the policy on duplicate supplier invoice references?' });
  assert.equal(policy.status, 200);
  assert.ok((await policy.json()).sources.some(source => source.id === 'AP-04'));
});
