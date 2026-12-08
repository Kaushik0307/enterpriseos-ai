# EnterpriseOS AI acceptance report

8 December 2026 · Baseline `383cd1f` · **Local M0–M4 PASS, public deployment BLOCKED**

This was a separate hands-on QA pass in the same checkout. It reproduced the reported baseline and then added evidence for the actual SAP stack, authorization, transaction contended writes, database recovery and browser state isolation. The local workflow is suitable for a supervised portfolio demonstration. Hosted identity and SAP integration remain unverified.

## Results

| Area | Conclusion |
| --- | --- |
| Verified scope | CAP 10.2.2, CDS and OData V4 with SQLite/PostgreSQL. A custom operational workbench and a separate genuine SAPUI5 Fiori Elements List Report and Object Page use the same service. |
| Functionality | Request, independent approval/rejection, PO issuance, partial/remaining receipt, quantity and price mismatch, invoice reconciliation and audit trail verified. The app allows one full invoice per order. |
| Authentication and authorization | CAP mocked Basic identity verified locally. Role-gated actions, negative access, organization data filtering, forbidden entity mutations and approval limits verified. Hosted identity is pending. |
| Database | PostgreSQL constraints, competing approval/PO/receipt/invoice/reconciliation, rollback, and restoration of service after a disposable database restart verified. |
| UI/UX | Actual Edge workflow, focus check, desktop/tablet/mobile evidence, and Fiori list-to-detail navigation. Workbench limits and accessibility coverage are documented separately. |
| AI | Eight deterministic policy fixtures and simulated model fallback/allowlist checks. Ollama was not reachable for model inference. |
| Defects | Resolved stale organization rows, absent new-schema foreign-key constraints, automatic model redirects and malformed-ID response. Existing demonstration storage was preserved. |
| Tests and security | 14 Node/SQLite and policy cases, 11 PostgreSQL re-executions and five Edge cases passed. npm audit reported zero known vulnerabilities. These counts are executions across configurations. |
| Performance | A bounded authenticated local sample and one actual PostgreSQL plan are recorded with parameters and limitations. |
| Git and availability | QA changes are local. The live [workbench](http://127.0.0.1:4177/workbench/) still shows the original INV-DEMO-01. Edge asserted no OData writes in that check. No remote publication or paid service. |

## Original EnterpriseOS AI requirement mapping

This maps the EnterpriseOS AI requirements in the portfolio brief, including planned feature areas beyond M0–M4. No implementation acceptance is claimed for the other applications.

| Requirement area | Status | Evidence or gap |
| --- | --- | --- |
| SAP CAP, CDS, Node.js, TypeScript, OData V4 | Implemented and verified | Installed versions, service schema, metadata and runtime cases. |
| SAPUI5 / Fiori Elements | Implemented and verified | Separate desktop read-only list and object report. |
| PostgreSQL and SQLite | Implemented and verified | Real CAP adapters, flow and restart evidence. A legacy schema migration is pending. |
| SAP BTP, Cloud Foundry, HANA, Integration Suite, SAP Build and AI Core / generative AI hub | Blocked by external infrastructure | Local app works without subscriptions; cloud entitlements and deployment await an authorized account. |
| SAP S/4HANA APIs and sandbox/mock adapter | Not implemented | Local CAP procurement ledger exists. S/4 adapter and contract tests remain open. Permitted sandbox entitlement unverified. |
| Organization and tenant management | Partially implemented | Two synthetic organizations with scoped reads/actions. Management UI and provisioning not implemented. |
| Department, employee and administrative dashboards | Not implemented | No admin workflows or PII. |
| Vendor and supplier management | Partially implemented | Organization-specific fixture directory supports procurement. Supplier lifecycle management is missing. |
| Role/permission management and organization policy | Partially implemented | Six CAP roles and organization-bound policy content. Role administration and editable policies are absent. |
| Requisitions, approvals, PO creation/status, goods receipt | Implemented and verified | One-level named state transitions and roles. |
| Vendor quotation/RFQ and richer invoice allocation | Not implemented | Local scope supports one invoice per order. Rejected requisitions are not resubmitted. |
| Deterministic invoice validation, duplicate detection, exceptions and AP review | Implemented and verified | Quantity, receipt, currency/total checking in source; quantity and price mismatch and reconciliation exercised. |
| Invoice upload, PO extraction, OCR, confidence scoring, processing history and secure file store | Not implemented | Manual entry only. |
| AI policy search, citation and authorized excerpts | Implemented and verified | Fixed synthetic policy set and reproducible expected/observed cases. |
| Optional generative model integration | Simulated | Guarded optional reranking with simulated provider responses. |
| Semantic/document RAG, copilot for business records, exception advice and agentic tool execution | Not implemented | No vector index, model-generated record actions, conversation history or tool traces. Python/FastAPI is not part of this CAP foundation. |
| Human workflow approval, audit and transactional outbox | Implemented and verified | Manual CAP approval and audit events. Audited named mutations are atomic. |
| Configurable/multi-level approval, notification dispatch, SLA escalation, scheduler, retries and reminders | Not implemented | Durable outbox rows exist without a dispatcher. No workflow management surface. |
| Procurement analytics, performance, SLA and exception intelligence | Partially implemented | Four operational record counts. Spend trends, vendor performance, turnaround, anomaly detection, department/vendor/date views and CSV export are absent. |
| Production authentication, session security and service communication | Blocked by external infrastructure | XSUAA descriptor exists. Real issuer/scope/tenant mapping and gateway remain unverified. |
| Local role, resource and organization authorization, approvals, audit, throttling | Implemented and verified | Scoped OData/actions and policy-only per-account rate cap. No general API quota. |
| Docker, CI, deployment preparation and observability | Partially implemented | Docker definition/previous local health evidence and a CI definition exist. Hosted CI, promotion, tracing/metrics and operating controls are pending. |

## Reproduce

Run from the app on Node 24.23.0. PowerShell uses the existing package lock. The PostgreSQL QA script creates then removes only its own randomly named container and volume. Running with live verification enabled reads the pre-existing demo.

```powershell
npm.cmd ci
$env:ENTERPRISEOS_QA_EVIDENCE='1'
npm.cmd test
powershell -NoProfile -File .\scripts\qa-postgres.ps1
$env:ENTERPRISEOS_BROWSER_CHANNEL='msedge'
$env:ENTERPRISEOS_TEST_FIORI='1'
$env:ENTERPRISEOS_QA_LIVE='1'
npm.cmd run test:browser
npm.cmd audit --audit-level=high
```

[Baseline](BASELINE.md) · [42-case matrix](TEST_CASE_MATRIX.md) · [Security](SECURITY_REVIEW.md) · [Database](DATABASE_REVIEW.md) · [SAP architecture](SAP_ARCHITECTURE_REVIEW.md) · [UI and screenshots](UI_UX_REVIEW.md) · [AI evaluation](AI_EVALUATION_REPORT.md) · [Performance](PERFORMANCE_REPORT.md) · [Defects](DEFECT_TRACKER.md) · [Release gates](RELEASE_READINESS.md).
