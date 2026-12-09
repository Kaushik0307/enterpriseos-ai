const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const dir = join(__dirname, '..', 'db', 'migrations', 'postgres');
const migrations = [
  '001-baseline.sql', '002-foreign-keys.sql', '003-write-durability.sql', '004-partial-invoicing.sql',
  '005-notification-queue.sql',
  '006-member-workspaces.sql',
];
const historyTable = 'enterpriseos_schema_history';
const historyTableDDL = `CREATE TABLE IF NOT EXISTS ${historyTable} (
  version INTEGER PRIMARY KEY, filename TEXT NOT NULL, checksum VARCHAR(64) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;
const normalize = value => value.toLowerCase().replace(/\s+/g, '').replaceAll('"', '').replace(/;$/, '');
const canonicalType = type => normalize(type.replace(/^varchar/i, 'character varying')
  .replace(/^decimal/i, 'numeric').replace(/^timestamp$/i, 'timestamp without time zone'));

function readMigration(file) {
  const source = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
  return {
    file,
    checksum: createHash('sha256').update(source).digest('hex'),
    statements: source.split(';').map(statement => statement.trim()).filter(Boolean),
  };
}

function baselineShape(statements) {
  return statements.filter(statement => statement.startsWith('CREATE TABLE')).map(statement => {
    const name = /^CREATE TABLE (\w+)/.exec(statement)[1].toLowerCase();
    const columns = statement.split('\n').flatMap(line => {
      const match = /^\s{2}(\w+) (VARCHAR\(\d+\)|DECIMAL\(\d+, \d+\)|INTEGER|TIMESTAMP|BOOLEAN|SMALLINT|BYTEA|TEXT|DOUBLE PRECISION|BIGINT|UUID|DATE|TIME)(?=[ ,]|$)/i.exec(line);
      return match ? [[match[1].toLowerCase(), canonicalType(match[2]), line.includes(' NOT NULL')]] : [];
    });
    return { name, columns };
  });
}

async function adoptBaseline(tx, statements, baselineTables) {
  const present = await tx.run("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");
  const names = new Set(present.map(row => row.table_name));
  const known = baselineTables.filter(table => names.has(table.name));
  if (!known.length) {
    if ([...names].some(name => name.startsWith('enterpriseos_') && name !== historyTable)) {
      throw new Error('Existing EnterpriseOS tables do not match a recognized baseline.');
    }
    for (const statement of statements) await tx.run(statement);
    return true;
  }
  if (known.length !== baselineTables.length) throw new Error('Partial legacy schema. Inspect the database before migrating.');
  const columns = await tx.run(`SELECT c.relname AS table_name, a.attname AS column_name,
    format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum`);
  for (const table of baselineTables) {
    const actual = columns.filter(row => row.table_name === table.name)
      .map(row => [row.column_name, normalize(row.type), row.not_null]);
    if (JSON.stringify(actual) !== JSON.stringify(table.columns)) {
      throw new Error(`Legacy table shape differs from the known baseline: ${table.name}.`);
    }
  }
  const constraints = await tx.run(`SELECT c.relname AS table_name, con.contype::text AS kind,
    pg_get_constraintdef(con.oid) AS definition
    FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND con.contype IN ('p','u')`);
  for (const statement of statements.filter(value => value.startsWith('CREATE TABLE'))) {
    const table = /^CREATE TABLE (\w+)/.exec(statement)[1].toLowerCase();
    const expected = [...statement.matchAll(/(?:PRIMARY KEY|UNIQUE)\s*\([^)]*\)/g)].map(match => normalize(match[0])).sort();
    const actual = constraints.filter(row => row.table_name === table).map(row => normalize(row.definition)).sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error(`Legacy keys differ on ${table}.`);
  }
  const views = await tx.run("SELECT table_name FROM information_schema.views WHERE table_schema='public'");
  for (const statement of statements.filter(value => value.startsWith('CREATE VIEW'))) {
    const name = /^CREATE VIEW (\w+)/.exec(statement)[1].toLowerCase();
    if (!views.some(view => view.table_name === name)) throw new Error(`Expected legacy projection ${name} is missing.`);
  }
  return false;
}

async function addForeignKeys(tx, statements) {
  const existing = await tx.run(`SELECT con.conname AS name, c.relname AS table_name, con.convalidated AS validated,
    pg_get_constraintdef(con.oid) AS definition FROM pg_constraint con
    JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND con.contype='f'`);
  for (const statement of statements) {
    const [, table, name, expected] = /^ALTER TABLE (\w+)\s+ADD CONSTRAINT (\w+)\s+([\s\S]+)$/.exec(statement);
    const previous = existing.find(row => row.name === name.toLowerCase() && row.table_name === table.toLowerCase());
    if (!previous) await tx.run(statement);
    else if (!previous.validated || normalize(previous.definition) !== normalize(expected)) {
      throw new Error(`Existing constraint differs from the expected definition: ${name}.`);
    }
  }
}

async function seedLocalFixtures(tx) {
  for (const entity of ['Organizations', 'Suppliers']) {
    const file = join(__dirname, '..', 'db', 'data', `enterpriseos-${entity}.csv`);
    const [headers, ...lines] = readFileSync(file, 'utf8').trim().split(/\r?\n/);
    const columns = headers.split(';');
    const values = lines.map(line => line.split(';'));
    await tx.run({
      INSERT: { into: { ref: [`enterpriseos.${entity}`] }, columns, rows: values },
    });
  }
}

async function migratePostgres(db, { fixtures = false } = {}) {
  const plan = migrations.map(readMigration);
  return db.tx(async tx => {
    await tx.run('SET LOCAL search_path TO public');
    await tx.run("SET LOCAL lock_timeout='8s'");
    await tx.run("SET LOCAL statement_timeout='45s'");
    await tx.run('SELECT pg_advisory_xact_lock(7940202418501)');
    await tx.run(historyTableDDL);
    const history = await tx.run(`SELECT version, filename, checksum FROM ${historyTable} ORDER BY version`);
    for (const [index, recorded] of history.entries()) {
      const expected = plan[index];
      if (!expected || recorded.version !== index + 1 || recorded.filename !== expected.file ||
          recorded.checksum !== expected.checksum) throw new Error('Migration history does not match the checked-in plan.');
    }
    const applied = [];
    let fresh = false;
    for (let index = history.length; index < plan.length; index++) {
      const { file, checksum, statements } = plan[index];
      if (index === 0) fresh = await adoptBaseline(tx, statements, baselineShape(statements));
      else if (index === 1) await addForeignKeys(tx, statements);
      else for (const statement of statements) await tx.run(statement);
      await tx.run(`INSERT INTO ${historyTable} (version, filename, checksum) VALUES ($1, $2, $3)`,
        [index + 1, file, checksum]);
      applied.push(file);
    }
    if (fresh && fixtures) await seedLocalFixtures(tx);
    return { version: plan.length, applied, seeded: fresh && fixtures };
  });
}

module.exports = { migratePostgres, readMigration, migrations, historyTableDDL };
