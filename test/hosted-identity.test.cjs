const assert = require('node:assert/strict');
const { test } = require('node:test');
const { assertHostedIdentity } = require('../srv/hosted-identity.cjs');

const fakeBinding = {
  url: 'https://identity.example.test', uaadomain: 'identity.example.test',
  clientid: 'synthetic-client', clientsecret: 'fixture', xsappname: 'enterpriseos-fixture',
};

test('rejects demo identity in the Node and CAP production profiles', () => {
  for (const env of [{ NODE_ENV: 'production' }, { CDS_ENV: 'sandbox,production' }]) {
    assert.throws(() => assertHostedIdentity({ kind: 'mocked' }, env), /requires the CAP XSUAA/);
  }
  assert.doesNotThrow(() => assertHostedIdentity({ kind: 'mocked' }, { NODE_ENV: 'development' }));
});

test('fails closed without an XSUAA binding and exact HTTPS browser origin', () => {
  const env = { NODE_ENV: 'production', ENTERPRISEOS_PUBLIC_ORIGIN: 'https://workbench.example.test' };
  assert.throws(() => assertHostedIdentity({ kind: 'xsuaa' }, env), /service binding/);
  assert.throws(() => assertHostedIdentity({ kind: 'xsuaa', credentials: fakeBinding }, {
    ...env, ENTERPRISEOS_PUBLIC_ORIGIN: 'http://workbench.example.test',
  }), /exact HTTPS origin/);
  assert.doesNotThrow(() => assertHostedIdentity({ kind: 'xsuaa', credentials: fakeBinding }, env));
});
