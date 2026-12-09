const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const start = require('../server');
const { deliverNotifications, notificationJobs, notifications } = require('../dist/srv/notifications');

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

test('registers a supplier only for buyers and serializes duplicate organization codes', async () => {
  const sample = { code: ref('PUN'), name: 'Pune Calibration Test Supply' };
  assert.equal((await call('requester', 'createSupplier', sample)).status, 403);
  const claims = await Promise.all([call('buyer', 'createSupplier', sample), call('buyer', 'createSupplier', sample)]);
  assert.deepEqual(claims.map(result => result.status).sort(), [200, 409]);
  const supplier = claims.find(result => result.status === 200).data;
  assert.equal((await successful('buyer', `Suppliers(${supplier.ID})`)).code, sample.code);
  assert.equal((await call('harbor', `Suppliers(${supplier.ID})`)).status, 404);
});

test('delivers decisions once and scopes notification reads to sender-independent recipient identity', async () => {
  const draft = await successful('requester', 'createRequisition', createInput());
  const submitted = await successful('requester', 'submitRequisition', key(draft, 'requisitionID'));
  const decision = { ...key(submitted, 'requisitionID'), approve: true };
  const headers = { 'Idempotency-Key': randomUUID() };
  const first = await call('approver', 'decideRequisition', decision, { headers });
  const repeat = await call('approver', 'decideRequisition', decision, { headers });
  assert.equal(first.status, 200);
  assert.deepEqual(repeat.data, first.data);
  const jobs = await cds.db.run(cds.ql.SELECT.from(notificationJobs).where({ resource: draft.ID }));
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].status, 'PENDING');
  await Promise.all([deliverNotifications(cds.db), deliverNotifications(cds.db)]);
  await deliverNotifications(cds.db);
  const filter = `Notifications?$filter=resource eq ${draft.ID}`;
  const personal = (await successful('requester', filter)).value;
  assert.equal(personal.length, 1);
  const notification = personal[0];
  assert.equal(notification.event, 'REQUISITION_APPROVED');
  assert.equal(notification.readAt, null);
  const mark = { notificationID: notification.ID };
  for (const other of ['approver', 'auditor', 'harbor']) {
    assert.equal((await successful(other, filter)).value.length, 0);
    assert.equal((await call(other, 'markNotificationRead', mark)).status, 404);
  }
  const read = await successful('requester', 'markNotificationRead', mark);
  assert.ok(read.readAt);
  assert.equal((await successful('requester', 'markNotificationRead', mark)).readAt, read.readAt);
  assert.ok([403, 405].includes((await call('requester', `Notifications(${notification.ID})`,
    { readAt: null }, { method: 'PATCH' })).status));
});

test('retries database delivery after backoff, resumes and records exhausted notifications', async () => {
  const { SELECT, INSERT, DELETE } = cds.ql;
  async function captureJob() {
    const draft = await successful('requester', 'createRequisition', createInput());
    const submitted = await successful('requester', 'submitRequisition', key(draft, 'requisitionID'));
    await successful('approver', 'decideRequisition', {
      ...key(submitted, 'requisitionID'), approve: false, reason: 'Review delivery failure fixture',
    });
    return cds.db.run(SELECT.one.from(notificationJobs).where({ resource: draft.ID }));
  }
  const recoverable = await captureJob();
  const exhausted = await captureJob();
  const baseTime = Date.now() + 1_000;
  // A conflicting key simulates a rolled-back delivery while allowing the failure ledger to commit.
  for (const { ID, organization, recipient, resource, event } of [recoverable, exhausted]) {
    await cds.db.run(INSERT.into(notifications).entries({
      ID, organization, recipient, resource, event, createdAt: new Date(baseTime).toISOString(),
    }));
  }
  const lookup = ID => cds.db.run(SELECT.one.from(notificationJobs).where({ ID }));
  assert.equal((await deliverNotifications(cds.db, new Date(baseTime))).retried, 2);
  assert.equal((await deliverNotifications(cds.db, new Date(baseTime + 29_999))).retried, 0);
  assert.equal((await lookup(recoverable.ID)).attempts, 1);
  await cds.db.run(DELETE.from(notifications).where({ ID: recoverable.ID }));
  for (const offset of [30_000, 90_000, 210_000, 450_000]) {
    await deliverNotifications(cds.db, new Date(baseTime + offset));
  }
  assert.equal((await lookup(recoverable.ID)).status, 'DELIVERED');
  assert.equal((await lookup(exhausted.ID)).status, 'DEAD');
  assert.equal((await lookup(exhausted.ID)).attempts, 5);
  await cds.db.run(DELETE.from(notifications).where({ ID: exhausted.ID }));
  assert.equal((await deliverNotifications(cds.db, new Date(baseTime + 2_000_000))).delivered, 0);
});

async function orderFixture() {
  const draft = await successful('requester', 'createRequisition', createInput());
  const submitted = await successful('requester', 'submitRequisition', key(draft, 'requisitionID'));
  const approved = await successful('approver', 'decideRequisition', { ...key(submitted, 'requisitionID'), approve: true });
  const order = await successful('buyer', 'issueOrder', key(approved, 'requisitionID'));
  const rows = await successful('auditor', `PurchaseOrderLines?$filter=purchaseOrder_ID eq ${order.ID}&$orderby=position`);
  return { draft, order, lines: rows.value };
}

test('preserves literal input and denies direct entity changes and cross-organization navigation', async () => {
  const title = "QA <fixture> O'Brien";
  const draft = await successful('requester', 'createRequisition', createInput({ title }));
  const visible = await successful('auditor', `Requisitions(${draft.ID})?$expand=supplier`);
  assert.equal(visible.title, title);
  assert.equal(visible.supplier.organization, 'ASTER');
  assert.equal((await call('harbor', `Requisitions(${draft.ID})?$expand=supplier`)).status, 404);
  assert.ok([403, 405].includes((await call('requester', `Requisitions(${draft.ID})`, { status: 'APPROVED' }, { method: 'PATCH' })).status));
  assert.ok([403, 405].includes((await call('auditor', `Requisitions(${draft.ID})`, undefined, { method: 'DELETE' })).status));
  assert.equal((await call('harbor', 'decideRequisition', { ...key(draft, 'requisitionID'), approve: true })).status, 403);
  assert.equal((await successful('auditor', `Requisitions(${draft.ID})`)).status, 'DRAFT');
  const audit = (await successful('auditor', `AuditEvents?$filter=resource eq ${draft.ID}`)).value[0];
  assert.ok([403, 405].includes((await call('auditor', `AuditEvents(${audit.ID})`, { detail: 'QA attempted edit' }, { method: 'PATCH' })).status));
  assert.ok([403, 405].includes((await call('auditor', `AuditEvents(${audit.ID})`, undefined, { method: 'DELETE' })).status));
  assert.equal((await successful('auditor', `AuditEvents(${audit.ID})`)).event, 'REQUISITION_CREATED');
});

test('rejects negative prices, invalid identifiers and resubmission of a rejected request', async () => {
  const negative = createInput({ lines: [{ description: 'QA item', quantity: 1, unitPrice: '-2.00' }] });
  assert.equal((await call('requester', 'createRequisition', negative)).status, 400);
  assert.equal((await call('requester', 'createRequisition', createInput({ supplierID: randomUUID() }))).status, 404);
  assert.equal((await call('requester', 'submitRequisition', { requisitionID: 'invalid', expectedVersion: 1 })).status, 400);
  const draft = await successful('requester', 'createRequisition', createInput());
  const submitted = await successful('requester', 'submitRequisition', key(draft, 'requisitionID'));
  const rejected = await successful('approver', 'decideRequisition', {
    ...key(submitted, 'requisitionID'), approve: false, reason: 'Scope requires a fresh request',
  });
  assert.equal(rejected.status, 'REJECTED');
  assert.equal((await call('requester', 'submitRequisition', key(rejected, 'requisitionID'))).status, 409);
  assert.equal((await successful('auditor', `Requisitions(${draft.ID})`)).status, 'REJECTED');
  const changes = {
    ...key(rejected, 'requisitionID'), ...createInput({ title: 'Revised requisition',
      lines: [{ description: 'Reduced scope', quantity: 2, unitPrice: '25.00' }] }),
  };
  assert.equal((await call('approver', 'reviseRequisition', changes)).status, 403);
  const revision = await successful('requester', 'reviseRequisition', changes);
  assert.equal(revision.title, 'Revised requisition');
  assert.equal(revision.status, 'DRAFT');
  assert.equal(Number(revision.total), 50);
  assert.equal(revision.decisionReason, null);
  assert.equal((await call('requester', 'reviseRequisition', changes)).status, 409);
  const renewed = await successful('requester', 'submitRequisition', key(revision, 'requisitionID'));
  assert.equal(renewed.status, 'SUBMITTED');
  const history = (await successful('auditor', `AuditEvents?$filter=resource eq ${draft.ID}`)).value;
  assert.ok(history.some(event => event.event === 'REQUISITION_REJECTED'));
  assert.ok(history.some(event => event.event === 'REQUISITION_REVISED'));
});

function expectOneCommit(responses) {
  assert.equal(responses.filter(result => result.status >= 200 && result.status < 300).length, 1);
  assert.deepEqual(responses.filter(result => result.status >= 400).map(result => result.status), [409]);
}

test('commits only one audited requisition for a reused command key and rejects mismatched input', async () => {
  const command = { headers: { 'Idempotency-Key': randomUUID() } };
  const input = createInput({ title: 'Exactly one keyed requisition' });
  const responses = await Promise.all([
    call('requester', 'createRequisition', input, command),
    call('requester', 'createRequisition', { ...input, lines: input.lines.map(line => ({
      unitPrice: line.unitPrice, description: line.description, quantity: line.quantity,
    })) }, command),
  ]);
  const committed = responses.find(response => response.status < 300);
  assert.ok(committed, JSON.stringify(responses));
  assert.ok(responses.every(response => response.status < 300 || response.status === 409), JSON.stringify(responses));
  for (const replay of responses.filter(response => response.status < 300)) assert.equal(replay.data.ID, committed.data.ID);
  const retry = await call('requester', 'createRequisition', input, command);
  assert.equal(retry.data.ID, committed.data.ID);
  assert.equal((await call('requester', 'createRequisition', { ...input, title: 'Different input' }, command)).status, 409);
  const records = await successful('auditor', "Requisitions?$filter=title eq 'Exactly one keyed requisition'");
  assert.equal(records.value.length, 1);
  assert.equal((await successful('auditor', `AuditEvents?$filter=resource eq ${committed.data.ID}`)).value.length, 1);
});

test('rolls a failed command claim back and accepts a corrected retry', async () => {
  const options = { headers: { 'Idempotency-Key': randomUUID() } };
  assert.equal((await call('requester', 'createRequisition', createInput({ lines: [] }), options)).status, 400);
  const response = await call('requester', 'createRequisition', createInput(), options);
  assert.ok(response.status < 300, JSON.stringify(response));
  assert.equal((await call('requester', 'createRequisition', createInput(), { headers: { 'Idempotency-Key': 'short' } })).status, 400);
});

test('serializes competing approval and rejection and duplicate PO issuance', async () => {
  const draft = await successful('requester', 'createRequisition', createInput());
  const submitted = await successful('requester', 'submitRequisition', key(draft, 'requisitionID'));
  expectOneCommit(await Promise.all([true, false].map(approve => call('approver', 'decideRequisition', {
    ...key(submitted, 'requisitionID'), approve, reason: 'Competing decision fixture',
  }))));
  const decisions = (await successful('auditor', `AuditEvents?$filter=resource eq ${draft.ID}`)).value;
  assert.equal(decisions.filter(audit => /_(APPROVED|REJECTED)$/.test(audit.event)).length, 1);
  const second = await successful('requester', 'createRequisition', createInput());
  const next = await successful('requester', 'submitRequisition', key(second, 'requisitionID'));
  const approved = await successful('approver', 'decideRequisition', { ...key(next, 'requisitionID'), approve: true });
  expectOneCommit(await Promise.all([1, 2].map(() => call('buyer', 'issueOrder', key(approved, 'requisitionID')))));
  assert.equal((await successful('auditor', `PurchaseOrders?$filter=requisition_ID eq ${second.ID}`)).value.length, 1);
});

test('serializes invoice registration and reconciliation, with rollback of a rejected receipt', async () => {
  const { order, lines } = await orderFixture();
  const receipt = { ...key(order, 'orderID'), reference: ref('QA-GR'),
    lines: [{ orderLine: lines[0].ID, quantity: lines[0].quantity + 1 }] };
  assert.equal((await call('receiver', 'postReceipt', receipt)).status, 409);
  const rolledBack = await successful('auditor', `PurchaseOrders(${order.ID})`);
  assert.equal(rolledBack.version, order.version);
  assert.equal(rolledBack.status, 'OPEN');
  assert.equal((await successful('auditor', `GoodsReceipts?$filter=purchaseOrder_ID eq ${order.ID}`)).value.length, 0);
  await successful('receiver', 'postReceipt', {
    ...receipt, lines: lines.map(line => ({ orderLine: line.ID, quantity: line.quantity })),
  });
  const received = await successful('auditor', `PurchaseOrders(${order.ID})`);
  const invoiceLines = lines.map(line => ({ orderLine: line.ID, quantity: line.quantity, unitPrice: line.unitPrice }));
  expectOneCommit(await Promise.all([1, 2].map(() => call('ap', 'registerInvoice', {
    ...key(received, 'orderID'), reference: ref('QA-INV'), currency: 'INR', declaredTotal: '320.02',
    lines: invoiceLines.map((line, index) => index === 0 ? { ...line, unitPrice: '90.00' } : line),
  }))));
  const invoices = (await successful('auditor', `Invoices?$filter=purchaseOrder_ID eq ${order.ID}`)).value;
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].status, 'EXCEPTION');
  assert.match(invoices[0].exceptions, /billed unit price differs/);
  const afterInvoice = await successful('auditor', `PurchaseOrders(${order.ID})`);
  assert.equal((await call('ap', 'registerInvoice', {
    ...key(afterInvoice, 'orderID'), reference: invoices[0].reference, currency: 'INR', declaredTotal: '319.99', lines: invoiceLines,
  })).status, 409);
  expectOneCommit(await Promise.all([1, 2].map(() => call('ap', 'reconcileInvoice', {
    ...key(invoices[0], 'invoiceID'), currency: 'INR', declaredTotal: '319.99', lines: invoiceLines, reason: 'Corrected fixture price',
  }))));
  const matched = await successful('auditor', `Invoices(${invoices[0].ID})`);
  assert.equal(matched.status, 'MATCHED');
  const audit = (await successful('auditor', `AuditEvents?$filter=resource eq ${matched.ID}`)).value;
  assert.equal(audit.filter(event => event.event === 'INVOICE_RECONCILED').length, 1);
});

test('allocates multiple invoices to received units and only closes a fully matched order', async () => {
  const { order, lines } = await orderFixture();
  await successful('receiver', 'postReceipt', {
    ...key(order, 'orderID'), reference: ref('MULTI-GR'),
    lines: lines.map(line => ({ orderLine: line.ID, quantity: line.quantity })),
  });
  const received = await successful('buyer', `PurchaseOrders(${order.ID})`);
  const first = await successful('ap', 'registerInvoice', {
    ...key(received, 'orderID'), reference: ref('FIRST-INV'), currency: 'INR', declaredTotal: '89.99',
    lines: [{ orderLine: lines[0].ID, quantity: 1, unitPrice: '89.99' }],
  });
  assert.equal(first.status, 'MATCHED');
  const partial = await successful('buyer', `PurchaseOrders(${order.ID})`);
  assert.equal((await call('buyer', 'closeOrder', key(partial, 'orderID'))).status, 409);
  const second = await successful('ap', 'registerInvoice', {
    ...key(partial, 'orderID'), reference: ref('NEXT-INV'), currency: 'INR', declaredTotal: '230.00',
    lines: lines.map(line => ({ orderLine: line.ID, quantity: 2, unitPrice: line.unitPrice })),
  });
  assert.equal(second.status, 'MATCHED');
  const allocations = (await successful('auditor', `invoiceProgress(orderID=${order.ID})`)).value;
  assert.equal(allocations.find(line => line.orderLine === lines[0].ID).matched, 3);
  const fullyMatched = await successful('buyer', `PurchaseOrders(${order.ID})`);
  const closed = await successful('buyer', 'closeOrder', key(fullyMatched, 'orderID'));
  assert.equal(closed.status, 'CLOSED');
  assert.equal((await call('receiver', 'postReceipt', {
    ...key(closed, 'orderID'), reference: ref('LATE-GR'), lines: [{ orderLine: lines[0].ID, quantity: 1 }],
  })).status, 409);
  const conflicting = await orderFixture();
  const line = conflicting.lines[0];
  await successful('receiver', 'postReceipt', {
    ...key(conflicting.order, 'orderID'), reference: ref('OVER-GR'),
    lines: [{ orderLine: line.ID, quantity: line.quantity }],
  });
  const beforeFirst = await successful('buyer', `PurchaseOrders(${conflicting.order.ID})`);
  const invoicePayload = parent => ({
    ...key(parent, 'orderID'), reference: ref('OVER-INV'), currency: 'INR', declaredTotal: '179.98',
    lines: [{ orderLine: line.ID, quantity: 2, unitPrice: '89.99' }],
  });
  assert.equal((await successful('ap', 'registerInvoice', invoicePayload(beforeFirst))).status, 'MATCHED');
  const beforeSecond = await successful('buyer', `PurchaseOrders(${conflicting.order.ID})`);
  const overflow = await successful('ap', 'registerInvoice', invoicePayload(beforeSecond));
  assert.equal(overflow.status, 'EXCEPTION');
  assert.match(overflow.exceptions, /cumulative billed units exceed ordered units/);
  assert.equal((await successful('buyer', `invoiceProgress(orderID=${conflicting.order.ID})`)).value[0].matched, 2);
});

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
  const expectedHistory = [
    [draft.ID, 'REQUISITION_CREATED', 'demo.requester'],
    [draft.ID, 'REQUISITION_SUBMITTED', 'demo.requester'],
    [draft.ID, 'REQUISITION_APPROVED', 'demo.approver'],
    [order.ID, 'ORDER_ISSUED', 'demo.buyer'],
    [receipt.ID, 'RECEIPT_POSTED', 'demo.receiver'],
    [invoice.ID, 'INVOICE_REGISTERED', 'demo.ap'],
    [invoice.ID, 'INVOICE_RECONCILED', 'demo.ap'],
  ];
  for (const [resource, event, actor] of expectedHistory) {
    assert.ok(history.some(entry => entry.resource === resource && entry.event === event &&
      entry.actor === actor && entry.organization === 'ASTER' && Number.isFinite(Date.parse(entry.occurredAt))), event);
  }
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

test('reports persisted supplier commitments, exact amounts, and tenant-scoped analytics', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const path = `analytics(from=${today},through=${today},supplierID=${supplier})`;
  const before = await successful('auditor', path);
  const { order } = await orderFixture();
  const after = await successful('auditor', path);
  assert.equal(after.purchaseOrders - before.purchaseOrders, 1);
  const committed = report => report.currencies.find(row => row.currency === 'INR')?.committedValue ?? '0.00';
  const minor = decimal => BigInt(String(decimal).replace('.', ''));
  assert.equal(minor(committed(after)) - minor(committed(before)), 31999n);
  assert.ok(after.monthly.some(line => line.month === today.slice(0, 7) && line.currency === 'INR'));
  assert.ok(after.suppliers.every(row => row.supplier === order.supplier_ID));
  assert.equal((await call('requester', path)).status, 403);
  assert.equal((await call('harbor', path)).status, 404);
  const harbor = await successful('harbor', `analytics(from=${today},through=${today},supplierID=null)`);
  assert.equal(harbor.purchaseOrders, 0);
  assert.equal(harbor.currencies.length, 0);
  assert.equal((await call('auditor', `analytics(from=2020-01-01,through=${today},supplierID=null)`)).status, 400);
});
