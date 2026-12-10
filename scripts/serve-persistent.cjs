const { managedAuthProvider } = require('../srv/managed-auth.cjs');
const { persistentWorkspace } = require('../server');
const cds = require('@sap/cds');

async function start() {
  const database = cds.env.requires.db;
  if (database?.kind !== 'postgres') throw new Error('Enable the PostgreSQL configuration profile.');
  const ca = process.env.ENTERPRISEOS_DB_CA_PEM;
  database.credentials = { ...database.credentials, ssl: { rejectUnauthorized: true, ...(ca && { ca }) } };
  const methods = new Set((process.env.ENTERPRISEOS_AUTH_METHODS || process.env.ENTERPRISEOS_AUTH_METHOD || 'email')
    .split(',').map(method => method.trim()));
  if (![...methods].every(method => ['github', 'google', 'email'].includes(method))) {
    throw new Error('Configure sign-in methods using github, google and email.');
  }
  await persistentWorkspace({
    origin: process.env.ENTERPRISEOS_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL,
    provider: managedAuthProvider(),
    githubAccess: methods.has('github'), googleAccess: methods.has('google'), emailCodeAccess: methods.has('email'),
  });
}

start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
