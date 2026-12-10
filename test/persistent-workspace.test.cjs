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

      await request(auth + 'sample-workspace', { data: {}, expected: 401 });
      await request(auth + 'sample-workspace', { cookie: approverCookie, data: {}, expected: 403 });
      await Promise.all([1, 2].map(() => request(auth + 'sample-workspace', { cookie: ownerCookie, data: {}, expected: 204 })));
      const { body: sample } = await session(ownerCookie);
      assert.match(sample.organization, /^SAMPLE_[0-9A-F]{16}$/);
      assert.equal(sample.organizationName, 'Sample procurement workspace');
      const accountRows = async path => (await request(api + path, { cookie: ownerCookie })).body.value;
      const requisitions = await accountRows('Requisitions');
      assert.equal(requisitions.length, 9);
      assert.deepEqual(new Set(requisitions.map(row => row.status)), new Set(['DRAFT', 'SUBMITTED', 'REJECTED', 'APPROVED', 'ORDERED']));
      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const reportPath = `analytics(from=${yesterday},through=${today},supplierID=null)`;
      const { body: report } = await request(api + reportPath, { cookie: ownerCookie });
      assert.equal(report.pendingApprovals, 2);
      assert.deepEqual(report.currencies, [{ currency: 'INR', committedValue: '19200.00', matchedValue: '6050.00', exceptionValue: '5550.00' }]);
      const sampleNotices = await cds.db.run(cds.ql.SELECT.from('enterpriseos.NotificationJobs')
        .where({ organization: sample.organization, recipient: first.username }));
      assert.deepEqual(sampleNotices.map(notice => notice.event).sort(), ['REQUISITION_APPROVED', 'REQUISITION_REJECTED']);
      const editableDraft = requisitions.find(row => row.status === 'DRAFT');
      assert.equal(editableDraft.requester, first.username);
      const { body: sampleApproved } = await request(api + 'submitRequisition', {
        cookie: ownerCookie, data: { requisitionID: editableDraft.ID, expectedVersion: editableDraft.version },
      });
      assert.equal(sampleApproved.status, 'SUBMITTED');
      assert.equal((await accountRows('Suppliers')).length, 3);
      const orders = await accountRows('PurchaseOrders');
      assert.equal(orders.length, 4);
      assert.deepEqual(new Set(orders.map(row => row.status)), new Set(['OPEN', 'PART_RECEIVED', 'RECEIVED', 'CLOSED']));
      assert.equal((await accountRows('GoodsReceipts')).length, 3);
      const invoices = await accountRows('Invoices');
      assert.equal(invoices.length, 4);
      assert.deepEqual(new Set(invoices.map(row => row.status)), new Set(['MATCHED', 'EXCEPTION']));
      assert.ok((await accountRows('AuditEvents')).length >= 20);
      await request(api + `Requisitions(${editableDraft.ID})`, { cookie: outsiderCookie, expected: 404 });
      await request(auth + 'workspace', { cookie: outsiderCookie, data: { organization: sample.organization }, expected: 404 });
      await request(auth + 'workspace', { cookie: ownerCookie, data: { organization: first.organization }, expected: 204 });
      assert.deepEqual((await accountRows('Requisitions')).map(row => row.ID), [draft.ID]);
      await request(auth + 'workspace', { cookie: ownerCookie, data: { organization: sample.organization }, expected: 204 });
      assert.equal((await accountRows('Requisitions')).length, 9);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await cds.db.disconnect();
    }
  });
