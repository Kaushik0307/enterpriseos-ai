const { createHash } = require('node:crypto');
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function managedAuthProvider(environment = process.env) {
  const url = new URL(environment.ENTERPRISEOS_AUTH_URL || 'http://invalid.local');
  const key = environment.ENTERPRISEOS_AUTH_PUBLISHABLE_KEY ?? '';
  if (url.href !== url.origin + '/' || url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error('Configure the dedicated Supabase Auth project URL and publishable key.');
  }
  async function post(path, body) {
    return fetch(new URL('/auth/v1/' + path, url), {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(6500),
    });
  }
  let enabled = {};
  let checkedAt = 0;
  let checking;
  return {
    async enabledProviders() {
      if (Date.now() - checkedAt < 30_000) return enabled;
      checking ??= (async () => {
        try {
          const response = await fetch(new URL('/auth/v1/settings', url), {
            headers: { apikey: key }, redirect: 'error', signal: AbortSignal.timeout(2500),
          });
          if (!response.ok) throw new Error('Auth settings are unavailable.');
          enabled = (await response.json()).external ?? {};
          checkedAt = Date.now();
        } catch {
          checkedAt = Date.now() - 25_000;
        } finally {
          checking = undefined;
        }
        return enabled;
      })();
      return checking;
    },
    authorizeOAuth(method, callback, verifier) {
      const authorize = new URL('/auth/v1/authorize', url);
      authorize.search = new URLSearchParams({
        provider: method, redirect_to: callback,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 's256',
      });
      return authorize.href;
    },
    async verifyOAuth(method, code, verifier) {
      const response = await post('token?grant_type=pkce', { auth_code: code, code_verifier: verifier });
      if (response.status >= 500) throw new Error('Social sign-in is unavailable.');
      if (!response.ok) return null;
      const { user } = await response.json();
      if (!uuid.test(user?.id ?? '') || !user.email_confirmed_at || !Array.isArray(user.identities)) return null;
      const identity = user.identities.find(identity => identity.provider === method)?.identity_data;
      return identity?.email_verified === true && typeof identity.email === 'string'
        ? { subject: user.id.toLowerCase(), email: identity.email.toLowerCase() } : null;
    },
    async send(email) {
      const response = await post('otp', { email, create_user: true });
      if (response.status === 429) return false;
      if (!response.ok && ![400, 422].includes(response.status)) throw new Error('Email delivery is unavailable.');
      return true;
    },
    async verify(email, token) {
      const response = await post('verify', { email, token, type: 'email' });
      if (response.status >= 500) throw new Error('Email verification is unavailable.');
      if (!response.ok) return null;
      const { user } = await response.json();
      if (!uuid.test(user?.id ?? '') || user.email?.toLowerCase() !== email || !user.email_confirmed_at) return null;
      return { subject: user.id.toLowerCase(), email };
    },
  };
}

module.exports = { managedAuthProvider, uuid };
