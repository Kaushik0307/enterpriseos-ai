const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function managedEmailProvider(environment = process.env) {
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
  return {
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

module.exports = { managedEmailProvider, uuid };
