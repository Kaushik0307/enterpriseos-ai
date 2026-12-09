const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const cds = require('@sap/cds');
const { signedInWorkspace } = require('../server');
const { passwordRecord } = require('../srv/local-session.cjs');

const password = 'synthetic-test-password';
const observer = 'aditi.sharma';
const accounts = [
  ['ananya.rao', 'Ananya Rao', 'Requester', 'ASTER'],
  ['kavya.nair', 'Kavya Nair', 'Buyer', 'ASTER'],
  ['requester@example.test', 'Email requester', 'Requester', 'ASTER'],
  [observer, 'Aditi Sharma', 'Auditor', 'HARBOR'],
].map(([username, name, role, organization]) => ({
  username, name, roles: [role], organization, ...passwordRecord(password),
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
