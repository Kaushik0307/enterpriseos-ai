# Deployment and persistence

## PostgreSQL development

This starts only the local project's PostgreSQL service. Use ordinary PowerShell and Docker Desktop. The sample below creates an in-process local password, so if you initialize a persistent development volume, save that value in your approved local secret store for later use. Do not reset a volume just to change its password.

```powershell
$env:ENTERPRISEOS_LOCAL_DB_PASSWORD = [guid]::NewGuid().ToString('N')
docker compose up -d --wait postgres
$env:cds_requires_db_credentials_host = '127.0.0.1'
$env:cds_requires_db_credentials_port = '55432'
$env:cds_requires_db_credentials_user = 'enterpriseos'
$env:cds_requires_db_credentials_database = 'enterpriseos'
$env:cds_requires_db_credentials_password = $env:ENTERPRISEOS_LOCAL_DB_PASSWORD
$env:CDS_ENV = 'postgres'
npm.cmd run db:postgres
npm.cmd run dev
```

Run `docker compose stop postgres` when finished. Use a separate disposable PostgreSQL database for automated testing. After applying the CDS schema there, set `ENTERPRISEOS_TEST_POSTGRES=1` and use `node --test test/procurement.test.cjs` following a build. The tests create transaction records.

Apply migration 005 before setting `ENTERPRISEOS_NOTIFICATION_WORKER=1`. The local configuration, retry behavior and inbox checks are documented in the [approval notification runbook](workflow/NOTIFICATIONS.md).

Use the versioned [database rollout](m5/DATABASE_ROLLOUT.md) for new and legacy deployments. Back up and verify restore before migrating a persistent PostgreSQL environment. The hosted migration command does not seed demo data.

## Hosted configuration

For self-service email registration on Render with Supabase PostgreSQL and Auth, follow the [permanent accounts runbook](PERSISTENT_ACCOUNTS.md).

The repository includes a production-profile container build and an XSUAA roles/attributes descriptor. Hosted deployment requires a bound PostgreSQL instance, an entitled SAP identity arrangement and a trusted same-origin application gateway that forwards the validated user token. Use a dedicated operator for schema changes, runtime access limited to the app database, HTTPS, gateway rate limits and the exact `ENTERPRISEOS_PUBLIC_ORIGIN`. A bearer token must map to one organization and an authorized scope. For approvers, provision the appropriate currency and limit attribute pair.

1. Build the container or CAP deployment package from the approved commit. Keep the runtime independently reproducible.
2. In an approved BTP space, verify entitlement and identity configuration before binding anything. Define the role collections and grant only the role scopes/attributes needed for each named test identity. SAP BTP is currently unavailable.
3. Configure PostgreSQL, migrations, secret bindings and gateway settings in the target environment. Mock sign-in is used by local profiles only.
4. Verify an unauthenticated request fails, test each organization's access with real tokens, and run HTTPS smoke tests for OData, Fiori, the workbench and a restart/persistence check.
5. Publish links and usage instructions only after the approved hosted verification. Keep a recording or static walkthrough as the ₹0 fallback.

Local model reranking is optional. Select an approved Ollama model by setting `ENTERPRISEOS_OLLAMA_MODEL` with Ollama running on loopback. Keep the default deterministic retrieval for low-resource demos. The model has no tools and changes no records.

[Hosted identity integration and verification](m5/IDENTITY_BOUNDARY.md).

## Public portfolio preview

Build with `npm ci && npm run build` and start with `npm run preview:public`. This separate entry point uses a fresh temporary SQLite database, generates synthetic fixtures on every start and creates a fixed CAP Auditor principal for one organization. It rejects HTTP write methods before routing, and its startup config is independent of the production XSUAA entry point. Use `/workbench/config` as a readiness endpoint.

On Render select a Node web service and the Free plan explicitly. Set `ENTERPRISEOS_PUBLIC_PRACTICE=1` to enable isolated, one-hour practice workspaces. The service verifies writes against the configured HTTPS origin, maps each session to its own organization and permits only named business actions. No external database, persistent disk or XSUAA credential is required for practice. Free instances may sleep when idle. The GitHub Pages walkthrough in `portfolio-site/` remains available independently of the app.
