const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { migrateSqlite } = require('../scripts/migrate-sqlite.cjs');

const approvedSchema = readFileSync(join(__dirname, '../db/migrations/sqlite/002-baseline.sql'), 'utf8');
const legacySchema = approvedSchema.replace(/,\n  CONSTRAINT c__\w+\n  FOREIGN KEY\(\w+\)\n  REFERENCES \w+\(\w+\)\n  DEFERRABLE INITIALLY DEFERRED/g, '');
const sample = '17772082-6d08-4dcf-9620-88a55b701000';

function fixture(context, orphan = false) {
  const directory = mkdtempSync(join(tmpdir(), 'enterpriseos-migrate-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const sourcePath = join(directory, 'legacy.sqlite');
  const source = new DatabaseSync(sourcePath);
  source.exec(legacySchema);
  source.exec("INSERT INTO enterpriseos_Organizations (code, name) VALUES ('ASTER', 'Migration fixture')");
  if (!orphan) source.prepare('INSERT INTO enterpriseos_Suppliers (ID,organization,code,name) VALUES (?,?,?,?)')
    .run(sample, 'ASTER', 'LEGACY', 'Migration supplier');
  source.prepare(`INSERT INTO enterpriseos_Requisitions (ID,organization,title,supplier_ID,requester,status,currency,total)
    VALUES (?,?,?,?,?,?,?,?)`).run(sample, 'ASTER', 'Keep approved data', sample, 'demo.requester', 'DRAFT', 'INR', 10.25);
  assert.equal(source.prepare('PRAGMA foreign_key_list(enterpriseos_Requisitions)').all().length, 0);
  source.close();
  return { sourcePath, target: join(directory, 'candidate.sqlite') };
}

test('migrates a legacy SQLite copy and keeps an independent rollback snapshot', async context => {
  const { sourcePath, target } = fixture(context);
  const original = readFileSync(sourcePath);
  const result = await migrateSqlite(sourcePath, target);
  assert.equal(result.version, 4);
  assert.equal(result.counts.enterpriseos_Requisitions, 1);
  assert.deepEqual(readFileSync(sourcePath), original);
  const db = new DatabaseSync(target);
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4);
    assert.equal(db.prepare('PRAGMA foreign_key_list(enterpriseos_Requisitions)').all().length, 1);
    assert.equal(db.prepare('SELECT title FROM enterpriseos_Requisitions').get().title, 'Keep approved data');
    assert.equal(db.prepare('SELECT count(*) AS count FROM enterpriseos_CommandReceipts').get().count, 0);
  } finally {
    db.close();
  }
  const prior = new DatabaseSync(result.previous, { readOnly: true });
  try {
    assert.equal(prior.prepare('SELECT total FROM enterpriseos_Requisitions').get().total, 10.25);
    assert.equal(prior.prepare('PRAGMA user_version').get().user_version, 0);
  } finally {
    prior.close();
  }
  await assert.rejects(migrateSqlite(sourcePath, target), { code: 'EEXIST' });
});

test('does not publish a candidate when a legacy foreign-key violation blocks migration', async context => {
  const { sourcePath, target } = fixture(context, true);
  const original = readFileSync(sourcePath);
  await assert.rejects(migrateSqlite(sourcePath, target), /foreign-key violations/);
  assert.equal(existsSync(target), false);
  assert.equal(existsSync(target + '.previous.sqlite'), true);
  assert.deepEqual(readFileSync(sourcePath), original);
});
