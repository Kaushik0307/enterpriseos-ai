# EnterpriseOS AI architecture

## Runtime and trust boundaries

The browser workbench and the SAP Fiori elements report call the same SAP CAP OData V4 service. The workbench covers the multi-role procurement flow. Fiori consumes the CDS List Report and Object Page annotations as a read-only requisition surface. Both use the same tenant-scoped projections.

```mermaid
flowchart LR
  U[Procurement workbench] --> C[CAP ProcurementService]
  F[Fiori elements requisition report] --> C
  I[Local demo identity or XSUAA] --> C
  C --> D[SQLite or PostgreSQL]
  D --> A[Audit events]
  D --> O[Transactional outbox]
  C --> R[Organization-filtered policies]
  R -. optional reranking .-> M[Loopback Ollama]
```

- **Identity.** Local demo credentials are test fixtures. The server rejects non-loopback requests and unexpected Host headers in mock mode. The production profile requires XSUAA and a trusted gateway. The service accepts exactly one organization attribute from the authenticated principal. CAP projections enforce organization filters on reads. Actions reapply organization scoping for every lookup.
- **State and concurrency.** Actions use a compare-and-set version field on aggregate roots. A successful action updates its state, writes audit evidence and adds an outbox record inside the same CAP-managed transaction. Database uniqueness constraints enforce one PO per requisition and one full invoice per PO, with normalized per-supplier references. The outbox is private and currently stores events without a downstream dispatcher.
- **Invoice matching.** Integer minor units avoid floating-point arithmetic in monetary comparisons. The matcher checks currency, declared versus calculated total, order-line quantities and prices, and actually received units. Corrected invoice lines replace the previous line set in the same transaction as the immutable audit event. Payments and tax accounting are outside this release.
- **Policy assistant.** Lexical retrieval uses synthetic policy passages and filters organization visibility before ranking. Optional Ollama ranking receives only the authorized snippets and may select existing IDs. Malformed output, timeouts and missing models fall back to deterministic retrieval. The answer uses source text. The assistant has no procurement tools or write credentials.
- **Database lifecycle.** SQLite in-memory is the test and default demo profile. A file-backed SQLite profile supports repeat demos. The PostgreSQL profile supports the same models. Local demo datasets are synthetic. For a hosted system plan a separate release migration role, backups/restore checks, an ingress rate limit and externalized secrets.

## Integration status

The procurement ledger runs locally on genuine CAP/CDS/OData. Purchase order issuance changes the local ledger. BTP, S/4, HANA Cloud, Integration Suite and AI Core are future integration targets. Next is a versioned S/4 API adapter with fixture contract tests and a sandbox read if entitled. OCR/private file storage, configurable workflows, SLA reminders and outbox delivery are separate milestones.
