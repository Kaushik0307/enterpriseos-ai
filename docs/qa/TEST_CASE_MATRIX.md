# Acceptance test case matrix

Each of the 42 checks covers a requirement or review area. Test executions can supply evidence for multiple checks. The local statuses do not imply production readiness.

| ID | Acceptance check | Decision and evidence |
| --- | --- | --- |
| F01 | Create, submit, approve, issue, receive, invoice, reconcile | Pass. Edge used UI for the full sequence. CAP HTTP suite checked final status and the audit actors. |
| F02 | Partial, remaining and excess receipts | Pass. Two receipts completed one order. Excess was refused and rolled back. |
| F03 | Multiple invoices against the same order | Not implemented. Local requirement permits one full invoice per order and the second is rejected. |
| F04 | Quantity or price mismatch and correction | Pass. Browser shows the short-receipt issue. The HTTP test exercises price mismatch and corrected invoice. |
| F05 | Rejection and resubmission | Partial. Rejection and reason persist. Resubmission of the rejected row is deliberately refused; create a fresh request. |
| F06 | Invalid business input and state transitions | Pass. Empty lines, invalid quantities, negative prices, malformed ID, missing record and disallowed transition are covered. |
| F07 | Duplicate prevention and conflicting actions | Pass for tested cases. Duplicate reference/order checks and concurrent state transitions were asserted. |
| S01 | Auth and session | Partial. CAP Basic mock login and invalid/missing credentials were verified. Real token/session expiry awaits hosted identity. |
| S02 | Direct OData authorization | Pass locally. Direct create, patch/delete and unauthorized named actions denied. |
| S03 | Horizontal and vertical authorization | Pass locally. Cross-organization identifier/navigation and role mismatch denied. |
| S04 | Organization isolation | Pass for tested organizations. Supplier expansion tested. Browser delayed-switch regression verified. |
| S05 | Separation of duties and approval limits | Pass. Self-approval, wrong acting requester and approval beyond the fixture limit were refused. |
| S06 | Safe query and output handling | Partial. Parameterized CAP queries and inert literal text passed. An exhaustive security assessment is outside this run. |
| S07 | Audit integrity, origin and usage limits | Partial. API audit mutation and cross-origin write denied. Policy quota passed. No system-wide rate limiting or immutable external audit sink. |
| D01 | PostgreSQL schema and key enforcement | Pass in a fresh QA database. Key counts and initial absence of foreign keys recorded. |
| D02 | Finance and line relationships | Pass locally. Decimal types and minor-unit matching reviewed; quantity and price differences verified. |
| D03 | Approve and PO issuance races | Pass. Two requests each produced exactly one success and one 409 with a single resulting state or PO. |
| D04 | Receipt, invoice and reconciliation races | Pass for same-record pairs. One winner per pair, with one invoice and one reconciliation audit record. |
| D05 | Transaction rollback | Pass. Over-receipt after order version update rolled the version back and left no receipt. |
| D06 | App and database restart | Pass in disposable PostgreSQL. Exact invoice/matched totals preserved; fresh CAP process answered afterward. |
| D07 | Query plan, migrations and recovery limits | Partial. One plan observed; backup/restore, supported in-place migration and higher volumes remain unverified. |
| U01 | Desktop landing and workbench | Pass locally. Rendered and captured through Edge. |
| U02 | Forms, details and dialogs | Pass for supported workflow. Role-specific controls and recorded state checked. |
| U03 | Mobile/tablet layout and keyboard | Pass for tested widths, basic focus and Escape. Mobile detail tables scroll horizontally. |
| U04 | Browser/runtime and failure feedback | Partial. No uncaught page errors in the primary flow, error feedback observed. Complete network/error-state inventory pending. |
| U05 | Live seeded exception | Pass. Existing INV-DEMO-01 verified in Edge with no OData mutations. |
| U06 | Fiori List Report and Object Page | Pass on desktop. Real metadata and entity reads observed. Other Fiori controls remain untested. |
| U07 | Search, filters, sorting and pagination | Partial. Fixed server sort and 50-row cap in workbench. No workbench search/filter/pagination controls. |
| A01 | Supported policy questions and source citation | Pass on eight-case fixture suite. |
| A02 | Unsupported and ambiguous questions | Pass for tested examples, with an empty set where evidence is absent. |
| A03 | Organization-scoped policy | Pass. Aster-only source excluded from Harbor shortlist and final response. |
| A04 | Sensitive or mutating requests | Pass for textual fixtures and current read-only design. There are no write tools. |
| A05 | Invalid model outputs, timeout and service unavailable | Simulated. Deterministic fallback asserted on each fixture. |
| A06 | Real model, RAG and tools | Blocked for real local model run, with Ollama unavailable. Semantic RAG and tool execution are not implemented. |
| A07 | Reproducible policy evaluation | Pass for fixture set with expected and observed answers/citations saved as JSON. Real-model eval and traces pending. |
| E01 | Git and dependency baseline | Pass. Clean baseline SHA and direct installed versions recorded. |
| E02 | Type checking and metadata | Pass. TypeScript build and CAP metadata generated; Node/Edge runtime checks passed. |
| E03 | Dependency and repository checks | Partial. npm audit and Git checks passed. No dedicated SAST or CI secret scanner run. |
| E04 | Docker packaging | Partial. Existing container health check evidence and PostgreSQL image revalidated. The new QA build was exercised as a local CAP process. |
| E05 | Bounded performance check | Pass for local sample only. See measured methodology and result. |
| E06 | SAP/cloud deployment | Blocked. No real SAP BTP, Cloud Foundry, XSUAA or S/4 sandbox credentials supplied for this pass. |
| E07 | Reproducible QA evidence | Pass. Scripts, test summaries, SQL evidence and screenshots saved in the repository. |

## What the original suites asserted

| Original case | Assertion exercised |
| --- | --- |
| Model allowlist | Authorized model source IDs only; invalid organization IDs fall back; model prose excluded. |
| CAP/OData and auth | 401 for anonymous or incorrect password, real EDMX and UI term, scoped suppliers and cross-origin rejection. |
| Direct writes and validation | Role denial, read-only projection, invalid/cross-org supplier, empty lines, invalid quantity and requester ownership. |
| Separation and limits | Self-approval/limit denial, stale version, explicit rejection and blocked PO issuance. |
| Partial delivery to reconciliation | Order totals, partial/full receipt, duplicate refs, rollback on excess, matched result, audit/outbox and Harbor exclusion. |
| Concurrent receipt | Same-order requests yield one persisted receipt and one 409. |
| Policy source access | Cited duplicate-invoice policy, no Harbor disclosure of Aster policy and safe no-evidence response. |
| Policy quota | 12 allowed fixture requests, actor-specific throttling on the next request, independent account unaffected. |
| Edge workbench | Real actions through all procurement write roles, invoice exception/correction, source citation and Harbor visibility. |
| Edge mobile | Narrow viewport, keyboard open/close and no document-level horizontal scroll. |
| Edge Fiori | Real UI5 report gets authenticated metadata and navigates to an object page. |

The first seven PostgreSQL cases are the seven original HTTP cases rerun with a different database engine. The model adapter test uses simulated responses. See [Node](evidence/node-results.txt), [PostgreSQL](evidence/postgres-results.txt) and [Edge](evidence/edge-results.txt) for the expanded suites.
