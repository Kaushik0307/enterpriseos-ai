# EnterpriseOS AI

Enterprise procurement workbench for requisitions, purchase orders, goods receipts, and invoice reconciliation. SAP CAP serves the CDS model and OData V4 endpoints. The browser workbench supports the operational workflow and a separate SAP Fiori elements report uses the same read model.

[Try the hosted CAP application](https://enterpriseos-ai-preview.onrender.com/workbench/) · [Demo data and expected results](docs/DEMO_TEST_SCENARIOS.md) · [Business and interview brief](docs/PORTFOLIO_BRIEF.md) · [Full project guide](docs/PROJECT_GUIDE.md)

Reviewers can inspect the shared example records or choose **Start testing** to run the real workflow in a separate practice workspace. Run the local app to use named accounts and retain your practice transactions across restarts.

## Named-account workspace

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run workspace:local
```

Open [the signed-in workbench](http://127.0.0.1:4192/workbench/) and sign in using the generated local access file at `.local-auth/demo-access.tsv`. New local workspaces contain Indian sample data. The database and account config stay under `.local-auth/`.

[Sample data workbook](output/fixtures/EnterpriseOS_AI_Sample_Data.xlsx) · [User and test guide](output/pdf/EnterpriseOS_AI_User_and_Test_Guide.pdf) · [System design and security](output/pdf/EnterpriseOS_AI_System_Design_and_Security.pdf)

## Run locally

Use Node.js 24.23.0 and npm from a regular PowerShell session.

```powershell
cd C:\Engineering-Portfolio\enterpriseos-ai
fnm use 24.23.0
npm.cmd ci
npm.cmd run dev
```

Open [the procurement workbench](http://127.0.0.1:4004/workbench/). The default in-memory database resets on restart. To keep local records, run `npm.cmd run db:sqlite` to initialize a new file, then `npm.cmd start -- --profile localfile` after building. Run `npm.cmd run demo:seed` from a second terminal if you want a submitted requisition and an invoice exception in the empty demo. If the server uses a different port, set `ENTERPRISEOS_DEMO_ORIGIN` to its loopback URL before seeding. Keep database files out of Git. The [Fiori report](http://127.0.0.1:4004/fiori/) requires access to the SAPUI5 CDN. If the browser prompts for local credentials, use `demo.auditor` and `workbench-demo`.

## Walk through the procurement cycle

1. Open the workspace as **Requester**. Create an INR requisition for Northline Industrial with three units of an item, then submit it.
2. Switch to **Approver** and approve within the demo's INR limit. Switch to **Buyer** and issue an order.
3. Switch to **Receiving**. Record a receipt for two units using a unique supplier reference.
4. Switch to **Accounts payable**. Open the order and register an invoice for all three units. The invoice records an exception because only two units have been received.
5. Back in **Receiving**, post the last unit with a second reference. Switch to **Accounts payable**, open the invoice, review the exception, and reconcile it with a correction note. The invoice becomes **Matched**.
6. Open the **Activity log** to review the evidence. In **Policy assistant**, ask “How is a duplicate invoice reference handled?” to see the cited policy. Switch to the **Harbor requester** to see a separate organization.

The six Aster accounts are fixture identities for loopback use. Harbor has its own synthetic data. The production profile requires an authorized XSUAA binding. This demo keeps procurement and invoice data in the local ledger.

## Tests

```powershell
npm.cmd test
npx.cmd playwright install chromium
npm.cmd run test:browser
```

Use `$env:ENTERPRISEOS_BROWSER_CHANNEL='msedge'` to use installed Edge instead of downloading Playwright Chromium. Set `$env:ENTERPRISEOS_TEST_FIORI='1'` to include the live-CDN Fiori browser scenario. If the managed terminal blocks loopback HTTP, use an approved local execution context. The test server receives its own port and in-memory database.

For PostgreSQL and the hosted release prerequisites, see [Deployment](docs/deployment.md). [Requirements](docs/requirements.md), [architecture](docs/architecture.md) and [progress](docs/status.md) describe current coverage. The CDS-generated [OData metadata](http://127.0.0.1:4004/odata/v4/procurement/$metadata) requires a local demo identity.

[Permanent workspace accounts](docs/PERSISTENT_ACCOUNTS.md) covers email verification, private workspaces, and the remaining hosted release steps. The public link above opens the practice workspace.
