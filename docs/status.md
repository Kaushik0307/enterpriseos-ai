# EnterpriseOS AI status

8 December 2026 | Local release milestone M0–M4 | Provider spend ₹0

The [acceptance review](qa/ACCEPTANCE_TEST_REPORT.md) passed the local M0–M4 gate. It separately assessed [release readiness](qa/RELEASE_READINESS.md), including blocked public deployment. The original persistent demo was checked read-only. Verified fixes cover workbench account changes, database integrity for new deployments, UUID validation and optional model egress.

## Persistent sample workspace

An owner can load a private sample workspace containing nine requisitions and the related suppliers, orders, receipts, invoices, notifications and audit history. CAP creates the dataset in a single PostgreSQL transaction. Tests confirmed that concurrent loads create one sample workspace, another account cannot read its records, and the original workspace retains its own data. The suite passed 32 standard tests, 22 PostgreSQL tests and one targeted Edge test for the signed-in workspace menu. [Sample walkthrough](DEMO_TEST_SCENARIOS.md#sample-data-in-a-persistent-account) · [PostgreSQL evidence](qa/evidence/postgres-sample-results.txt)

## Permanent accounts · 9 December 2026

The live database confirmed the first GitHub sign-in and workspace registration. Build `e966873` runs on Render with the sign-in chooser for GitHub, Google and email codes. Live checks confirmed GitHub sign-in initiation and denial of anonymous procurement reads. The standard suite passed 32 tests, PostgreSQL passed 22, and two targeted Edge scenarios passed. The new provider tests simulated Google and email and verified linked access to the same workspace. The exact Google callback is saved in Supabase. Google requires an enabled OAuth client, and email codes require a verified sender. [Provider configuration](PERSISTENT_ACCOUNTS.md) · [PostgreSQL results](qa/evidence/postgres-social-results.txt)

On 10 December, GitHub sign-in was added through Supabase Auth with S256 PKCE. The standard suite passed 31 tests and the PostgreSQL suite passed 21, including wrong-browser and replay rejection for GitHub callbacks. The account provider was simulated locally. Build `8f2e9c8` is live on Render Free with a TLS-verified restricted PostgreSQL connection. Hosted checks returned `200` for configuration and `401` for anonymous requisitions. Sign-in initiation returned `201` with a Secure, HttpOnly PKCE cookie. The GitHub OAuth app is registered. Enabling it in Supabase and completing a real sign-in remain release gates. [Hosted setup](PERSISTENT_ACCOUNTS.md) · [Test results](qa/evidence/postgres-github-results.txt)

The durable workspace supports email-code registration, private PostgreSQL records, organization membership, approval invitations and CAP roles. Verification passed 30 standard tests, 19 PostgreSQL tests and five targeted Edge tests including the new registration and invitation UI. The account tests simulated email delivery. The dedicated Supabase Free database in Mumbai has schema version 6, zero seeded organizations, and no direct access to CAP tables or views from the three Data API roles. All 20 application tables have row-level security enabled. Public email delivery and the Render runtime connection are pending. The public practice workspace remains available. [Configuration and release checks](PERSISTENT_ACCOUNTS.md) · [PostgreSQL evidence](qa/evidence/postgres-accounts-results.txt)

## Advanced release on the development branch

The reviewer release seeds seven additional verified workflows through CAP business actions. The signed-in local workspace keeps its records in an ignored SQLite file across restarts. The hosted practice mode copies the sample dataset into a separate, time-limited organization for each browser session. See the [test scenarios and expected results](DEMO_TEST_SCENARIOS.md).

The [public app](https://enterpriseos-ai-preview.onrender.com/workbench/) runs the CAP backend on Render Free. The hosted regression exercised records, roles, notices, duplicate handling, receipt and invoice reconciliation, audit, policy citations and two-session isolation. Edge verified draft creation and role switching at the public URL. The [source repository](https://github.com/Kaushik0307/enterpriseos-ai) and [portfolio site](https://kaushik0307.github.io/enterpriseos-ai/) are public. Named local accounts stay outside Git and the hosted service. [Hosted test results](release-hosted-practice-results.txt)

The named-account workspace at [port 4192](http://127.0.0.1:4192/workbench/) adds local password sign-in and sign-out, seven synthetic Indian users, a dashboard table and separate object pages for requisitions, orders, suppliers, receipts and invoices. The object pages expose child line attributes and related records. Buyer can create suppliers, and CAP limits the audit log to Buyer and Auditor. The [sample workbook](../output/fixtures/EnterpriseOS_AI_Sample_Data.xlsx), [user and test guide](../output/pdf/EnterpriseOS_AI_User_and_Test_Guide.pdf) and [system design guide](../output/pdf/EnterpriseOS_AI_System_Design_and_Security.pdf) accompany this release.

Verification passed 27 Node/SQLite tests, 18 PostgreSQL integration tests and 12 Edge scenarios, including the Fiori report, the named workspace and the read-only portfolio preview. The optional legacy-demo check was excluded from the final run. A PostgreSQL backup was restored into a separate database and retained its invoice and notification totals. [Node results](release-node-object-results.txt) · [PostgreSQL results](release-postgres-object-results.txt) · [Edge results](release-edge-object-results.txt)

The portfolio release opens on a purchasing overview with live approval, order, receipt and exception queues. Each queue opens a filtered record view. The role chooser explains the responsibilities of each account. A separate [local portfolio preview](http://127.0.0.1:4191/workbench/) uses real CAP reads with synthetic fixtures and a fixed Auditor identity. The preview rejects write requests. The temporary SQLite database survives a connection restart and is recreated when the preview restarts. The [portfolio brief](PORTFOLIO_BRIEF.md) describes business uses and includes resume wording.

The source is on [GitHub](https://github.com/Kaushik0307/enterpriseos-ai). The previous preview release passed 25 Node, 17 PostgreSQL and 11 Edge tests, plus a separate production-mode preview browser smoke test. [Release Node evidence](release-node-results.txt) · [PostgreSQL evidence](release-postgres-results.txt) · [Edge evidence](release-edge-results.txt).

The [versioned database rollout](m5/DATABASE_ROLLOUT.md) adds legacy migration, protected SQLite copies, an authenticated action idempotency ledger, database indexes, backup/restore checks and bounded connection pooling. The procurement workflow now supports draft revisions, resubmission, multiple invoices, allocation against received and ordered quantities, and buyer closure after all lines match. The workbench uses server-side pagination, search, status and supplier filters, and sorting.

The production profile now fails closed without XSUAA and a configured HTTPS origin. [Hosted verification requirements](m5/IDENTITY_BOUNDARY.md) remain separate from the local development flow.

The first [M6 analytics slice](m6/ANALYTICS.md) adds a role-gated dashboard, date and supplier filters, currency-separated commitments, monthly trends, drill-down and CSV export from persisted transactions.

The [approval notification center](workflow/NOTIFICATIONS.md) delivers decisions through the database outbox and scopes access to the requester's organization and account. The workbench uses serif headings, sans-serif controls, monospaced amounts and a continuous summary strip. The [current advanced demo](http://127.0.0.1:4179/workbench/) runs on a migrated SQLite copy containing `INV-DEMO-01`. The original demo remains available on port 4177.

Anime.js 4.5.0 is served from the locked local dependency. Motion respects the browser's reduced-motion preference. Advanced table filters appear when expanded, and the primary search stays visible. The current advanced regression passed 24 Node/SQLite, 17 PostgreSQL and 10 Edge tests. The PostgreSQL queue retained its state after restart and backup restore. The [project guide](PROJECT_GUIDE.md) gives a role-by-role demo and test commands.

| Milestone | Result |
| --- | --- |
| M0 — Managed environment | fnm selected Node 24.23.0/npm 11.21.3 in the approved managed shell. npm connectivity, Docker Linux engine/Compose, Docker image pull/run and GitHub terminal identity `Kaushik0307` were verified. Default sandbox DNS, Docker and loopback restrictions require the approved execution path. |
| M1 — Product and architecture | Defined the synthetic procure-to-pay workflow, roles, scope boundaries and target deployment. See [requirements](requirements.md) and [architecture](architecture.md). |
| M2 — Genuine CAP foundation | New local Git repo with CAP 10.2.2, CDS models, TypeScript, OData V4, schema deployment scripts, SAPUI5 Fiori List Report and Object Page. |
| M3 — Authenticating and authorizing | Loopback demo roles for two organizations, authorization at service and record boundaries, separation of duties, currency-specific approval limit, cross-origin write protection, policy rate limit, and XSUAA configuration for future hosted verification. |
| M4 — Procurement flow | Workbench and API run draft → submit → approval → order → receipt → exception → reconciliation, with transactional audit and outbox records. Optional local model ranking is guarded and deterministic policy retrieval works without a model. |

## Observed verification

- SQLite and local model-adapter tests passed (8). The tests exercised metadata, role and organization boundaries, stale and concurrent actions, invoice reconciliation, reference deduplication and grounded policy retrieval. They included a mocked model response for ID allowlisting and fallback.
- Edge browser tests passed (3). They covered the complete workbench flow, mobile keyboard behavior, and the authenticated SAPUI5 Fiori List Report and Object Page.
- PostgreSQL 17 schema deployment and all seven procurement integration tests passed against a disposable Docker database. A matched invoice was still present when a new CAP server connected to that database. The adapter emitted an upstream pg deprecation warning during deployment. The local application container build and Linux health smoke passed.
- A clean npm install and npm audit passed with zero reported vulnerabilities after removing unused CAP Dev Kit dependencies that bundled flagged versions of tar and ws. Build and migration use the SAP CAP SDK.
- The [local workbench on port 4177](http://127.0.0.1:4177/workbench/) was launched using file-backed SQLite. Edge verified the real seeded invoice exception `INV-DEMO-01` in this instance.

## Pending for hosted and advanced milestones

SAP BTP trial is temporarily unavailable. S/4 sandbox access, real XSUAA token mapping, externally deployed services and hosted CI remain unverified. A live Ollama model was not run. RAG, OCR, private document storage, configurable and multi-level approvals, SLA processing and optional external notification channels remain open. Procurement quantities are whole units.
