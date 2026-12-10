# Permanent EnterpriseOS AI accounts

EnterpriseOS AI uses SAP CAP, CDS and OData V4 for the procurement workflow. The permanent workspace uses Supabase Auth for sign-in and PostgreSQL for accounts, memberships, sessions and business records. The hosted workspace supports GitHub, Google and email codes. It shows social providers after they are enabled in Supabase and email codes after the operator enables verified delivery in the deployment. The [public practice workspace](https://enterpriseos-ai-preview.onrender.com/workbench/) remains available for trying workflows with sample data.

## How accounts work

1. Select an available sign-in method and complete verification. Your first sign-in creates a private workspace with six procurement roles and workspace ownership. Supabase links GitHub and Google identities with the same verified email, and CAP uses the resulting Supabase user ID to find workspace memberships. [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking)
2. As owner, register a supplier, draft a requisition and submit it. The CAP service enforces limits, transaction state and separation of duties.
3. In **Workspaces**, enter your colleague’s verified sign-in email and create an approver invitation. Share the one-time code privately. The recipient opens **Join with an invitation**, enters the code and signs in with that email. The code expires after 24 hours. The new member receives the Approver role with an INR 250,000 approval limit. The requester cannot approve their own requisition.
4. Sign out and sign in again to see the same workspace and records. During a session, **Workspaces** lists the workspaces your account can access.

The browser receives a one-hour HTTPS-only session cookie. PostgreSQL stores a hash of the cookie token. CAP derives the organization and role claims from the database on each request. Business actions and account changes require the configured browser origin. The provider's tokens stay on the server. Procurement records are scoped by CAP and direct Supabase Data API privileges are revoked. The restricted database runtime role must be treated as trusted application infrastructure because it handles records across workspaces.

## Hosted rollout

The dedicated Supabase Free project is active in Mumbai and the schema is installed without fixtures. The Render Free workspace in Singapore is deployed at `https://enterpriseos-ai-workspace.onrender.com` and connected to PostgreSQL as the restricted runtime role. GitHub is enabled, and a real GitHub sign-in has provisioned a workspace. [Supabase project](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj) · [Render service](https://dashboard.render.com/web/srv-dcd44q0u01pc738b7sug)

1. The **EnterpriseOS AI** GitHub OAuth App is registered with the Render homepage and authorization callback `https://mtlqzsmuygxqltfxigzj.supabase.co/auth/v1/callback`. Generate a client secret and enter the client ID and secret in **Supabase → Authentication → Sign In / Providers → GitHub**. Enable the provider and keep the secret in Supabase. [GitHub OAuth app settings](https://github.com/settings/applications/4100660) · [Supabase provider guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-github)
2. In Supabase **Authentication → URL Configuration**, set the Site URL to `https://enterpriseos-ai-workspace.onrender.com`. Add `https://enterpriseos-ai-workspace.onrender.com/workbench/auth/github/callback` as an exact allowed redirect. Enable new-user signup and keep a verified email required by GitHub. [URL configuration](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/url-configuration)
3. In **Integrations → Data API**, turn off **Enable Data API**. CAP serves all browser database requests. The schema bootstrap already revoked direct access from Data API roles and enabled row-level security. [Securing the Data API](https://supabase.com/docs/guides/api/securing-your-api)
4. When setting up a replacement runtime or rotating its secret, use the Supabase **Session pooler** parameters and download the PostgreSQL root certificate from **Database Settings**. Connect as the project database administrator with `psql` and `sslmode=verify-full`. Run `\password enterpriseos_runtime` to enter a newly generated runtime-only password. Store the password in Render’s service environment. [Verified TLS and the session pooler](https://supabase.com/docs/guides/database/psql)
5. The current Render build command is `npm ci --include=dev && npm run build`, and the start command is `node scripts/serve-persistent.cjs`. The setup uses the values below. `/workbench/config` can be used for an HTTP smoke check.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24.23.0` |
| `ENTERPRISEOS_PUBLIC_ORIGIN` | Exact Render HTTPS origin, without a trailing slash |
| `ENTERPRISEOS_AUTH_METHODS` | `github,google`. Add `email` once SMTP delivery passes the release check below. |
| `ENTERPRISEOS_AUTH_URL` | `https://mtlqzsmuygxqltfxigzj.supabase.co` |
| `ENTERPRISEOS_AUTH_PUBLISHABLE_KEY` | The dedicated project’s `sb_publishable_…` key |
| `cds_requires_db_credentials_host` | `aws-1-ap-south-1.pooler.supabase.com`, the verified Session pooler for the dedicated project |
| `cds_requires_db_credentials_port` | `5432` |
| `cds_requires_db_credentials_database` | `postgres` |
| `cds_requires_db_credentials_user` | `enterpriseos_runtime.mtlqzsmuygxqltfxigzj` for the Supabase session pooler |
| `cds_requires_db_credentials_password` | Dedicated runtime password created in step 4 |
| `ENTERPRISEOS_DB_CA_PEM` | Supabase PostgreSQL root certificate PEM from Database Settings |

## Enable Google sign-in

1. In Google Auth Platform, configure **External** as the audience. Use the basic `openid`, `email` and `profile` scopes. [Google Auth Platform](https://console.cloud.google.com/auth/overview) · [Basic identity scopes](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
2. Create a **Web application** OAuth client. Set the authorized JavaScript origin to `https://enterpriseos-ai-workspace.onrender.com` and the authorized redirect URI to `https://mtlqzsmuygxqltfxigzj.supabase.co/auth/v1/callback`. [Create client](https://console.cloud.google.com/auth/clients/create)
3. Paste the client ID and secret into the Google provider fields in Supabase. Leave **Skip nonce checks** and **Allow users without an email** off. Add `https://enterpriseos-ai-workspace.onrender.com/workbench/auth/google/callback` as an exact Supabase redirect URL. [Supabase Google provider](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/providers?provider=Google) · [Redirect settings](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/url-configuration)
4. Verify the live sign-in flow with a Google account before sharing it. To test account linking, use the same verified primary email on GitHub and Google, then confirm both methods open the same workspace. Complete Google's applicable publication and branding steps for public use. [Google OAuth publication states](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)

## Enable email codes

1. Configure a verified transactional sender under Supabase **SMTP Settings**. The built-in sender only delivers to project team addresses. Store the sender’s SMTP credential in Supabase. [SMTP settings](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/smtp) · [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp)
2. Keep email confirmation enabled. Update **Confirm signup** and **Magic Link** to show `{{ .Token }}` so both first-time and returning users get a code. [Email templates](https://supabase.com/dashboard/project/mtlqzsmuygxqltfxigzj/auth/templates) · [Email codes](https://supabase.com/docs/guides/auth/auth-email-passwordless)
3. Set `ENTERPRISEOS_AUTH_METHODS=github,google,email` and deploy. Verify code delivery and sign-in with a mailbox outside the Supabase project team. [Render service](https://dashboard.render.com/web/srv-dcd44q0u01pc738b7sug)

For a fresh replacement database, `node scripts/bootstrap-supabase.cjs` emits a single SQL transaction based on the versioned CAP migrations, the checksummed migration ledger and runtime permissions. For an existing database, use the normal versioned migrations with an operator connection and apply `db/hosted/supabase-access.sql` to any new relations before serving traffic. Back up an existing database before migrating.

## Verification

Run `npm.cmd test` and `pwsh -NoProfile -File scripts/qa-postgres.ps1 -VerifyMigrations` from the repository root with Node 24 and Docker available. The PostgreSQL account test exercises anonymous denial, wrong codes, same-origin requirements, repeat sign-in, record isolation, invitation redemption and reuse, role restrictions and independent approval. It simulates the email provider. The Supabase schema audit confirmed all six migrations, 20 RLS-enabled tables, and zero relations accessible to the Data API roles. Its sole security advisor finding was informational for the migration history table, which deliberately has no user policy. [PostgreSQL test results](qa/evidence/postgres-accounts-results.txt) · [Migration history policy advisory](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)

Before publication, use two real GitHub accounts. Verify first registration, returning sign-in, records after a Render restart, cross-workspace denial, and independent approval with an invitation. Verify CAP rejects anonymous reads and the Supabase Data API cannot read the application tables. Local GitHub tests simulated the identity provider exchange and verified S256 PKCE, rejection of a callback from another browser, replay rejection, and repeat sign-in on PostgreSQL. [GitHub sign-in test results](qa/evidence/postgres-github-results.txt)
