# EnterpriseOS AI project guide

[Local read-only CAP preview](http://127.0.0.1:4191/workbench/) · [Open the local workbench](http://127.0.0.1:4179/workbench/) · [Project brief](PORTFOLIO_BRIEF.md) · [Publication status](status.md)

## Signed-in workspace and Indian sample data

Use `npm.cmd run build` followed by `npm.cmd run workspace:local`, then open [the named workspace](http://127.0.0.1:4192/workbench/). On first start, the command creates `.local-auth/demo-access.tsv` with the generated passwords. The workbook lists account names and roles. The workspace retains records across restarts. See the [demo scenario catalog](DEMO_TEST_SCENARIOS.md) for the initial records and expected results. PostgreSQL mode is documented in [deployment](deployment.md).

Use [the sample workbook](../output/fixtures/EnterpriseOS_AI_Sample_Data.xlsx) for a complete manual walkthrough. The [user and test PDF](../output/pdf/EnterpriseOS_AI_User_and_Test_Guide.pdf) explains where each role enters the data. The [system design PDF](../output/pdf/EnterpriseOS_AI_System_Design_and_Security.pdf) covers entities, API boundaries, sessions and hosting.

```powershell
$env:ENTERPRISEOS_BROWSER_CHANNEL = 'msedge'
$env:ENTERPRISEOS_WORKSPACE_URL = 'http://127.0.0.1:4192/workbench/'
$env:ENTERPRISEOS_REQUESTER_PASSWORD = (
  Import-Csv -Delimiter "`t" .local-auth/demo-access.tsv | Where-Object username -eq 'ananya.rao'
).password
npx.cmd playwright test test/browser/object-pages.spec.cjs
Remove-Item Env:ENTERPRISEOS_REQUESTER_PASSWORD
```

EnterpriseOS AI is a SAP CAP procure-to-pay application. Requisitions become orders after approval, receivers record goods against those orders, and Accounts payable checks invoice quantities and prices against the orders and receipts. The system records changes in the audit trail. Select a role to open the purchasing overview. Use its queues to reach filtered records or open Requisitions to start a hands-on transaction in the local app.

## Start from the repository

From Windows PowerShell, run the following with Node.js 24.23.0 selected by fnm. The default database is in memory and resets each time the application starts.

```powershell
Set-Location C:\Engineering-Portfolio\enterpriseos-ai
fnm use 24.23.0
npm.cmd ci
$env:ENTERPRISEOS_NOTIFICATION_WORKER = '1'
npm.cmd run dev
```

Open [the new local instance on port 4004](http://127.0.0.1:4004/workbench/). The already running advanced demo uses port 4179 and a migrated SQLite copy of the original data. [The original accepted demo](http://127.0.0.1:4177/workbench/) still contains `INV-DEMO-01`. Use a fresh local instance for transactions you want to discard. To keep data between restarts, follow the [SQLite migration and launch steps](workflow/NOTIFICATIONS.md#local-run). Use the [deployment runbook](deployment.md) for PostgreSQL and production configuration.

## Verify in the browser

| Step | Demo account | Action and expected result |
| --- | --- | --- |
| 1 | Requester | Open **Requisitions** and create an INR draft for Northline Industrial. Add three units at ₹25.00 each and submit. Expect **Submitted**, total ₹75.00. |
| 2 | Approver | Open the draft by title and approve. Expect **Approved**. For the revision scenario, reject a different draft with a reason. Switch to Requester, revise the rejected request and submit it again. |
| 3 | Requester | Open **Notifications** and refresh if the worker is still polling. Open the approval, verify it links to the correct requisition, then mark it as read. |
| 4 | Buyer | Issue a purchase order from the approved requisition. Expect **Open** in **Purchase orders**. |
| 5 | Receiving | On the order, record a receipt for two units with a new supplier reference. Expect **Part received**. |
| 6 | Accounts payable | Register an invoice for three units at ₹25.00, with declared total ₹75.00. Expect an exception for billed units exceeding receipts. |
| 7 | Receiving, then Accounts payable | Record the last unit under a different receipt reference. Reopen the invoice, choose **Review exception**, enter a correction note and reconcile. Expect **Matched**. To test partial billing instead, use another order with two invoice references for one and two units. |
| 8 | Buyer | Close the fully received and fully matched order. Expect **Closed**. |
| 9 | Auditor | In **Analytics**, choose a period covering today, optionally filter to Northline Industrial, export CSV and use a supplier drill-down. Then review the **Activity log**. |
| 10 | Harbor requester | Switch organizations and search for the Aster requisition. Expect an empty result and no Aster decision in Notifications. |

On record screens, **Search** stays visible. **More filters** opens supplier, status, sort and page-size options. Keyboard users can open it with Enter or Space. Anime.js supplies short transitions for section headings, dialog content and feedback. Enable **Reduce motion** in the operating system or browser developer tools to verify that transitions stop and keyboard focus works as before.

Try the **Policy assistant** by asking how duplicate invoice references are handled. It should return the cited policy from the current organization. Its verified path uses deterministic policy retrieval. The optional Ollama configuration is documented in [deployment](deployment.md). Fiori requires network access to its SAPUI5 assets. For a local browser login prompt, use `demo.auditor` with the synthetic password `workbench-demo`.

## Stack and skills demonstrated

| Layer | Technology | What to inspect |
| --- | --- | --- |
| Service and domain | SAP CAP 10.2.2, CDS, Node.js 24, TypeScript, OData V4 | [CDS schema](../db/schema.cds), [service contract](../srv/procurement.cds), [business handlers](../srv/workflow.ts) |
| Database engineering | SQLite, PostgreSQL 17, CAP adapters, versioned SQL migrations | [M5 rollover and restore](m5/DATABASE_ROLLOUT.md), [migrations](../db/migrations), [idempotency ledger](../srv/idempotency.ts) |
| Security | CAP roles and organization filters, action authorization, optimistic versions, guarded hosted identity | [Identity boundary](m5/IDENTITY_BOUNDARY.md), [hosted guard](../srv/hosted-identity.cjs), [authorization tests](../test/procurement.test.cjs) |
| Procurement | Separation of duties, exact monetary arithmetic, three-way matching, multi-invoice allocation and period reporting | [Business rules](../srv/rules.ts), [analytics implementation](../srv/analytics.ts), [M6 analytics](m6/ANALYTICS.md) |
| Workflow | Transactional outbox, conditional job claims, exponential backoff, inbox isolation | [Worker](../srv/notifications.ts), [notification guide](workflow/NOTIFICATIONS.md) |
| Frontend | JavaScript modules, HTML/CSS, Anime.js 4.5.0, UI5 Fiori elements | [Workbench](../app/workbench), [Fiori report](../app/fiori), [motion module](../app/workbench/motion.js) |
| Verification and delivery | Node test runner, Playwright/Edge, Docker, local restore drills, GitHub Actions workflow definition | [Browser scenarios](../test/browser/workbench.spec.cjs), [PostgreSQL QA](../scripts/qa-postgres.ps1), [deployment](deployment.md) |

## Run the verification suites

Run from the EnterpriseOS AI directory. The Node and Edge suites use isolated CAP servers. The PostgreSQL script starts a disposable loopback-only Docker database, verifies migrations and backup restoration, and removes the resources it created.

```powershell
npm.cmd ci
npm.cmd test
$env:ENTERPRISEOS_BROWSER_CHANNEL = 'msedge'
$env:ENTERPRISEOS_TEST_FIORI = '1'
npm.cmd run test:browser
pwsh -NoProfile -File scripts/qa-postgres.ps1 -Evidence docs/workflow/postgres-local-results.txt -VerifyMigrations
npm.cmd audit --omit=dev
```

Use installed Edge or run `npx.cmd playwright install chromium` and leave `ENTERPRISEOS_BROWSER_CHANNEL` unset. Leave `ENTERPRISEOS_TEST_FIORI` unset when offline. To include the read-only legacy check of `INV-DEMO-01`, set `ENTERPRISEOS_QA_LIVE=1` and set `ENTERPRISEOS_QA_ORIGIN` to a running legacy demo that contains the sample invoice. The independent portfolio-preview test uses a freshly seeded `INV-DEMO-01`. Keep generated databases, the local access file and personal records out of source control.

The suites cover authorization boundaries, stale writes and duplicate commands, quantity allocation, reconciliation, analytics, notification retries and restart persistence, focus and reduced motion. Review [Node results](workflow/node-results.txt), [PostgreSQL results](workflow/postgres-results.txt), [Edge results](workflow/edge-results.txt), the [desktop inbox](workflow/notifications.png) and the [mobile workbench](workflow/mobile-workbench.png).

For the current portfolio release, see [Node results](release-node-results.txt), [PostgreSQL results](release-postgres-results.txt) and [Edge results](release-edge-results.txt). To smoke-test a running preview in Edge, set `ENTERPRISEOS_PREVIEW_URL` to its workbench URL, then run `npx.cmd playwright test test/browser/portfolio.spec.cjs`.

## Requirements and release boundaries

[Product requirements](requirements.md) · [System architecture](architecture.md) · [Progress and remaining work](status.md) · [Original acceptance report](qa/ACCEPTANCE_TEST_REPORT.md) · [Original UI/UX review](qa/UI_UX_REVIEW.md)

The verified release is local. Hosted XSUAA sign-in and SAP BTP/S/4HANA integration require real service access and validation. Versioned approval routing and SLA escalation, genuine model/RAG evaluation, OCR, anomaly detection and public rollout remain open. Infrastructure spend to date is ₹0.
