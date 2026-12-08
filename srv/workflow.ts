import cds, { type Request, type Service, type Transaction } from '@sap/cds';
import { allowPolicyRequest, askPolicy } from './policy';
import {
  claim, currency, distinct, fail, lines, matchInvoice, money, quantity, reference, text, toMinor,
  type Currency, type InvoiceLine, type OrderLine,
} from './rules';

const { SELECT, INSERT, UPDATE, DELETE } = cds.ql;
const db = {
  suppliers: 'enterpriseos.Suppliers',
  requisitions: 'enterpriseos.Requisitions',
  requisitionLines: 'enterpriseos.RequisitionLines',
  orders: 'enterpriseos.PurchaseOrders',
  orderLines: 'enterpriseos.PurchaseOrderLines',
  receipts: 'enterpriseos.GoodsReceipts',
  receiptLines: 'enterpriseos.GoodsReceiptLines',
  invoices: 'enterpriseos.Invoices',
  invoiceLines: 'enterpriseos.InvoiceLines',
  audit: 'enterpriseos.AuditEvents',
  outbox: 'enterpriseos.Outbox',
};
const roles = ['Requester', 'Approver', 'Buyer', 'Receiver', 'AccountsPayable', 'Auditor'];

type Context = { organization: string; actor: string; tx: Transaction };
type Versioned = { ID: string; status: string; version: number };
type Requisition = Versioned & { title: string; supplier_ID: string; requester: string; currency: Currency; total: string };
type Order = Versioned & { supplier_ID: string; currency: Currency; total: string };
type Invoice = Versioned & { purchaseOrder_ID: string; currency: Currency };
type DraftLine = { description: string; quantity: number; unitPrice: string };
type ReceiptInput = { orderLine: string; quantity: number };

function organizationOf(request: Request): string {
  const organization = claim(request.user.attr.organization);
  if (!organization || !/^[A-Z][A-Z0-9_-]{1,23}$/.test(organization)) {
    fail(403, 'An authorized purchasing organization is required.');
  }
  return organization;
}

function context(request: Request): Context {
  return { organization: organizationOf(request), actor: request.user.id, tx: cds.tx(request) };
}

async function read<T>(ctx: Context, table: string, ID: string): Promise<T> {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ID)) {
    fail(400, 'Provide a valid record identifier.');
  }
  const row = await ctx.tx.run(SELECT.one.from(table).where({ ID, organization: ctx.organization }));
  return row ?? fail(404, 'Record was not found in your organization.');
}

async function transition(
  ctx: Context, table: string, row: Versioned, expected: number, fields: Record<string, unknown> = {},
) {
  if (expected !== row.version) fail(409, 'This record changed. Refresh and try again.');
  const changed = await ctx.tx.run(
    UPDATE.entity(table).set({ ...fields, version: row.version + 1 })
      .where({ ID: row.ID, organization: ctx.organization, version: expected, status: row.status }),
  );
  if (changed !== 1) fail(409, 'This record changed. Refresh and try again.');
}

function requireState(row: Versioned, status: string): void {
  if (row.status !== status) fail(409, `This action requires status ${status.toLowerCase()}.`);
}

async function audit(ctx: Context, event: string, resource: string, detail?: string) {
  const ID = cds.utils.uuid();
  const occurredAt = new Date().toISOString();
  await ctx.tx.run(INSERT.into(db.audit).entries({
    ID, occurredAt, organization: ctx.organization, actor: ctx.actor, event, resource, detail,
  }));
  await ctx.tx.run(INSERT.into(db.outbox).entries({
    ID: cds.utils.uuid(), organization: ctx.organization, auditEvent_ID: ID, event, resource, createdAt: occurredAt,
  }));
}

async function orderedLines(ctx: Context, orderID: string): Promise<OrderLine[]> {
  return await ctx.tx.run(
    SELECT.from(db.orderLines).where({ purchaseOrder_ID: orderID, organization: ctx.organization }),
  ) as OrderLine[];
}

async function receivedQuantities(ctx: Context, orderID: string): Promise<Map<string, number>> {
  const rows = await ctx.tx.run(
    SELECT.from(db.receiptLines).columns('orderLine_ID', 'quantity')
      .where({ purchaseOrder_ID: orderID, organization: ctx.organization }),
  ) as { orderLine_ID: string; quantity: number }[];
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.orderLine_ID, (totals.get(row.orderLine_ID) ?? 0) + row.quantity);
  return totals;
}

function validateOrderLines(orderLines: OrderLine[], input: ReceiptInput[]) {
  distinct(input.map(line => line.orderLine));
  const ordered = new Set(orderLines.map(line => line.ID));
  if (input.some(line => !ordered.has(line.orderLine))) fail(400, 'A line does not belong to the purchase order.');
}

async function insertInvoiceLines(ctx: Context, invoice: string, input: InvoiceLine[]) {
  await ctx.tx.run(INSERT.into(db.invoiceLines).entries(input.map(line => ({
    ID: cds.utils.uuid(), invoice_ID: invoice, orderLine_ID: line.orderLine,
    organization: ctx.organization, quantity: line.quantity, unitPrice: line.unitPrice,
  }))));
}

function invoiceValues(input: InvoiceLine[], declaredTotal: unknown, invoiceCurrency: Currency) {
  return {
    lines: lines(input).map(line => ({
      orderLine: line.orderLine, quantity: quantity(line.quantity), unitPrice: money(toMinor(line.unitPrice)),
    })),
    declaredTotal: money(toMinor(declaredTotal)),
    currency: invoiceCurrency,
  };
}

function matchValues(issues: string[]) {
  return { status: issues.length ? 'EXCEPTION' : 'MATCHED', exceptions: JSON.stringify(issues) };
}

module.exports = cds.service.impl(function (this: Service) {
  this.before('*', request => { organizationOf(request); });

  this.on('session', request => ({
    username: request.user.id,
    organization: organizationOf(request),
    roles: roles.filter(role => request.user.is(role)),
    approvalLimit: claim(request.user.attr.approvalLimit),
  }));

  this.on('receiptProgress', async request => {
    const ctx = context(request);
    const order = await read<Order>(ctx, db.orders, request.data.orderID);
    const received = await receivedQuantities(ctx, order.ID);
    return [...received].map(([orderLine, quantity]) => ({ orderLine, received: quantity }));
  });

  this.on('askPolicy', request => {
    const organization = organizationOf(request);
    allowPolicyRequest(organization, request.user.id);
    return askPolicy(request.data.question, organization);
  });

  this.on('createRequisition', async request => {
    const ctx = context(request);
    const input = request.data;
    const supplier = await read<{ active: boolean }>(ctx, db.suppliers, input.supplierID);
    if (!supplier.active) fail(400, 'Select an active supplier.');
    const draftLines = lines<DraftLine>(input.lines).map((line, index) => ({
      ID: cds.utils.uuid(), organization: ctx.organization, position: index + 1,
      description: text(line.description, 'line description', 120),
      quantity: quantity(line.quantity), unitPrice: money(toMinor(line.unitPrice)),
    }));
    const total = money(draftLines.reduce((sum, line) => sum + toMinor(line.unitPrice) * BigInt(line.quantity), 0n));
    const ID = cds.utils.uuid();
    await ctx.tx.run(INSERT.into(db.requisitions).entries({
      ID, organization: ctx.organization, title: text(input.title, 'requisition title', 120),
      description: input.description?.trim(), currency: currency(input.currency),
      supplier_ID: input.supplierID, total, requester: ctx.actor, status: 'DRAFT', version: 1,
    }));
    await ctx.tx.run(INSERT.into(db.requisitionLines).entries(draftLines.map(line => ({ ...line, requisition_ID: ID }))));
    await audit(ctx, 'REQUISITION_CREATED', ID);
    return read(ctx, db.requisitions, ID);
  });

  this.on('submitRequisition', async request => {
    const ctx = context(request);
    const { requisitionID, expectedVersion } = request.data;
    const row = await read<Requisition>(ctx, db.requisitions, requisitionID);
    if (row.requester !== ctx.actor) fail(403, 'Only the requester can submit this requisition.');
    requireState(row, 'DRAFT');
    await transition(ctx, db.requisitions, row, expectedVersion, { status: 'SUBMITTED' });
    await audit(ctx, 'REQUISITION_SUBMITTED', row.ID);
    return read(ctx, db.requisitions, row.ID);
  });

  this.on('decideRequisition', async request => {
    const ctx = context(request);
    const { requisitionID, expectedVersion, approve, reason } = request.data;
    const row = await read<Requisition>(ctx, db.requisitions, requisitionID);
    requireState(row, 'SUBMITTED');
    if (row.requester === ctx.actor) fail(403, 'An approver cannot decide their own requisition.');
    const limit = claim(request.user.attr.approvalLimit);
    const limitCurrency = claim(request.user.attr.approvalCurrency);
    if (approve && (!limit || limitCurrency !== row.currency || toMinor(row.total) > toMinor(limit))) {
      fail(403, 'The requisition is outside your approval limit or currency.');
    }
    const status = approve ? 'APPROVED' : 'REJECTED';
    const detail = !approve || reason?.trim() ? text(reason, 'decision note', 500) : null;
    await transition(ctx, db.requisitions, row, expectedVersion, { status, decisionReason: detail, decidedBy: ctx.actor });
    await audit(ctx, `REQUISITION_${status}`, row.ID, detail ?? undefined);
    return read(ctx, db.requisitions, row.ID);
  });

  this.on('issueOrder', async request => {
    const ctx = context(request);
    const { requisitionID, expectedVersion } = request.data;
    const row = await read<Requisition>(ctx, db.requisitions, requisitionID);
    requireState(row, 'APPROVED');
    await transition(ctx, db.requisitions, row, expectedVersion, { status: 'ORDERED' });
    const ID = cds.utils.uuid();
    const input = await ctx.tx.run(
      SELECT.from(db.requisitionLines).where({ requisition_ID: row.ID, organization: ctx.organization }),
    ) as (DraftLine & { position: number })[];
    await ctx.tx.run(INSERT.into(db.orders).entries({
      ID, organization: ctx.organization, requisition_ID: row.ID, supplier_ID: row.supplier_ID,
      title: row.title, status: 'OPEN', currency: row.currency, total: row.total, version: 1,
    }));
    await ctx.tx.run(INSERT.into(db.orderLines).entries(input.map(line => ({
      ID: cds.utils.uuid(), organization: ctx.organization, purchaseOrder_ID: ID,
      position: line.position, quantity: line.quantity, description: line.description, unitPrice: line.unitPrice,
    }))));
    await audit(ctx, 'ORDER_ISSUED', ID, `Requisition ${row.ID}`);
    return read(ctx, db.orders, ID);
  });

  this.on('postReceipt', async request => {
    const ctx = context(request);
    const { orderID, expectedVersion } = request.data;
    const receiptRef = reference(request.data.reference);
    const input = lines<ReceiptInput>(request.data.lines).map(line => ({
      orderLine: line.orderLine, quantity: quantity(line.quantity),
    }));
    const order = await read<Order>(ctx, db.orders, orderID);
    await transition(ctx, db.orders, order, expectedVersion);
    const duplicate = await ctx.tx.run(SELECT.one.from(db.receipts).where({
      organization: ctx.organization, supplier_ID: order.supplier_ID, reference: receiptRef,
    }));
    if (duplicate) fail(409, 'This supplier receipt reference already exists.');
    const orderLines = await orderedLines(ctx, order.ID);
    validateOrderLines(orderLines, input);
    const received = await receivedQuantities(ctx, order.ID);
    for (const line of input) received.set(line.orderLine, (received.get(line.orderLine) ?? 0) + line.quantity);
    if (orderLines.some(line => (received.get(line.ID) ?? 0) > line.quantity)) {
      fail(409, 'Received units cannot exceed ordered units.');
    }
    const status = orderLines.every(line => received.get(line.ID) === line.quantity) ? 'RECEIVED' : 'PART_RECEIVED';
    const ID = cds.utils.uuid();
    await ctx.tx.run(INSERT.into(db.receipts).entries({
      ID, organization: ctx.organization, purchaseOrder_ID: order.ID, supplier_ID: order.supplier_ID, reference: receiptRef,
    }));
    await ctx.tx.run(INSERT.into(db.receiptLines).entries(input.map(line => ({
      ID: cds.utils.uuid(), organization: ctx.organization, receipt_ID: ID, purchaseOrder_ID: order.ID,
      orderLine_ID: line.orderLine, quantity: line.quantity,
    }))));
    await ctx.tx.run(UPDATE.entity(db.orders).set({ status }).where({ ID: order.ID, organization: ctx.organization }));
    await audit(ctx, 'RECEIPT_POSTED', ID, `Order ${order.ID} · ${receiptRef}`);
    return read(ctx, db.receipts, ID);
  });

  this.on('registerInvoice', async request => {
    const ctx = context(request);
    const { orderID, expectedVersion, declaredTotal } = request.data;
    const invoiceRef = reference(request.data.reference);
    const values = invoiceValues(request.data.lines, declaredTotal, currency(request.data.currency));
    const order = await read<Order>(ctx, db.orders, orderID);
    await transition(ctx, db.orders, order, expectedVersion);
    const duplicate = await ctx.tx.run(SELECT.one.from(db.invoices).where({
      organization: ctx.organization, supplier_ID: order.supplier_ID, reference: invoiceRef,
    }));
    if (duplicate) fail(409, 'This supplier invoice reference already exists.');
    const existing = await ctx.tx.run(SELECT.one.from(db.invoices).where({
      organization: ctx.organization, purchaseOrder_ID: order.ID,
    }));
    if (existing) fail(409, 'An invoice is already registered for this order.');
    const orderLines = await orderedLines(ctx, order.ID);
    validateOrderLines(orderLines, values.lines);
    const issues = matchInvoice(order, orderLines, await receivedQuantities(ctx, order.ID), values);
    const ID = cds.utils.uuid();
    const matched = matchValues(issues);
    await ctx.tx.run(INSERT.into(db.invoices).entries({
      ID, organization: ctx.organization, purchaseOrder_ID: order.ID, supplier_ID: order.supplier_ID,
      reference: invoiceRef, currency: values.currency, declaredTotal: values.declaredTotal, version: 1, ...matched,
    }));
    await insertInvoiceLines(ctx, ID, values.lines);
    await audit(ctx, 'INVOICE_REGISTERED', ID, `${matched.status} · ${invoiceRef}`);
    return read(ctx, db.invoices, ID);
  });

  this.on('reconcileInvoice', async request => {
    const ctx = context(request);
    const { invoiceID, expectedVersion, declaredTotal, reason } = request.data;
    const note = text(reason, 'correction reason', 500);
    const invoice = await read<Invoice>(ctx, db.invoices, invoiceID);
    requireState(invoice, 'EXCEPTION');
    const order = await read<Order>(ctx, db.orders, invoice.purchaseOrder_ID);
    const values = invoiceValues(request.data.lines, declaredTotal, currency(request.data.currency));
    await transition(ctx, db.orders, order, order.version);
    const orderLines = await orderedLines(ctx, order.ID);
    validateOrderLines(orderLines, values.lines);
    const issues = matchInvoice(order, orderLines, await receivedQuantities(ctx, order.ID), values);
    const matched = matchValues(issues);
    await transition(ctx, db.invoices, invoice, expectedVersion, {
      currency: values.currency, declaredTotal: values.declaredTotal, ...matched,
    });
    await ctx.tx.run(DELETE.from(db.invoiceLines).where({ invoice_ID: invoice.ID, organization: ctx.organization }));
    await insertInvoiceLines(ctx, invoice.ID, values.lines);
    await audit(ctx, `INVOICE_${matched.status === 'MATCHED' ? 'RECONCILED' : 'REVIEWED'}`, invoice.ID, note);
    return read(ctx, db.invoices, invoice.ID);
  });
});
