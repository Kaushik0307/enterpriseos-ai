const { managedEmailProvider } = require('../srv/managed-email.cjs');
const { persistentWorkspace } = require('../server');
const cds = require('@sap/cds');

async function start() {
  const database = cds.env.requires.db;
  if (database?.kind !== 'postgres') throw new Error('Enable the PostgreSQL configuration profile.');
  const ca = process.env.ENTERPRISEOS_DB_CA_PEM;
  database.credentials = { ...database.credentials, ssl: { rejectUnauthorized: true, ...(ca && { ca }) } };
  await persistentWorkspace({
    origin: process.env.ENTERPRISEOS_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL,
    provider: managedEmailProvider(),
    githubAccess: process.env.ENTERPRISEOS_AUTH_METHOD === 'github',
  });
}

start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
