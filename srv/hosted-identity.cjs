function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) return url;
  } catch {
    // Missing and malformed URLs both fail the startup check.
  }
  return null;
}

function assertHostedIdentity(auth, environment = process.env) {
  const production = environment.NODE_ENV === 'production' ||
    (environment.CDS_ENV ?? '').split(/[\s,]+/).includes('production');
  if (!production) return;
  if (auth?.kind !== 'xsuaa') throw new Error('Production requires the CAP XSUAA authentication strategy.');
  const binding = auth.credentials;
  if (!binding?.clientid || !binding?.clientsecret || !binding?.xsappname ||
      !binding?.uaadomain || !httpsUrl(binding.url)) {
    throw new Error('Production requires an HTTPS XSUAA service binding with client credentials.');
  }
  const origin = httpsUrl(environment.ENTERPRISEOS_PUBLIC_ORIGIN);
  if (!origin || origin.origin !== environment.ENTERPRISEOS_PUBLIC_ORIGIN) {
    throw new Error('Production requires ENTERPRISEOS_PUBLIC_ORIGIN set to the exact HTTPS origin.');
  }
}

module.exports = { assertHostedIdentity };
