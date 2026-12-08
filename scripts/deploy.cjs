const { existsSync } = require('node:fs');

const profile = process.argv[2];
if (!['localfile', 'postgres'].includes(profile)) {
  throw new Error('Choose the localfile or postgres database profile.');
}
process.env.CDS_ENV = profile;
const cds = require('@sap/cds');

async function deploy() {
  if (profile === 'localfile' && existsSync('enterpriseos.sqlite')) {
    throw new Error('A local demo database already exists. Use the localfile profile to keep its records.');
  }
  const db = await cds.connect.to('db');
  try {
    await cds.deploy('*').to(db);
  } finally {
    await db.disconnect();
  }
}

deploy().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
