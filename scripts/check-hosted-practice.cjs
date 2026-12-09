const assert = require('node:assert/strict');

const base = new URL(process.argv[2] || 'https://enterpriseos-ai-preview.onrender.com/workbench/');
if (base.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
  throw new Error('Use an HTTPS demo origin or a local loopback origin.');
}
const odata = '/odata/v4/procurement/';

async function request(path, { cookie, data, status = 200 } = {}) {
  const response = await fetch(new URL(path, base), {
    headers: { ...(cookie && { Cookie: cookie }),
      ...(data && { Origin: base.origin, 'Content-Type': 'application/json' }) },
    method: data ? 'POST' : 'GET',
    body: data && JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(45_000),
  });
  assert.equal(response.status, status, path);
  if (status === 204) return response.headers;
  return response.json();
}

async function startPractice() {
  const headers = await request('/workbench/auth/practice', { data: {}, status: 204 });
  const cookie = headers.get('Set-Cookie');
  assert.match(cookie, /HttpOnly/i);
  if (base.protocol === 'https:') assert.match(cookie, /Secure/i);
  return cookie.split(';')[0];
}

async function verify() {
  const cookie = await startPractice();
  const other = await startPractice();
  const read = (path, status, actor = cookie) => request(odata + path, { cookie: actor, status });
  const command = (path, data, status) => request(odata + path, { cookie, data, status });
  const switchRole = role => request('/workbench/auth/practice-role', { cookie, data: { role }, status: 204 });
  const refs = (rows, prefix) => rows.find(row => row.title.startsWith(prefix));
  const from = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const through = new Date().toISOString().slice(0, 10);
  const initial = await read(`analytics(from=${from},through=${through},supplierID=null)`);
  assert.equal(initial.requisitions, 10);
  assert.equal(initial.pendingApprovals, 3);
  assert.equal(initial.purchaseOrders, 5);
  assert.equal(initial.matchedInvoices, 3);
  assert.equal(initial.invoiceExceptions, 2);
  assert.deepEqual(initial.currencies, [
    { currency: 'INR', committedValue: '12380.00', matchedValue: '6050.00', exceptionValue: '5850.00' },
  ]);
  console.log('PASS initial analytics, amounts and reconciliation totals');

  const reqs = (await read('Requisitions')).value;
  const [draft, pending, rejected, overLimit] = ['DEMO-01', 'DEMO-02', 'DEMO-03', 'DEMO-04'].map(prefix => refs(reqs, prefix));
  assert.deepEqual([draft.status, pending.status, rejected.status, overLimit.status], ['DRAFT', 'SUBMITTED', 'REJECTED', 'SUBMITTED']);
  await read(`Requisitions(${draft.ID})`, 404, other);
  console.log('PASS record states and isolation across two public sessions');

  const version = (row, key) => ({ [key]: row.ID, expectedVersion: row.version });
  const accept = row => ({ ...version(row, 'requisitionID'), approve: true });
  await command('decideRequisition', accept(pending), 403);
  await switchRole('approver');
  await command('decideRequisition', accept(overLimit), 403);
  assert.equal((await read(`Requisitions(${overLimit.ID})`)).status, 'SUBMITTED');
  assert.equal((await command('decideRequisition', accept(pending))).status, 'APPROVED');
  await switchRole('operator');
  let notice;
  for (let attempt = 0; attempt < 16; attempt++) {
    [notice] = (await read(`Notifications?$filter=resource eq ${pending.ID}`)).value;
    if (notice) break;
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  assert.equal(notice?.event, 'REQUISITION_APPROVED');
  await command('markNotificationRead', { notificationID: notice.ID });
  assert.ok((await read(`Notifications(${notice.ID})`)).readAt);
  console.log('PASS independent approvals, over-limit approval refusal and in-app notice');

  const revised = await command('reviseRequisition', {
    ...version(rejected, 'requisitionID'), title: rejected.title + ' model confirmed', supplierID: rejected.supplier_ID,
    currency: 'INR', lines: [{ description: 'Safety latch kit', quantity: 4, unitPrice: '125.00' }],
  });
  assert.equal(revised.status, 'DRAFT');
  assert.equal((await command('submitRequisition', version(revised, 'requisitionID'))).status, 'SUBMITTED');
  await command('createSupplier', { code: 'DEMO-PUNE-CAL', name: 'Duplicate example' }, 409);
  console.log('PASS rejected-request revision, resubmission and unique supplier code');

  const orders = (await read('PurchaseOrders')).value;
  const [closed, partial, ready] = ['DEMO-05', 'DEMO-06', 'DEMO-07'].map(prefix => refs(orders, prefix));
  const paid = (await read(`Invoices?$filter=purchaseOrder_ID eq ${closed.ID}`)).value;
  assert.deepEqual(paid.map(row => [row.reference, row.status]).sort(), [
    ['DEMO-INV-051', 'MATCHED'], ['DEMO-INV-052', 'MATCHED'],
  ]);
  assert.equal(closed.status, 'CLOSED');
  assert.equal(partial.status, 'PART_RECEIVED');
  const [line] = (await read(`PurchaseOrderLines?$filter=purchaseOrder_ID eq ${partial.ID}`)).value;
  const [invoice] = (await read(`Invoices?$filter=reference eq 'DEMO-INV-061'`)).value;
  assert.equal(invoice.status, 'EXCEPTION');
  const billed = { currency: 'INR', declaredTotal: '5550.00',
    lines: [{ orderLine: line.ID, quantity: 3, unitPrice: '1850.00' }] };
  await command('registerInvoice', { ...version(partial, 'orderID'), ...billed, reference: 'DEMO-INV-061' }, 409);
  await command('closeOrder', version(partial, 'orderID'), 409);
  await command('postReceipt', {
    ...version(partial, 'orderID'), reference: 'DEMO-GR-062', lines: [{ orderLine: line.ID, quantity: 1 }],
  });
  const received = await read(`PurchaseOrders(${partial.ID})`);
  assert.equal(received.status, 'RECEIVED');
  await command('closeOrder', version(received, 'orderID'), 409);
  assert.equal((await command('reconcileInvoice', {
    ...version(invoice, 'invoiceID'), ...billed, reason: 'Final unit received and verified.',
  })).status, 'MATCHED');
  assert.equal((await command('closeOrder', version(await read(`PurchaseOrders(${received.ID})`), 'orderID'))).status, 'CLOSED');
  assert.equal((await command('closeOrder', version(ready, 'orderID'))).status, 'CLOSED');
  const audit = (await read(`AuditEvents?$filter=resource eq ${invoice.ID}`)).value;
  assert.ok(audit.some(event => event.event === 'INVOICE_RECONCILED' && event.detail === 'Final unit received and verified.'));
  console.log('PASS split billing, duplicate invoice, partial receipt, reconciliation, audit and closure');

  const policy = await command('askPolicy', { question: 'What is the policy on duplicate supplier invoice references?' });
  assert.ok(policy.sources.some(source => source.id === 'AP-04'));
  const shared = await request(odata + `Invoices?$filter=reference eq 'DEMO-INV-061'`);
  assert.equal(shared.value[0].status, 'EXCEPTION');
  console.log('PASS policy citation and unchanged shared dataset');
}

verify().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
