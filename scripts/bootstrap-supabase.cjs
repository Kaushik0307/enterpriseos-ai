const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { historyTableDDL, migrations, readMigration } = require('./migrate-postgres.cjs');

// Generate the one-time SQL for a fresh dedicated database. Run in a single transaction.
const plan = migrations.map(readMigration);
const statements = plan.flatMap(({ file, checksum, statements }, index) => [
  ...statements,
  `INSERT INTO public.enterpriseos_schema_history (version, filename, checksum) VALUES (${index + 1}, '${file}', '${checksum}')`,
]);
const access = readFileSync(join(__dirname, '../db/hosted/supabase-access.sql'), 'utf8').trim();
process.stdout.write(['BEGIN;', 'SET LOCAL search_path TO public;', 'SELECT pg_advisory_xact_lock(7940202418501);',
  historyTableDDL + ';', ...statements.map(statement => statement + ';'), access, 'COMMIT;'].join('\n\n') + '\n');
