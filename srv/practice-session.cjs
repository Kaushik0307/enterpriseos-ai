const { createHash, randomBytes, randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const express = require('express');

const cookie = 'enterpriseos-practice';
const sessionLife = 60 * 60_000;
const inviteLimit = 12;
const actions = new Set([
  'createSupplier', 'createRequisition', 'submitRequisition', 'reviseRequisition', 'decideRequisition',
  'issueOrder', 'postReceipt', 'registerInvoice', 'reconcileInvoice', 'closeOrder', 'markNotificationRead', 'askPolicy',
]);
const roles = ['Requester', 'Approver', 'Buyer', 'Receiver', 'AccountsPayable', 'Auditor'];
const tables = {
  Suppliers: [],
  Requisitions: ['supplier_ID'],
  RequisitionLines: ['requisition_ID'],
  PurchaseOrders: ['requisition_ID', 'supplier_ID'],
  PurchaseOrderLines: ['purchaseOrder_ID'],
  GoodsReceipts: ['purchaseOrder_ID', 'supplier_ID'],
  GoodsReceiptLines: ['receipt_ID', 'purchaseOrder_ID', 'orderLine_ID'],
  Invoices: ['purchaseOrder_ID', 'supplier_ID'],
  InvoiceLines: ['invoice_ID', 'orderLine_ID'],
};
const sessions = new Map();
const requestCookies = new WeakMap();
const entity = name => `enterpriseos.${name}`;
const { INSERT, SELECT, DELETE } = cds.ql;
let purging;
let starting = 0;

function key(request) {
  const token = (requestCookies.get(request) ?? '').split(';').map(value => value.trim())
    .find(value => value.startsWith(cookie + '='))?.slice(cookie.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? createHash('sha256').update(token).digest('hex') : null;
}

function captureCookie(request) {
  const value = request.get('Cookie');
  if (value) requestCookies.set(request, value);
  delete request.headers.cookie;
}

function current(request) {
  const session = sessions.get(key(request));
  return session && session.expires > Date.now() ? session : null;
}

function origin(request) {
  const configured = process.env.ENTERPRISEOS_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  if (configured) {
    try {
      const value = new URL(configured);
      if (value.protocol === 'https:' && value.origin === configured.replace(/\/$/, '')) return value.origin;
    } catch { return null; }
    return null;
  }
  const direct = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress);
  const host = request.get('Host') ?? '';
  return direct && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) ? `http://${host}` : null;
}

function sameOrigin(request) {
  return origin(request) === request.get('Origin');
}

function permitWrite(request) {
  const action = /^\/odata\/v4\/procurement\/(\w+)$/.exec(request.path)?.[1];
  const session = current(request);
  if (!session || !sameOrigin(request) || request.get('Idempotency-Key') ||
      request.method !== 'POST' || !actions.has(action) || session.remaining < 1) return false;
  session.remaining--;
  return true;
}

function principal(request) {
  const session = current(request);
  if (!session) return null;
  const approver = session.role === 'approver';
  return new cds.User({
    id: approver ? 'arjun.mehta' : 'ananya.rao',
    roles: approver ? ['Approver'] : roles,
    attr: { organization: session.organization, approvalLimit: '250000.00', approvalCurrency: 'INR' },
  });
}

async function clone(organization) {
  await cds.db.tx(async tx => {
    const ids = new Map();
    await tx.run(INSERT.into(entity('Organizations')).entries({ code: organization, name: 'Sahyadri Components · Practice' }));
    for (const [table, links] of Object.entries(tables)) {
      const originals = await tx.run(SELECT.from(entity(table)).where({ organization: 'ASTER' }));
      if (!originals.length) continue;
      const records = originals.map(row => {
        const ID = randomUUID();
        ids.set(row.ID, ID);
        const next = { ...row, organization, ID };
        for (const link of links) {
          if (!ids.has(row[link])) throw new Error('Missing practice data relationship.');
          next[link] = ids.get(row[link]);
        }
        return next;
      });
      await tx.run(INSERT.into(entity(table)).entries(records));
    }
  });
}

function purgeExpired() {
  if (purging) return purging;
  purging = (async () => {
    for (const [identifier, session] of sessions) {
      if (session.expires > Date.now()) continue;
      const { organization } = session;
      await cds.db.tx(async tx => {
        for (const table of ['Notifications', 'NotificationJobs', 'Outbox', 'AuditEvents', ...Object.keys(tables).reverse()]) {
          await tx.run(DELETE.from(entity(table)).where({ organization }));
        }
        await tx.run(DELETE.from(entity('Organizations')).where({ code: organization }));
      });
      sessions.delete(identifier);
    }
  })().finally(() => { purging = null; });
  return purging;
}

function mount(app) {
  function secured(request, response, next) {
    response.set('Cache-Control', 'no-store');
    if (!sameOrigin(request)) return response.status(403).json({ error: { message: 'A same-origin request is required.' } });
    next();
  }
  const json = express.json({ limit: '1kb' });
  app.post('/workbench/auth/practice', secured, json, async (request, response) => {
    if (current(request)) return response.status(204).end();
    await purgeExpired();
    if (sessions.size + starting >= inviteLimit) {
      return response.status(503).json({ error: { message: 'All practice workspaces are in use. Try again later.' } });
    }
    starting++;
    try {
      const organization = 'LAB_' + randomBytes(8).toString('hex').toUpperCase();
      await clone(organization);
      const token = randomBytes(32).toString('base64url');
      const identifier = createHash('sha256').update(token).digest('hex');
      sessions.set(identifier, { organization, role: 'operator', expires: Date.now() + sessionLife, remaining: 120 });
      return response.cookie(cookie, token, { httpOnly: true, secure: origin(request).startsWith('https:'), sameSite: 'strict',
        path: '/', maxAge: sessionLife }).status(204).end();
    } finally {
      starting--;
    }
  });
  app.post('/workbench/auth/practice-role', secured, json, (request, response) => {
    const session = current(request);
    if (!session) return response.status(401).json({ error: { message: 'Start a practice workspace first.' } });
    if (!['operator', 'approver'].includes(request.body?.role)) return response.status(400).end();
    session.role = request.body.role;
    return response.status(204).end();
  });
}

module.exports = { mount, current, captureCookie, permitWrite, principal };
