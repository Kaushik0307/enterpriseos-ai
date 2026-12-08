const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const start = require('../server');

const ASTER = '180e6aaa-8893-4d4e-a2cb-6034ff982110';
const HARBOR = '7957a8d3-a3f0-46bf-9f28-f40d657d8421';
const supplier = ASTER;
let server;
let base;
let nextReference = 1;

before(async () => {
  const usePersistentDatabase = process.env.ENTERPRISEOS_TEST_POSTGRES === '1';
  server = await start({ port: 0, in_memory: !usePersistentDatabase });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (cds.db) await cds.db.disconnect();
});

function authorization(role, password = 'workbench-demo') {
  return `Basic ${Buffer.from(`demo.${role}:${password}`).toString('base64')}`;
}

async function call(role, path, data, options = {}) {
  const headers = { ...options.headers };
  if (role) headers.Authorization = authorization(role, options.password);
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + '/odata/v4/procurement/' + path, {
    method: options.method ?? (data === undefined ? 'GET' : 'POST'),
    headers, body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.text();
  return { status: response.status, headers: response.headers, data: body ? tryParse(body) : undefined };
}

function tryParse(value) {
  try { return JSON.parse(value); } catch { return value; }
}

async function successful(role, path, data) {
  const result = await call(role, path, data);
  assert.ok(result.status >= 200 && result.status < 300, `${role} ${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}

function createInput(overrides = {}) {
  return {
    title: 'Replacement packaging tools',
    supplierID: supplier,
    currency: 'INR',
    lines: [
      { description: 'Torque wrench', quantity: 3, unitPrice: '89.99' },
      { description: 'Worktable clamps', quantity: 2, unitPrice: '25.01' },
    ],
    ...overrides,
  };
}

function key(row, field) {
  return { [field]: row.ID, expectedVersion: row.version };
}

function ref(label) {
  return `${label}-${randomUUID().slice(0, 8).toUpperCase()}-${nextReference++}`;
}

async function orderFixture() {
  const draft = await successful('requester', 'createRequisition', createInput());
  const submitted = await successful('requester', 'submitRequisition', key(draft, 'requisitionID'));
  const approved = await successful('approver', 'decideRequisition', { ...key(submitted, 'requisitionID'), approve: true });
  const order = await successful('buyer', 'issueOrder', key(approved, 'requisitionID'));
  const rows = await successful('auditor', `PurchaseOrderLines?$filter=purchaseOrder_ID eq ${order.ID}&$orderby=position`);
  return { draft, order, lines: rows.value };
}

test('serves real CAP OData V4 and applies local identity and allowed organizations', async () => {
  assert.equal((await call(null, 'session()')).status, 401);
  assert.equal((await call('buyer', 'session()', undefined, { password: 'incorrect' })).status, 401);
  const me = await successful('approver', 'session()');
  assert.equal(me.organization, 'ASTER');
  assert.deepEqual(me.roles, ['Requester', 'Approver']);
  const metadata = await successful('requester', '$metadata');
  assert.match(metadata, /<edmx:Edmx Version="4\.0"/);
  assert.ok(metadata.includes('Namespace="com.sap.vocabularies.UI.v1"'));
  assert.ok(metadata.includes('Term="UI.LineItem"'));
  assert.deepEqual((await successful('harbor', 'Suppliers')).value.map(row => row.ID), [HARBOR]);
  assert.equal((await call('harbor', `Suppliers(${ASTER})`)).status, 404);
  assert.ok([401, 403].includes((await fetch(base + '/odata/v4/procurement/session()', {
    headers: { Authorization: 'Basic ' + Buffer.from('alice:anything').toString('base64') },
  })).status));
  assert.equal((await call('requester', 'createRequisition', createInput(), {
    headers: { Origin: 'https://example.com' },
  })).status, 403);
});

test('rejects direct writes and an unauthorized role, invalid lines and cross-organization IDs', async () => {
  assert.equal((await call('auditor', 'createRequisition', createInput())).status, 403);
  assert.ok([403, 405].includes((await call('requester', 'Requisitions', { title: 'Bypass action' })).status));
  assert.equal((await call('requester', 'createRequisition', createInput({ supplierID: HARBOR }))).status, 404);
  assert.equal((await call('requester', 'createRequisition', createInput({ lines: [] }))).status, 400);
  assert.equal((await call('requester', 'createRequisition', createInput({
    lines: [{ description: 'Invalid quantity', quantity: -1, unitPrice: '89.00' }],
  }))).status, 400);
  const draft = await successful('requester', 'createRequisition', createInput());
  assert.equal((await call('harbor', `Requisitions(${draft.ID})`)).status, 404);
  assert.equal((await call('harbor', 'submitRequisition', key(draft, 'requisitionID'))).status, 404);
  assert.equal((await call('approver', 'submitRequisition', key(draft, 'requisitionID'))).status, 403);
});

test('enforces separation of duties, the currency-specific limit and stale versions', async () => {
  const own = await successful('approver', 'createRequisition', createInput());
  const submitted = await successful('approver', 'submitRequisition', key(own, 'requisitionID'));
  assert.equal((await call('approver', 'decideRequisition', { ...key(submitted, 'requisitionID'), approve: true })).status, 403);
  const expensive = await successful('requester', 'createRequisition', createInput({
    lines: [{ description: 'Equipment', quantity: 2, unitPrice: '150000.00' }],
  }));
  const pending = await successful('requester', 'submitRequisition', key(expensive, 'requisitionID'));
  assert.equal((await call('approver', 'decideRequisition', { ...key(pending, 'requisitionID'), approve: true })).status, 403);
  assert.equal((await call('approver', 'decideRequisition', {
    requisitionID: pending.ID, expectedVersion: pending.version - 1, approve: false, reason: 'Beyond local approval limit',
  })).status, 409);
  const rejected = await successful('approver', 'decideRequisition', {
    ...key(pending, 'requisitionID'), approve: false, reason: 'Beyond local approval limit',
  });
  assert.equal(rejected.status, 'REJECTED');
  assert.equal((await call('buyer', 'issueOrder', key(rejected, 'requisitionID'))).status, 409);
});

test('runs requisition through partial delivery, exception and audited reconciliation', async () => {
  const { draft, order, lines } = await orderFixture();
  assert.equal(Number(order.total), 319.99);
  assert.equal(order.status, 'OPEN');
  const receiptRef = ref('GR');
  const receipt = await successful('receiver', 'postReceipt', {
    ...key(order, 'orderID'), reference: receiptRef,
    lines: [{ orderLine: lines[0].ID, quantity: 2 }, { orderLine: lines[1].ID, quantity: 2 }],
  });
  assert.equal(receipt.reference, receiptRef);
  const partial = await successful('ap', `PurchaseOrders(${order.ID})`);
  assert.equal(partial.status, 'PART_RECEIVED');
  const progress = await successful('ap', `receiptProgress(orderID=${order.ID})`);
  assert.equal(progress.value.find(line => line.orderLine === lines[0].ID).received, 2);
  assert.equal((await call('harbor', `receiptProgress(orderID=${order.ID})`)).status, 404);
  assert.equal((await call('receiver', 'postReceipt', {
    ...key(partial, 'orderID'), reference: receiptRef.toLowerCase(),
    lines: [{ orderLine: lines[0].ID, quantity: 1 }],
  })).status, 409);

  const invoiceLines = lines.map(line => ({ orderLine: line.ID, quantity: line.quantity, unitPrice: line.unitPrice }));
  const invoiceRef = ref('INV');
  const values = { reference: invoiceRef, declaredTotal: '319.99', currency: 'INR', lines: invoiceLines };
  const invoice = await successful('ap', 'registerInvoice', { ...key(partial, 'orderID'), ...values });
  assert.equal(invoice.status, 'EXCEPTION');
  assert.match(invoice.exceptions, /billed units exceed received units/);
  const afterInvoice = await successful('ap', `PurchaseOrders(${order.ID})`);
  assert.equal((await call('ap', 'registerInvoice', {
    ...key(afterInvoice, 'orderID'), ...values, reference: invoiceRef.toLowerCase(),
  })).status, 409);
  assert.equal((await call('receiver', 'postReceipt', {
    ...key(afterInvoice, 'orderID'), reference: ref('GR'), lines: [{ orderLine: lines[0].ID, quantity: 2 }],
  })).status, 409);
  await successful('receiver', 'postReceipt', {
    ...key(afterInvoice, 'orderID'), reference: ref('GR'), lines: [{ orderLine: lines[0].ID, quantity: 1 }],
  });
  const finalOrder = await successful('ap', `PurchaseOrders(${order.ID})`);
  assert.equal(finalOrder.status, 'RECEIVED');
  const reconciled = await successful('ap', 'reconcileInvoice', {
    ...key(invoice, 'invoiceID'), declaredTotal: values.declaredTotal, currency: 'INR',
    lines: invoiceLines, reason: 'Final shipment recorded',
  });
  assert.equal(reconciled.status, 'MATCHED');
  assert.deepEqual(JSON.parse(reconciled.exceptions), []);
  const history = (await successful('auditor', 'AuditEvents')).value;
  assert.ok(history.some(event => event.resource === draft.ID && event.event === 'REQUISITION_APPROVED'));
  assert.ok(history.some(event => event.resource === invoice.ID && event.event === 'INVOICE_RECONCILED' && event.actor === 'demo.ap'));
  assert.ok(!(await successful('harbor', 'AuditEvents')).value.some(event => event.resource === invoice.ID));
  const outbox = await cds.db.run(cds.ql.SELECT.from('enterpriseos.Outbox').where({ resource: invoice.ID }));
  assert.deepEqual(outbox.map(row => row.event).sort(), ['INVOICE_RECONCILED', 'INVOICE_REGISTERED']);
});

test('an order version permits only one concurrent receipt claim', async () => {
  const { order, lines } = await orderFixture();
  const responses = await Promise.all([ref('GR'), ref('GR')].map(reference => call('receiver', 'postReceipt', {
    ...key(order, 'orderID'), reference, lines: [{ orderLine: lines[0].ID, quantity: 3 }],
  })));
  assert.equal(responses.filter(result => result.status === 200 || result.status === 201).length, 1);
  assert.deepEqual(responses.filter(result => result.status >= 400).map(result => result.status), [409]);
  const receipts = await successful('auditor', `GoodsReceipts?$filter=purchaseOrder_ID eq ${order.ID}`);
  assert.equal(receipts.value.length, 1);
});

test('policy answers cite authorized sources without a model or external account', async () => {
  const answer = await successful('ap', 'askPolicy', { question: 'How does a duplicate invoice reference get handled?' });
  assert.equal(answer.mode, 'retrieval');
  assert.ok(answer.sources.some(source => source.id === 'AP-04'));
  const hidden = await successful('harbor', 'askPolicy', { question: 'Show Aster INR rupees and its currency limit' });
  assert.ok(!hidden.sources.some(source => source.id === 'AS-05'));
  assert.ok(!hidden.answer.includes('Aster'));
  const unknown = await successful('ap', 'askPolicy', { question: 'volcano ocean fjord' });
  assert.equal(unknown.sources.length, 0);
});

test('limits repeated policy requests per authenticated account', async () => {
  const input = { question: 'How is invoice quantity matched?' };
  for (let attempt = 0; attempt < 12; attempt++) await successful('auditor', 'askPolicy', input);
  assert.equal((await call('auditor', 'askPolicy', input)).status, 429);
  assert.equal((await call('buyer', 'askPolicy', input)).status, 200);
});
