const { DatabaseSync, backup } = require('node:sqlite');
const { closeSync, openSync, readFileSync, realpathSync, rmSync } = require('node:fs');
const { dirname, extname, join, relative, resolve } = require('node:path');

const migrations = join(__dirname, '..', 'db', 'migrations', 'sqlite');
const sqliteVersion = 5;
const additiveTables = new Map([
  ['enterpriseos_CommandReceipts', 3], ['enterpriseos_NotificationJobs', 5], ['enterpriseos_Notifications', 5],
]);
const tableQuery = "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name";

function reserve(file) {
  closeSync(openSync(file, 'wx'));
}

function identifier(value) {
  if (!/^[A-Za-z_]\w*$/.test(value)) throw new Error('Unsupported SQLite schema identifier.');
  return `"${value}"`;
}

function columnsOf(db, database, table) {
  return db.prepare(`PRAGMA ${database}.table_info(${identifier(table)})`).all();
}

function copyRows(db, table) {
  const source = columnsOf(db, 'previous', table);
  const target = columnsOf(db, 'main', table);
  if (JSON.stringify(source) !== JSON.stringify(target)) {
    throw new Error(`Unexpected legacy column structure for ${table}.`);
  }
  const columns = target.map(column => identifier(column.name)).join(', ');
  const name = identifier(table);
  db.exec(`INSERT INTO main.${name} (${columns}) SELECT ${columns} FROM previous.${name}`);
  const duplicateSafe = [`SELECT ${columns} FROM main.${name}`, `SELECT ${columns} FROM previous.${name}`];
  for (const [a, b] of [duplicateSafe, [...duplicateSafe].reverse()]) {
    if (db.prepare(`${a} EXCEPT ${b}`).get()) throw new Error(`Row verification failed for ${table}.`);
  }
  return db.prepare(`SELECT count(*) AS count FROM main.${name}`).get().count;
}

async function migrateSqlite(source, target) {
  const previous = target + '.previous.sqlite';
  reserve(target);
  let complete = false;
  let snapshotReserved = false;
  let snapshotReady = false;
  let db;
  try {
    reserve(previous);
    snapshotReserved = true;
    const sourceDb = new DatabaseSync(source, { readOnly: true });
    try {
      sourceDb.exec('PRAGMA busy_timeout = 5000');
      await backup(sourceDb, previous);
      snapshotReady = true;
    } finally {
      sourceDb.close();
    }
    db = new DatabaseSync(target);
    db.exec('PRAGMA foreign_keys = ON');
    db.prepare('ATTACH DATABASE ? AS previous').run(previous);
    db.exec('BEGIN');
    db.exec(readFileSync(join(migrations, '004-baseline.sql'), 'utf8'));
    db.exec(readFileSync(join(migrations, '005-notification-queue.sql'), 'utf8'));
    const sourceVersion = db.prepare('PRAGMA previous.user_version').get().user_version;
    if (sourceVersion > sqliteVersion) throw new Error('The source database uses a newer schema version.');
    const sourceTables = new Set(db.prepare(tableQuery.replace('sqlite_schema', 'previous.sqlite_schema')).all().map(row => row.name));
    const targetTables = db.prepare(tableQuery).all().map(row => row.name);
    if ([...sourceTables].some(table => !targetTables.includes(table) && !/^cds_model$/i.test(table))) {
      throw new Error('The source contains a table outside the known migration baseline.');
    }
    const counts = {};
    for (const table of targetTables) {
      if (!sourceTables.has(table)) {
        if (sourceVersion < additiveTables.get(table)) continue;
        throw new Error(`The source database is missing ${table}.`);
      }
      counts[table] = copyRows(db, table);
    }
    const violations = db.prepare('PRAGMA foreign_key_check').all();
    if (violations.length) throw new Error(`The copy contains ${violations.length} foreign-key violations.`);
    db.exec(`PRAGMA user_version = ${sqliteVersion}; COMMIT`);
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('SQLite integrity check failed.');
    complete = true;
    return { version: sqliteVersion, previous, target, counts };
  } finally {
    db?.close();
    if (!complete) rmSync(target, { force: true });
    if (snapshotReserved && !snapshotReady) rmSync(previous, { force: true });
  }
}

function workspaceFile(input, mustExist) {
  const project = realpathSync(join(__dirname, '..'));
  const absolute = resolve(input);
  const actual = mustExist ? realpathSync(absolute) : join(realpathSync(dirname(absolute)), relative(dirname(absolute), absolute));
  const local = relative(project, actual);
  if (!local || local === '..' || local.startsWith('..\\') || local.startsWith('../') || resolve(project, local) !== actual ||
      extname(actual).toLowerCase() !== '.sqlite') throw new Error('Use .sqlite files within the EnterpriseOS AI project.');
  return actual;
}

if (require.main === module) {
  (async () => {
    if (process.argv.length !== 4) throw new Error('Usage: npm run db:sqlite:copy -- SOURCE.sqlite TARGET.sqlite');
    const result = await migrateSqlite(workspaceFile(process.argv[2], true), workspaceFile(process.argv[3], false));
    console.log(JSON.stringify(result, null, 2));
  })().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrateSqlite };
