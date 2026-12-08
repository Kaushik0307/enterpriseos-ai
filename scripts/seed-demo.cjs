const origin = new URL(process.env.ENTERPRISEOS_DEMO_ORIGIN ?? 'http://127.0.0.1:4004');
if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(origin.hostname)) {
  throw new Error('Demo seeding requires a local loopback workbench.');
}
const supplierID = '180e6aaa-8893-4d4e-a2cb-6034ff982110';

async function action(role, route, payload) {
  const headers = { Authorization: 'Basic ' + Buffer.from(`demo.${role}:workbench-demo`).toString('base64') };
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch(new URL(`/odata/v4/procurement/${route}`, origin), {
    headers, method: payload ? 'POST' : 'GET', body: payload ? JSON.stringify(payload) : undefined,
  });
  if (!response.ok) throw new Error(`${route} returned ${response.status}`);
  return response.json();
}

const versionKey = (row, field) => ({ [field]: row.ID, expectedVersion: row.version });

async function seed() {
  const configuration = await fetch(new URL('/workbench/config', origin)).then(response => response.json());
  if (!configuration.localDemo) throw new Error('Select the local demo profile before seeding.');
  if ((await action('auditor', 'Requisitions/$count')) > 0) {
    console.log('Existing local demo records retained.');
    return;
  }
  const draft = await action('requester', 'createRequisition', {
    title: 'Packaging line maintenance kit', supplierID, currency: 'INR',
    description: 'Service items for the packaging line preventive maintenance cycle.',
    lines: [{ description: 'Roller assemblies', quantity: 4, unitPrice: '42.50' }, { description: 'Guard latches', quantity: 2, unitPrice: '65.00' }],
  });
  const submitted = await action('requester', 'submitRequisition', versionKey(draft, 'requisitionID'));
  const approved = await action('approver', 'decideRequisition', { ...versionKey(submitted, 'requisitionID'), approve: true });
  const order = await action('buyer', 'issueOrder', versionKey(approved, 'requisitionID'));
  const items = (await action('receiver', `PurchaseOrderLines?$filter=purchaseOrder_ID%20eq%20${order.ID}&$orderby=position`)).value;
  await action('receiver', 'postReceipt', {
    ...versionKey(order, 'orderID'), reference: 'GR-DEMO-01',
    lines: items.map(line => ({ orderLine: line.ID, quantity: line.position === 1 ? 3 : line.quantity })),
  });
  const partial = await action('ap', `PurchaseOrders(${order.ID})`);
  const invoice = await action('ap', 'registerInvoice', {
    ...versionKey(partial, 'orderID'), reference: 'INV-DEMO-01', currency: 'INR', declaredTotal: '300.00',
    lines: items.map(line => ({ orderLine: line.ID, quantity: line.quantity, unitPrice: line.unitPrice })),
  });
  if (invoice.status !== 'EXCEPTION') throw new Error('The example should have a short-delivery invoice exception.');
  const second = await action('requester', 'createRequisition', {
    title: 'Spare machine guards', supplierID, currency: 'INR',
    lines: [{ description: 'Machine guard', quantity: 6, unitPrice: '125.00' }],
  });
  await action('requester', 'submitRequisition', versionKey(second, 'requisitionID'));
  console.log('Created a submitted requisition and invoice exception INV-DEMO-01.');
}

seed().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
