const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const { persistentWorkspace } = require('../server');
const { managedAuthProvider } = require('../srv/managed-auth.cjs');

const authEnvironment = {
    ENTERPRISEOS_AUTH_URL: 'https://testing.supabase.co', ENTERPRISEOS_AUTH_PUBLISHABLE_KEY: 'sb_publishable_testing',
};

test('builds Google and GitHub authorization URLs with exact callbacks and S256 challenges', () => {
  const provider = managedAuthProvider(authEnvironment);
  const verifier = 'test-verifier';
  for (const method of ['google', 'github']) {
    const callback = `https://enterprise.example.test/workbench/auth/${method}/callback`;
    const url = new URL(provider.authorizeOAuth(method, callback, verifier));
    assert.equal(url.origin + url.pathname, 'https://testing.supabase.co/auth/v1/authorize');
    assert.equal(url.searchParams.get('provider'), method);
    assert.equal(url.searchParams.get('redirect_to'), callback);
    assert.equal(url.searchParams.get('code_challenge_method'), 's256');
    assert.equal(url.searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'));
    assert.ok(!url.href.includes(verifier));
  }
});

test('requires a verified email from the selected OAuth identity', async t => {
  const subject = randomUUID();
  const email = 'owner@example.test';
  const identity = { provider: 'google', identity_data: { email, email_verified: false } };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://testing.supabase.co/auth/v1/token?grant_type=pkce');
    assert.deepEqual(JSON.parse(options.body), { auth_code: 'code', code_verifier: 'verifier' });
    return Response.json({ user: { id: subject, email_confirmed_at: '2026-12-10T00:00:00Z', identities: [identity] } });
  });
  const provider = managedAuthProvider(authEnvironment);
  assert.equal(await provider.verifyOAuth('google', 'code', 'verifier'), null);
  identity.identity_data.email_verified = true;
  assert.equal(await provider.verifyOAuth('github', 'code', 'verifier'), null);
  assert.deepEqual(await provider.verifyOAuth('google', 'code', 'verifier'), { subject, email });
});

test('binds OAuth to the initiating browser and opens the same workspace with a linked provider',
  { skip: process.env.ENTERPRISEOS_TEST_POSTGRES !== '1' }, async () => {
    const origin = 'https://enterprise.example.test';
    const callback = method => `/workbench/auth/${method}/callback`;
    const email = `github-${randomUUID()}@example.test`;
    const subject = randomUUID();
    const issued = new Map();
    let exchangeCount = 0;
    let googleEnabled = false;
    const provider = {
      async enabledProviders() { return { github: true, google: googleEnabled, email: true }; },
      authorizeOAuth(method, callbackUrl, verifier) {
        assert.equal(callbackUrl, origin + callback(method));
        const code = randomUUID();
        issued.set(code, { method, verifier });
        return 'https://testing.supabase.co/auth/v1/authorize?issued=' + code;
      },
      async verifyOAuth(method, code, verifier) {
        exchangeCount++;
        const attempt = issued.get(code);
        if (attempt?.method !== method || attempt.verifier !== verifier) return null;
        issued.delete(code);
        return { email, subject };
      },
    };
    const server = await persistentWorkspace({ origin, provider, githubAccess: true, googleAccess: true, localTest: true, port: 0 });
    const base = `http://127.0.0.1:${server.address().port}`;
    async function begin(method = 'github', expectedOrigin = origin) {
      return fetch(base + '/workbench/auth/' + method, {
        method: 'POST', headers: { Origin: expectedOrigin, 'Content-Type': 'application/json' }, body: '{}',
      });
    }
    const finish = (code, cookie, method = 'github') => fetch(base + callback(method) + '?code=' + code, {
      redirect: 'manual', headers: cookie ? { Cookie: cookie } : {},
    });
    const cookiePair = value => value.split(';', 1)[0];
    const session = cookie => fetch(base + '/odata/v4/procurement/session()', { headers: { Cookie: cookie } });
    try {
      const config = await (await fetch(base + '/workbench/config')).json();
      assert.equal(config.githubAccess, true);
      assert.equal(config.googleAccess, false);
      assert.equal(config.emailCodeAccess, false);
      assert.equal((await begin('google')).status, 404);
      assert.equal((await begin('github', 'https://another.example.test')).status, 403);
      const start = await begin();
      assert.equal(start.status, 201);
      assert.match(start.headers.get('Set-Cookie'), /__Host-enterpriseos-oauth=.*HttpOnly; Secure; SameSite=Lax/);
      const code = new URL((await start.json()).authorize).searchParams.get('issued');
      const beginCookie = cookiePair(start.headers.get('Set-Cookie'));
      assert.equal((await finish(code)).headers.get('location'), '/workbench/?signin=retry');
      assert.equal((await finish(code, beginCookie, 'google')).headers.get('location'), '/workbench/?signin=retry');
      assert.equal(exchangeCount, 0);
      const other = await begin();
      assert.equal((await finish(code, cookiePair(other.headers.get('Set-Cookie')))).headers.get('location'), '/workbench/?signin=retry');
      const complete = await finish(code, beginCookie);
      assert.equal(complete.status, 303);
      assert.equal(complete.headers.get('Location'), '/workbench/');
      const signed = complete.headers.getSetCookie().find(cookie => cookie.startsWith('__Host-enterpriseos='));
      assert.match(signed, /HttpOnly; Secure; SameSite=Strict/);
      const first = await (await session(cookiePair(signed))).json();
      assert.match(first.organization, /^ORG_[0-9A-F]{16}$/);
      assert.equal((await finish(code, beginCookie)).headers.get('location'), '/workbench/?signin=retry');
      googleEnabled = true;
      assert.equal((await (await fetch(base + '/workbench/config')).json()).googleAccess, true);
      const returning = await begin('google');
      const nextCode = new URL((await returning.json()).authorize).searchParams.get('issued');
      const second = await finish(nextCode, cookiePair(returning.headers.get('Set-Cookie')), 'google');
      const secondCookie = second.headers.getSetCookie().find(cookie => cookie.startsWith('__Host-enterpriseos='));
      assert.equal((await (await session(cookiePair(secondCookie))).json()).organization, first.organization);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await cds.db.disconnect();
    }
  });
