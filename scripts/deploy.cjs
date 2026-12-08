const { existsSync } = require('node:fs');
const { migratePostgres } = require('./migrate-postgres.cjs');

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
    if (profile === 'postgres') {
      const fixtures = process.argv.includes('--fixtures');
      if (fixtures && process.env.NODE_ENV === 'production') {
        throw new Error('Synthetic fixtures require a local development profile.');
      }
      console.log(await migratePostgres(db, { fixtures }));
    } else {
      await cds.deploy('*').to(db);
    }
  } finally {
    await db.disconnect();
  }
}

deploy().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
