# M5 database rollout

## PostgreSQL

The migration plan in `db/migrations/postgres` is immutable after application. The runner uses a transaction and a database advisory lock, and stores the version, filename and SHA-256 for each applied script. An empty database receives the baseline. A populated unversioned database must match the known table shape, keys and projection names before adoption. The runner validates existing foreign-key definitions and adds missing constraints. It does not drop business tables or replace fixture rows.

| Version | Change |
| --- | --- |
| 001 | Original CAP tables and projections |
| 002 | Fifteen validated foreign keys |
| 003 | Transactional command receipts, and organization plus date or order indexes |
| 004 | Multiple invoices per order, with an indexed allocation lookup. Invoice reference uniqueness by organization and supplier remains in place. |

Use `npm run db:postgres` only in local development. It seeds synthetic fixtures into an empty database. Use `npm run db:postgres:migrate` for a non-fixture environment with TLS and least-privilege credentials supplied by the environment or platform. Configure a migration role with DDL grants and a separate application role with only required read/write grants. The local PostgreSQL profile uses a bounded pool of eight connections with a five-second acquisition timeout.

Before migrating a persistent PostgreSQL environment, take a logical backup, verify restoration into a different database, and record the target database identity. Quiesce writers for production rollout. After migration, verify the migration history, counts, financial totals and representative transactions before releasing traffic. An unsuccessful migration rolls back its DDL and history. Reverting the application alone is insufficient once version 004 accepts multiple invoices for an order. Use a separately tested backup restore for that case, and account for writes after the backup point before switching traffic.

The local PostgreSQL evidence covers greenfield deployment, a recognized legacy schema, refusal of an orphan foreign key, transaction rollback, migration replay, source database restart, and restore into a separate database. Use the following from a Node 24 PowerShell session while Docker Desktop is running.

```powershell
npm.cmd run build
& .\scripts\qa-postgres.ps1 -Evidence docs/m5/postgres-results.txt -VerifyMigrations
```

## Persistent SQLite demonstration

The original database and port 4177 are the accepted reference demo. SQLite's constraint rollout builds a new candidate from a read-only, consistent SQLite backup. The script refuses to overwrite either output file, checks known table shapes and verifies copied values in both directions. It runs foreign-key and integrity checks before publishing the candidate. The validated candidate retained the original requisitions, audit events, receipt lines and invoice exception `INV-DEMO-01`. Its independent backup is retained beside the candidate with the suffix `.previous.sqlite`.

```powershell
npm.cmd run db:sqlite:copy -- enterpriseos.sqlite enterpriseos-new.sqlite
$env:PORT = '4178'
$env:cds_requires_db_credentials_url = 'enterpriseos-new.sqlite'
npm.cmd start -- --profile localfile
```

Keep the previous database and suppress writes on the old URL before switching an active demo with live users. For this development run, both databases are separate, and the new view is a point-in-time copy. Rollback for this local release means returning to the original URL/database. Do not silently discard writes made on the new copy.

## Business invariants

- Procurement writes retain version compare-and-set semantics and transaction-bound audit/outbox events. An optional `Idempotency-Key` is scoped to organization, authenticated actor and CAP action. Replays return the previous result. A changed payload is rejected, and an in-flight duplicate can receive a retryable 409. Failed validation rolls the command receipt back with the transaction. Receipt pruning must be a deliberate retention decision.
- Matched invoice lines allocate ordered and received quantities. Partial invoices can match with fewer lines or units. A mismatch remains an exception and consumes no matched allocation. Reconciliation reevaluates the same deterministic rules against allocations already committed. An order can close only after receipt and matched allocation of all ordered units, with no unresolved invoice exception.
- A requester can revise a draft or rejected requisition, replace its items, and resubmit. Rejection and revision remain in the audit record. Rejection notes and state are preserved as events, while the editable header begins a new draft cycle.
- Local CAP development continues to support SQLite. Production startup requires CAP XSUAA, a service binding, and an exact HTTPS workbench origin. The production guard and the application authorization rules have local tests. Live hosted login, token lifecycle and role mapping require an entitled identity provider.

[PostgreSQL evidence](postgres-results.txt) · [CAP schema evolution](https://cap.cloud.sap/docs/guides/databases/schema-evolution) · [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html)
