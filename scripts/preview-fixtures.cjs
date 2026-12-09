const { randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const supplier_ID = '180e6aaa-8893-4d4e-a2cb-6034ff982110';
const harborSupplier = '7957a8d3-a3f0-46bf-9f28-f40d657d8421';

module.exports = (db, { indianWorkspace = false } = {}) => db.tx(async tx => {
  const now = Date.now();
  const ID = randomUUID;
  const insert = (entity, entries) => tx.run(cds.ql.INSERT.into(`enterpriseos.${entity}`).entries(entries));
  const update = (entity, key, values) => tx.run(cds.ql.UPDATE.entity(`enterpriseos.${entity}`).set(values).where(key));
  if (indianWorkspace) {
    await update('Organizations', { code: 'ASTER' }, { name: 'Sahyadri Components' });
    await update('Organizations', { code: 'HARBOR' }, { name: 'Konkan Supply Works' });
    await update('Suppliers', { ID: supplier_ID }, { name: 'Deccan Industrial Supplies' });
    await update('Suppliers', { ID: harborSupplier }, { name: 'Konkan Fabrication House' });
  }
  const date = hours => new Date(now - hours * 3_600_000).toISOString();
  const requisitions = [
    { ID: ID(), title: 'Packaging line maintenance kit', status: 'ORDERED', total: '300.00', organization: 'ASTER', supplier_ID },
    { ID: ID(), title: 'Spare machine guards', status: 'SUBMITTED', total: '750.00', organization: 'ASTER', supplier_ID },
    { ID: ID(), title: 'Warehouse scanner supplies', status: 'ORDERED', total: '480.00', organization: 'ASTER', supplier_ID },
    { ID: ID(), title: 'Maintenance kits for site B', status: 'DRAFT', total: '95.00', organization: 'HARBOR', supplier_ID: harborSupplier },
  ];
  await insert('Requisitions', requisitions.map(row => ({
    ...row, currency: 'INR', requester: indianWorkspace ? (row.organization === 'ASTER' ? 'ananya.rao' : 'dev.patel') : 'preview.requester',
    createdAt: date(96), modifiedAt: date(72),
  })));
  const parts = { organization: 'ASTER', position: 1 };
  const ordered = { organization: 'ASTER', supplier_ID, currency: 'INR', createdAt: date(48), modifiedAt: date(24) };
  const orders = [
    { ...ordered, ID: ID(), requisition_ID: requisitions[0].ID, title: requisitions[0].title, status: 'PART_RECEIVED', total: '300.00' },
    { ...ordered, ID: ID(), requisition_ID: requisitions[2].ID, title: requisitions[2].title, status: 'OPEN', total: '480.00' },
  ];
  await insert('RequisitionLines', [
    { ...parts, ID: ID(), requisition_ID: requisitions[0].ID, description: 'Roller assembly', unitPrice: '100.00', quantity: 3 },
    { ...parts, ID: ID(), requisition_ID: requisitions[1].ID, description: 'Machine guard', unitPrice: '125.00', quantity: 6 },
    { ...parts, ID: ID(), requisition_ID: requisitions[2].ID, description: 'Scanner battery', unitPrice: '120.00', quantity: 4 },
  ]);
  await insert('PurchaseOrders', orders);
  const orderLine = ID();
  await insert('PurchaseOrderLines', [
    { ...parts, ID: orderLine, purchaseOrder_ID: orders[0].ID, description: 'Roller assembly', unitPrice: '100.00', quantity: 3 },
    { ...parts, ID: ID(), purchaseOrder_ID: orders[1].ID, description: 'Scanner battery', unitPrice: '120.00', quantity: 4 },
  ]);
  const receipt = ID();
  await insert('GoodsReceipts', {
    ID: receipt, organization: 'ASTER', supplier_ID, purchaseOrder_ID: orders[0].ID,
    reference: 'GR-DEMO-01', createdAt: date(24), modifiedAt: date(24),
  });
  await insert('GoodsReceiptLines', {
    ID: ID(), organization: 'ASTER', receipt_ID: receipt, purchaseOrder_ID: orders[0].ID, orderLine_ID: orderLine, quantity: 2,
  });
  const invoice = ID();
  await insert('Invoices', {
    ...ordered, ID: invoice, purchaseOrder_ID: orders[0].ID, reference: 'INV-DEMO-01',
    status: 'EXCEPTION', declaredTotal: '300.00',
    exceptions: JSON.stringify(['Line 1: billed units exceed received units.']),
  });
  await insert('InvoiceLines', { ID: ID(), organization: 'ASTER', invoice_ID: invoice, orderLine_ID: orderLine, quantity: 3, unitPrice: '100.00' });
  await insert('AuditEvents', [
    { ID: ID(), organization: 'ASTER', occurredAt: date(72), actor: indianWorkspace ? 'ananya.rao' : 'preview.requester', event: 'REQUISITION_SUBMITTED', resource: requisitions[1].ID },
    { ID: ID(), organization: 'ASTER', occurredAt: date(48), actor: indianWorkspace ? 'kavya.nair' : 'preview.buyer', event: 'ORDER_ISSUED', resource: orders[0].ID },
    { ID: ID(), organization: 'ASTER', occurredAt: date(24), actor: indianWorkspace ? 'rohan.kulkarni' : 'preview.receiving', event: 'RECEIPT_POSTED', resource: receipt },
    { ID: ID(), organization: 'ASTER', occurredAt: date(20), actor: indianWorkspace ? 'meera.iyer' : 'preview.ap', event: 'INVOICE_EXCEPTION', resource: invoice },
  ]);
});
