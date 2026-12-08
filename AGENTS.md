# EnterpriseOS AI development

Use Node 24.23.0 and the committed npm lockfile. Build and test with `npm test`; use `npm run test:browser` for the workbench. PostgreSQL tests require a disposable database. See `docs/deployment.md` for connection details.

Keep CAP/CDS and OData as the business API. Scope all reads, lookups, mutations and policy sources to the authenticated organization. Validate business transitions and preserve compare-and-set versions and transactional audit evidence. Keep demo identities on the local profile and all example data synthetic.

Update `docs/status.md` with completed work, unverified boundaries and observed test results. Keep hosted SAP, S/4 integrations and provider/model claims tied to observed evidence.
