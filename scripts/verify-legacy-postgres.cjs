const cds = require('@sap/cds');
const assert = require('node:assert/strict');
const { migratePostgres, readMigration } = require('./migrate-postgres.cjs');

async function verifyLegacy() {
  if (cds.env.requires.db.credentials?.database !== 'enterpriseos_qa_legacy') {
    throw new Error('Use the isolated enterpriseos_qa_legacy database created by the QA harness.');
  }
  const db = await cds.connect.to('db');
  try {
    const existing = await db.run("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
    assert.equal(existing.length, 0);
    const migration = readMigration('001-baseline.sql');
    await db.tx(async tx => {
      for (const statement of migration.statements) await tx.run(statement);
      await tx.run(`INSERT INTO enterpriseos_Requisitions (id, organization, title, supplier_id, requester, status, currency, total)
        VALUES ('legacy-request','ASTER','Legacy fixture','legacy-supplier','demo.requester','DRAFT','INR',10.25)`);
    });
    await assert.rejects(migratePostgres(db), { code: '23503' });
    const [rolledBack] = await db.run("SELECT to_regclass('public.enterpriseos_schema_history') AS history");
    assert.equal(rolledBack.history, null);
    await db.run(`INSERT INTO enterpriseos_Suppliers (id, organization, code, name)
      VALUES ('legacy-supplier','ASTER','LEGACY','Legacy supplier')`);
    assert.equal((await migratePostgres(db)).version, 5);
    assert.deepEqual((await migratePostgres(db)).applied, []);
    const [preserved] = await db.run("SELECT title, total FROM enterpriseos_Requisitions WHERE id='legacy-request'");
    assert.equal(preserved.title, 'Legacy fixture');
    assert.equal(Number(preserved.total), 10.25);
    console.log('Legacy PostgreSQL adoption, blocked orphan migration, rollback and replay passed.');
  } finally {
    await db.disconnect();
  }
}

verifyLegacy().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
