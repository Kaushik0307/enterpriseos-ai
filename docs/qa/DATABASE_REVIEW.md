# Database review

**CONDITIONAL PASS** for the local PostgreSQL workload. The disposable PostgreSQL 17.12 database was built from the QA CDS schema. Baseline compilation had zero foreign keys. The QA schema contains 13 primary keys, nine business unique constraints and 15 foreign keys. An actual catalog query established the counts. A join of invoice lines to their parents found zero orphan lines in the fixture.

CAP applies fixed precision for prices and totals and uses integer minor units for comparisons. Required fields and uniqueness are present for the relevant business documents. The procurement handlers combine organization-scoped reads, conditional version/state updates, document changes, audit events and an outbox row inside one CAP transaction. The test suite sent two overlapping requests per decision, PO issuance, receipt, registration and reconciliation case. Each pair produced one commit and one stale/conflict response, with the expected rows. A rejected excess receipt restored the original version and left no receipt.

PostgreSQL restart retained two invoices and two matches in the measured fixture. The application process then reconnected and served authorized reads. This was an isolated restart of a QA-specific container and volume. The original SQLite file and its running seeded example were excluded from writes and destructive checks.

| Remaining production concern | Assessment |
| --- | --- |
| Schema rollout | Fresh schema deployment was verified, but an in-place legacy database upgrade and a real backup/restore drill were not assessed. Add a versioned and reversible rollout before promoting the constraints. |
| Tenant defense in depth | Application scope filters were exercised. The generated foreign keys bind parent IDs and do not represent composite organization/parent enforcement or PostgreSQL RLS. |
| Audit | Organization-scoped records, correct actors and required transition events were checked. Application endpoints deny updates/deletes. Database operators still have administrative authority, and the outbox has no dispatcher. |
| Indexing | A small-fixture query plan is in the evidence. Reassess composite indexes for organization plus order ID on receipt lines and organization plus status/date on dashboard lists when a representative dataset is available. |

[PostgreSQL execution transcript](evidence/postgres-results.txt) · [CAP foreign-key guidance](https://cap.cloud.sap/docs/guides/databases/cdl-to-ddl).
