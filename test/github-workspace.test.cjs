const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const cds = require('@sap/cds');
const { persistentWorkspace } = require('../server');
const { managedEmailProvider } = require('../srv/managed-email.cjs');

test('builds a Supabase GitHub authorization URL with a fixed callback and S256 challenge', () => {
  const provider = managedEmailProvider({
    ENTERPRISEOS_AUTH_URL: 'https://testing.supabase.co', ENTERPRISEOS_AUTH_PUBLISHABLE_KEY: 'sb_publishable_testing',
  });
  const callback = 'https://enterprise.example.test/workbench/auth/github/callback';
  const verifier = 'test-verifier';
  const url = new URL(provider.authorizeGitHub(callback, verifier));
  assert.equal(url.origin + url.pathname, 'https://testing.supabase.co/auth/v1/authorize');
  assert.equal(url.searchParams.get('provider'), 'github');
  assert.equal(url.searchParams.get('redirect_to'), callback);
  assert.equal(url.searchParams.get('code_challenge_method'), 's256');
  assert.equal(url.searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'));
  assert.ok(!url.href.includes(verifier));
});

test('accepts a GitHub callback only for the initiating browser and returns to the same workspace',
  { skip: process.env.ENTERPRISEOS_TEST_POSTGRES !== '1' }, async () => {
    const origin = 'https://enterprise.example.test';
    const callback = '/workbench/auth/github/callback';
    const email = `github-${randomUUID()}@example.test`;
    const subject = randomUUID();
    const issued = new Map();
    let exchangeCount = 0;
    const provider = {
      authorizeGitHub(callbackUrl, verifier) {
        assert.equal(callbackUrl, origin + callback);
        const code = randomUUID();
        issued.set(code, verifier);
        return 'https://testing.supabase.co/auth/v1/authorize?issued=' + code;
      },
      async verifyGitHub(code, verifier) {
        exchangeCount++;
        if (issued.get(code) !== verifier) return null;
        issued.delete(code);
        return { email, subject };
      },
    };
    const server = await persistentWorkspace({ origin, provider, githubAccess: true, localTest: true, port: 0 });
    const base = `http://127.0.0.1:${server.address().port}`;
    async function begin(expectedOrigin = origin) {
      return fetch(base + '/workbench/auth/github', {
        method: 'POST', headers: { Origin: expectedOrigin, 'Content-Type': 'application/json' }, body: '{}',
      });
    }
    const finish = (code, cookie) => fetch(base + callback + '?code=' + code, {
      redirect: 'manual', headers: cookie ? { Cookie: cookie } : {},
    });
    const cookiePair = value => value.split(';', 1)[0];
    const session = cookie => fetch(base + '/odata/v4/procurement/session()', { headers: { Cookie: cookie } });
    try {
      const config = await (await fetch(base + '/workbench/config')).json();
      assert.equal(config.githubAccess, true);
      assert.equal(config.emailCodeAccess, false);
      assert.equal((await begin('https://another.example.test')).status, 403);
      const start = await begin();
      assert.equal(start.status, 201);
      assert.match(start.headers.get('Set-Cookie'), /__Host-enterpriseos-oauth=.*HttpOnly; Secure; SameSite=Lax/);
      const code = new URL((await start.json()).authorize).searchParams.get('issued');
      const beginCookie = cookiePair(start.headers.get('Set-Cookie'));
      assert.equal((await finish(code)).headers.get('location'), '/workbench/?signin=retry');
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
      const returning = await begin();
      const nextCode = new URL((await returning.json()).authorize).searchParams.get('issued');
      const second = await finish(nextCode, cookiePair(returning.headers.get('Set-Cookie')));
      const secondCookie = second.headers.getSetCookie().find(cookie => cookie.startsWith('__Host-enterpriseos='));
      assert.equal((await (await session(cookiePair(secondCookie))).json()).organization, first.organization);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await cds.db.disconnect();
    }
  });
