# Permanent EnterpriseOS AI accounts

EnterpriseOS AI uses SAP CAP, CDS and OData V4 for the procurement workflow. The permanent-workspace mode uses Supabase Auth for email verification and PostgreSQL for accounts, memberships, sessions and business records. The [public practice workspace](https://enterpriseos-ai-preview.onrender.com/workbench/) remains available for trying workflows with sample data.

## How accounts work

1. Select **Send sign-in code** and verify the code sent to your address. Your first verified sign-in creates a private workspace with the owner role and six procurement roles. Reuse the same address on subsequent visits.
2. As owner, register a supplier, draft a requisition and submit it. The CAP service enforces limits, transaction state and separation of duties.
3. In **Workspaces**, enter a colleague’s email and create an approver invitation. Share the one-time code privately. The recipient verifies that email and enters the invitation in **Join with an invitation**. The code expires after 24 hours. The new member receives the Approver role with an INR 250,000 approval limit. The requester cannot approve their own requisition.
4. Sign out and sign in again to see the same workspace and records. During a session, **Workspaces** lists the workspaces your account can access.

The browser receives a one-hour HTTPS-only session cookie. PostgreSQL stores a hash of the cookie token. CAP derives the organization and role claims from the database on each request. Business actions and account changes require the configured browser origin. The provider's tokens stay on the server. Procurement records are scoped by CAP and direct Supabase Data API privileges are revoked. The restricted database runtime role must be treated as trusted application infrastructure because it handles records across workspaces.

## Hosted rollout

The dedicated Supabase Free project is active in Mumbai and the schema is installed without fixtures. Public account access becomes available after configuring verified outbound email and binding the Render runtime to the restricted database role. [EnterpriseOS AI Supabase project](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj)

1. In Supabase **Authentication → SMTP Settings**, add the host, port, username, password and verified From address for your outbound sender. Store the SMTP credentials in the dashboard. Supabase’s default sender is restricted to project team addresses. [SMTP settings](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/smtp) · [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp)
2. In **Authentication → Email Templates**, add `{{ .Token }}` to **Confirm signup** and **Magic Link** so both first-time and returning users receive a code they can enter. Set the Auth site URL to the intended HTTPS deployment and enable email sign-in and registration. [Email templates](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/templates) · [Email code guide](https://supabase.com/docs/guides/auth/auth-email-passwordless)
3. In **Integrations → Data API**, turn off **Enable Data API**. CAP serves all browser database requests. The schema bootstrap already revoked direct access from Data API roles and enabled row-level security. [Securing the Data API](https://supabase.com/docs/guides/api/securing-your-api)
4. In the Supabase **Connect** dialog, copy the **Session pooler** parameters. Download the PostgreSQL root certificate from **Database Settings**. Connect as the project database administrator with `psql` and `sslmode=verify-full`. Run `\password enterpriseos_runtime` to enter a newly generated runtime-only password, then `ALTER ROLE enterpriseos_runtime LOGIN;`. Store the password in Render’s service environment. [Verified TLS and the session pooler](https://supabase.com/docs/guides/database/psql)
5. Set the Render build command to `npm ci && npm run build`, the start command to `npm run workspace:hosted`, and the health path to `/workbench/config`. Set the variables below in the Render dashboard.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24.23.0` |
| `ENTERPRISEOS_PUBLIC_ORIGIN` | Exact Render HTTPS origin, without a trailing slash |
| `ENTERPRISEOS_AUTH_URL` | `https://mtlqzsmuygxqltfxigzj.supabase.co` |
| `ENTERPRISEOS_AUTH_PUBLISHABLE_KEY` | The dedicated project’s `sb_publishable_…` key |
| `cds_requires_db_credentials_host` | Host from the Supabase **Session pooler** parameters |
| `cds_requires_db_credentials_port` | `5432` |
| `cds_requires_db_credentials_database` | `postgres` |
| `cds_requires_db_credentials_user` | `enterpriseos_runtime.mtlqzsmuygxqltfxigzj` for the Supabase session pooler |
| `cds_requires_db_credentials_password` | Dedicated runtime password created in step 4 |
| `ENTERPRISEOS_DB_CA_PEM` | Root certificate PEM for the selected PostgreSQL endpoint when its CA is outside the Node trust store |

For a fresh replacement database, `node scripts/bootstrap-supabase.cjs` emits a single SQL transaction based on the versioned CAP migrations, the checksummed migration ledger and runtime permissions. For an existing database, use the normal versioned migrations with an operator connection and apply `db/hosted/supabase-access.sql` to any new relations before serving traffic. Back up an existing database before migrating.

## Verification

Run `npm.cmd test` and `pwsh -NoProfile -File scripts/qa-postgres.ps1 -VerifyMigrations` from the repository root with Node 24 and Docker available. The PostgreSQL account test exercises anonymous denial, wrong codes, same-origin requirements, repeat sign-in, record isolation, invitation redemption and reuse, role restrictions and independent approval. It simulates the email provider. The Supabase schema audit confirmed all six migrations, 20 RLS-enabled tables, and zero relations accessible to the Data API roles. Its sole security advisor finding was informational for the migration history table, which deliberately has no user policy. [PostgreSQL test results](qa/evidence/postgres-accounts-results.txt) · [Migration history policy advisory](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)

Before publication, use two real mailboxes outside the Supabase project team. Verify first registration, returning sign-in, records after a Render restart, cross-workspace denial, and independent approval with an invite. Verify CAP rejects anonymous reads and the Supabase Data API cannot read the application tables. Successful local tests and the protected cloud schema establish different parts of the release. This flow still needs live email delivery and the Render database connection verified end to end.
