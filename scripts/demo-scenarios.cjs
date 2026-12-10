const assert = require('node:assert/strict');
const cds = require('@sap/cds');

const previewSupplierID = '180e6aaa-8893-4d4e-a2cb-6034ff982110';
const identities = {
  requester: ['ananya.rao', 'Requester'],
  approver: ['arjun.mehta', 'Approver'],
  buyer: ['kavya.nair', 'Buyer'],
  receiver: ['rohan.kulkarni', 'Receiver'],
  payable: ['meera.iyer', 'AccountsPayable'],
};

const references = {
  draft: 'DEMO-01 Pune workstation setup',
  pending: 'DEMO-02 Nashik safety restock',
  rejected: 'DEMO-03 Nagpur conveyor review',
  overLimit: 'DEMO-04 Nashik pump overhaul',
  split: 'DEMO-05 Pune warehouse scanner batch',
  exception: 'DEMO-06 Pune packaging rollers',
  matched: 'DEMO-07 Nagpur safety latches',
};

module.exports.references = references;
module.exports.seed = async (service, db, { organization = 'ASTER', owner } = {}) => {
  const { SELECT } = cds.ql;
  let supplierID = previewSupplierID;
  function command(actor, event, data) {
    const [id, role] = actor === 'owner' ? [owner, 'Requester'] : identities[actor];
    const user = new cds.User({
      id: actor === 'owner' ? owner : owner ? `sample.${id}` : id, roles: [role],
      attr: {
        organization,
        ...(role === 'Approver' && { approvalCurrency: 'INR', approvalLimit: '250000.00' }),
      },
    });
    if (owner) return service.dispatch(new cds.Request({ event, data, user, context: db.context, tx: db }));
    return service.tx({ user }, tx => tx.send(event, data));
  }
  const version = (row, key) => ({ [key]: row.ID, expectedVersion: row.version });
  const status = (record, expected) => {
    assert.equal(record.status, expected);
    return record;
  };
  const orderAt = ID => db.run(SELECT.one.from('enterpriseos.PurchaseOrders').where({ ID, organization }));

  async function draft(title, description, quantity, unitPrice, actor = 'requester') {
    return status(await command(actor, 'createRequisition', {
      title, supplierID, currency: 'INR', lines: [{ description, quantity, unitPrice }],
    }), 'DRAFT');
  }
  async function submit(row, actor = 'requester') {
    return status(await command(actor, 'submitRequisition', version(row, 'requisitionID')), 'SUBMITTED');
  }
  async function approve(row) {
    return command('approver', 'decideRequisition', { ...version(row, 'requisitionID'), approve: true });
  }
  async function issue(title, description, quantity, unitPrice) {
    const approved = status(await approve(await submit(await draft(title, description, quantity, unitPrice))), 'APPROVED');
    const order = status(await command('buyer', 'issueOrder', version(approved, 'requisitionID')), 'OPEN');
    const line = await db.run(SELECT.one.from('enterpriseos.PurchaseOrderLines').where({ purchaseOrder_ID: order.ID, organization }));
    return { order, line };
  }
  async function receive(record, reference, quantity, expected) {
    await command('receiver', 'postReceipt', {
      ...version(await orderAt(record.order.ID), 'orderID'), reference, lines: [{ orderLine: record.line.ID, quantity }],
    });
    status(await orderAt(record.order.ID), expected);
  }
  async function invoice(record, reference, quantity, declaredTotal, expected) {
    return status(await command('payable', 'registerInvoice', {
      ...version(await orderAt(record.order.ID), 'orderID'), reference, declaredTotal, currency: 'INR',
      lines: [{ orderLine: record.line.ID, quantity, unitPrice: record.line.unitPrice }],
    }), expected);
  }
  async function close(record) {
    return command('buyer', 'closeOrder', version(await orderAt(record.order.ID), 'orderID'));
  }

  const firstSupplier = await command('buyer', 'createSupplier', { code: 'DEMO-PUNE-CAL', name: 'Pune Calibration Works' });
  if (owner) supplierID = firstSupplier.ID;
  const editableRequester = owner ? 'owner' : 'requester';
  await draft(references.draft, 'Workstation monitor', 2, '7500.00', editableRequester);
  await submit(await draft(references.pending, 'Safety kit', 3, '1200.00'));
  const rejection = await submit(await draft(references.rejected, 'Safety latch kit', 4, '125.00', editableRequester), editableRequester);
  status(await command('approver', 'decideRequisition', {
    ...version(rejection, 'requisitionID'), approve: false, reason: 'Confirm the equipment model.',
  }), 'REJECTED');
  const aboveCap = await submit(await draft(references.overLimit, 'Pump seal kit', 100, '3000.00'));
  if (!owner) await assert.rejects(approve(aboveCap), { status: 403 });

  const split = await issue(references.split, 'Warehouse scanner', 3, '1850.00');
  await receive(split, 'DEMO-GR-051', 3, 'RECEIVED');
  await invoice(split, 'DEMO-INV-051', 1, '1850.00', 'MATCHED');
  if (!owner) await assert.rejects(close(split), { status: 409 });
  await invoice(split, 'DEMO-INV-052', 2, '3700.00', 'MATCHED');
  status(await close(split), 'CLOSED');

  const exception = await issue(references.exception, 'Roller assembly', 3, '1850.00');
  await receive(exception, 'DEMO-GR-061', 2, 'PART_RECEIVED');
  const blocked = await invoice(exception, 'DEMO-INV-061', 3, '5550.00', 'EXCEPTION');
  assert.ok(JSON.parse(blocked.exceptions).includes('Line 1: billed units exceed received units.'));

  const ready = await issue(references.matched, 'Safety latch kit', 4, '125.00');
  await receive(ready, 'DEMO-GR-071', 4, 'RECEIVED');
  await invoice(ready, 'DEMO-INV-071', 4, '500.00', 'MATCHED');

  if (owner) {
    supplierID = (await command('buyer', 'createSupplier', { code: 'DEMO-NGP-SAF', name: 'Nagpur Safety Supply' })).ID;
    const approval = await draft('DEMO-08 Nagpur machine guards', 'Machine guard panel', 5, '2100.00', 'owner');
    status(await approve(await submit(approval, 'owner')), 'APPROVED');
    supplierID = (await command('buyer', 'createSupplier', { code: 'DEMO-NSK-DRV', name: 'Nashik Drive Components' })).ID;
    await issue('DEMO-09 Nashik drive spares', 'Timing belt', 8, '950.00');
  }
};
