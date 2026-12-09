const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { publicPreview } = require('../server');

let server;
let origin;
const service = '/odata/v4/procurement/';
before(async () => {
  server = await publicPreview({ port: 0, practice: true });
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

function fetchPath(path, { cookie, data, requestOrigin = origin, method = data ? 'POST' : 'GET' } = {}) {
  return fetch(origin + path, {
    method,
    headers: { ...(data && { 'Content-Type': 'application/json', Origin: requestOrigin }), ...(cookie && { Cookie: cookie }) },
    body: data && JSON.stringify(data),
  });
}

async function startPractice() {
  const response = await fetchPath('/workbench/auth/practice', { data: {} });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly.*SameSite=Strict/);
  return response.headers.get('Set-Cookie').split(';')[0];
}

test('two public visitors practice CAP workflows in separate organizations', async () => {
  const route = service + 'createRequisition';
  assert.equal((await fetchPath(route, { data: {} })).status, 405);
  assert.equal((await fetchPath('/workbench/auth/practice', { data: {}, requestOrigin: 'https://other.invalid' })).status, 403);
  const cookie = await startPractice();
  const other = await startPractice();
  const profile = await fetchPath(service + 'session()', { cookie }).then(response => response.json());
  const otherProfile = await fetchPath(service + 'session()', { cookie: other }).then(response => response.json());
  assert.match(profile.organization, /^LAB_/);
  assert.notEqual(profile.organization, otherProfile.organization);
  const suppliers = (await fetchPath(service + 'Suppliers', { cookie }).then(response => response.json())).value;
  const supplierID = suppliers.find(row => row.name === 'Deccan Industrial Supplies').ID;
  const input = { supplierID, title: 'Reviewer practice request', currency: 'INR',
    lines: [{ description: 'Safety latch', quantity: 2, unitPrice: '200.00' }] };
  assert.equal((await fetchPath(route, { cookie, data: input, requestOrigin: 'https://other.invalid' })).status, 405);
  const created = await fetchPath(route, { cookie, data: input });
  assert.equal(created.status, 200);
  const draft = await created.json();
  assert.equal(draft.organization, profile.organization);
  assert.equal((await fetchPath(service + `Requisitions(${draft.ID})`, { cookie: other })).status, 404);
  const submit = await fetchPath(service + 'submitRequisition', { cookie, data: { requisitionID: draft.ID, expectedVersion: draft.version } });
  assert.equal(submit.status, 200);
  const row = await submit.json();
  const decision = { requisitionID: row.ID, expectedVersion: row.version, approve: true };
  assert.equal((await fetchPath(service + 'decideRequisition', { cookie, data: decision })).status, 403);
  assert.equal((await fetchPath('/workbench/auth/practice-role', { cookie, data: { role: 'approver' } })).status, 204);
  const approved = await fetchPath(service + 'decideRequisition', { cookie, data: decision });
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).status, 'APPROVED');
  assert.equal((await fetchPath(service + '$batch', { cookie, data: {} })).status, 405);
  assert.equal((await fetchPath(service + `Requisitions(${draft.ID})`)).status, 404);
});
