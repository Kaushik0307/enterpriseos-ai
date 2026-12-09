const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const { persistentWorkspace } = require('../server');

test('verified accounts retain private records and admit only the invited independent approver',
  { skip: process.env.ENTERPRISEOS_TEST_POSTGRES !== '1' }, async () => {
    const suffix = randomUUID().slice(0, 8);
    const owner = `owner-${suffix}@example.test`;
    const reviewer = `approver-${suffix}@example.test`;
    const outsider = `outsider-${suffix}@example.test`;
    const identities = new Map([owner, reviewer, outsider].map(email => [email, randomUUID()]));
    const delivered = new Set();
    const provider = {
      async send(email) { delivered.add(email); return true; },
      async verify(email, code) {
        return code === '123456' && delivered.delete(email) && identities.has(email)
          ? { email, subject: identities.get(email) } : null;
      },
    };
    const origin = 'http://127.0.0.1:1';
    const server = await persistentWorkspace({ origin, provider, localTest: true, port: 0 });
    const base = `http://127.0.0.1:${server.address().port}`;
    const auth = '/workbench/auth/';
    const api = '/odata/v4/procurement/';
    async function request(path, { cookie, data, expected = 200, suppliedOrigin = origin } = {}) {
      const headers = cookie ? { Cookie: cookie } : {};
      if (data !== undefined) Object.assign(headers, { Origin: suppliedOrigin, 'Content-Type': 'application/json' });
      const res = await fetch(base + path, {
        headers, method: data === undefined ? 'GET' : 'POST', body: data === undefined ? undefined : JSON.stringify(data),
      });
      const text = await res.text();
      assert.equal(res.status, expected, `${path}: ${text}`);
      return { body: text ? JSON.parse(text) : null, setCookie: res.headers.get('Set-Cookie') };
    }
    const startLogin = email => request(auth + 'request-code', { data: { email }, expected: 202 });
    async function login(email, invite) {
      await startLogin(email);
      const { setCookie } = await request(auth + 'verify-code', { data: { email, code: '123456', invite }, expected: 204 });
      assert.match(setCookie, /^__Host-enterpriseos=[^;]+;.*HttpOnly.*SameSite=Strict/i);
      return setCookie.split(';', 1)[0];
    }
    const session = cookie => request(api + 'session()', { cookie });
    try {
      const { body: config } = await request('/workbench/config');
      assert.equal(config.emailCodeAccess, true);
      await request(api + 'session()', { expected: 401 });
      await request(auth + 'request-code', { data: { email: owner }, suppliedOrigin: 'https://example.test', expected: 403 });
      await request(auth + 'verify-code', { data: { email: owner, code: '000000' }, expected: 401 });
      const firstCookie = await login(owner);
      const { body: first } = await session(firstCookie);
      assert.match(first.organization, /^ORG_[0-9A-F]{16}$/);
      assert.deepEqual(new Set(first.roles), new Set(['Requester', 'Approver', 'Buyer', 'Receiver', 'AccountsPayable', 'Auditor']));
      const { body: supplier } = await request(api + 'createSupplier', {
        cookie: firstCookie, data: { code: 'PUN-' + suffix, name: 'Pune Fastener Works' },
      });
      const { body: draft } = await request(api + 'createRequisition', { cookie: firstCookie, data: {
        title: 'Plant maintenance spares', supplierID: supplier.ID, currency: 'INR',
        lines: [{ description: 'Sealed bearing', quantity: 2, unitPrice: '500.00' }],
      } });
      const { body: submitted } = await request(api + 'submitRequisition', {
        cookie: firstCookie, data: { requisitionID: draft.ID, expectedVersion: draft.version },
      });
      const decision = { requisitionID: draft.ID, expectedVersion: submitted.version, approve: true };
      await request(api + 'decideRequisition', { cookie: firstCookie, data: decision, expected: 403 });
      await request(auth + 'logout', { cookie: firstCookie, data: {}, expected: 204 });
      await request(api + 'session()', { cookie: firstCookie, expected: 401 });
      const ownerCookie = await login(owner);
      assert.equal((await session(ownerCookie)).body.organization, first.organization);
      assert.equal((await request(api + `Requisitions(${draft.ID})`, { cookie: ownerCookie })).body.ID, draft.ID);

      const outsiderCookie = await login(outsider);
      assert.notEqual((await session(outsiderCookie)).body.organization, first.organization);
      await request(api + `Requisitions(${draft.ID})`, { cookie: outsiderCookie, expected: 404 });
      await request(auth + 'workspace', { cookie: outsiderCookie, data: { organization: first.organization }, expected: 404 });
      const { body: { invitation } } = await request(auth + 'invite-approver', {
        cookie: ownerCookie, data: { email: reviewer }, expected: 201,
      });
      await startLogin(outsider);
      await request(auth + 'verify-code', { data: { email: outsider, code: '123456', invite: invitation }, expected: 409 });
      const approverCookie = await login(reviewer, invitation);
      const { body: joined } = await session(approverCookie);
      assert.equal(joined.organization, first.organization);
      assert.deepEqual(joined.roles, ['Approver']);
      const { body: workspaces } = await request(auth + 'workspaces', { cookie: approverCookie });
      assert.deepEqual(workspaces.workspaces.map(item => [item.code, item.owner]), [[first.organization, false]]);
      await request(auth + 'workspace', { cookie: approverCookie, data: { organization: first.organization }, expected: 204 });
      await request(auth + 'invite-approver', { cookie: approverCookie, data: { email: outsider }, expected: 403 });
      await request(api + 'createSupplier', { cookie: approverCookie, data: { code: 'REJECT', name: 'Test supplier' }, expected: 403 });
      const { body: approved } = await request(api + 'decideRequisition', { cookie: approverCookie, data: decision });
      assert.equal(approved.status, 'APPROVED');
      await startLogin(reviewer);
      await request(auth + 'verify-code', { data: { email: reviewer, code: '123456', invite: invitation }, expected: 409 });
    } finally {
      await new Promise(resolve => server.close(resolve));
      await cds.db.disconnect();
    }
  });
