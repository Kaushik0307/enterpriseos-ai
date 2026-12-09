const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const cds = require('@sap/cds');
const { publicPreview } = require('../server');

let server;
let origin;
const service = '/odata/v4/procurement/';

before(async () => {
  server = await publicPreview({ port: 0 });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (cds.db) await cds.db.disconnect();
});

test('public preview serves seeded CAP data under a fixed read-only auditor identity', async () => {
  const clientHeaders = { Authorization: 'Basic ' + Buffer.from('demo.harbor:workbench-demo').toString('base64') };
  const profile = await fetch(origin + service + 'session()', { headers: clientHeaders }).then(response => response.json());
  assert.equal(profile.username, 'portfolio-auditor');
  assert.equal(profile.organization, 'ASTER');
  assert.deepEqual(profile.roles, ['Auditor']);
  const invoices = (await fetch(origin + service + 'Invoices').then(response => response.json())).value;
  const invoiceByReference = new Map(invoices.map(invoice => [invoice.reference, invoice]));
  assert.equal(invoiceByReference.get('INV-DEMO-01').status, 'EXCEPTION');
  assert.equal(invoiceByReference.get('DEMO-INV-061').status, 'EXCEPTION');
  assert.equal(invoiceByReference.get('DEMO-INV-051').status, 'MATCHED');
  assert.equal(invoiceByReference.get('DEMO-INV-052').status, 'MATCHED');
  await cds.db.disconnect();
  const reconnected = (await fetch(origin + service + 'Invoices').then(response => response.json())).value;
  assert.deepEqual(reconnected, invoices);
  const requests = (await fetch(origin + service + 'Requisitions').then(response => response.json())).value;
  assert.equal(requests.length, 10);
  assert.equal(requests.every(row => row.organization === 'ASTER'), true);
  assert.equal((await fetch(origin + service + '$metadata')).status, 200);
  const config = await fetch(origin + '/workbench/config').then(response => response.json());
  assert.equal(config.localDemo, false);
  assert.equal(config.publicPreview, true);
  assert.equal(config.notificationCenter, false);
  for (const [method, route] of [['POST', 'createRequisition'], ['POST', '$batch'], ['DELETE', 'Invoices'], ['PATCH', 'Invoices']]) {
    assert.equal((await fetch(origin + service + route, { method, headers: clientHeaders })).status, 405);
  }
  const after = (await fetch(origin + service + 'Invoices').then(response => response.json())).value;
  assert.deepEqual(after, invoices);
});
