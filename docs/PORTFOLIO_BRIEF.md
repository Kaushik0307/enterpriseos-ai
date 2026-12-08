# EnterpriseOS AI

EnterpriseOS AI is a SAP CAP procurement and invoice-control workbench for teams that need to know who approved a purchase, what arrived, and whether the invoice should be cleared. It follows a purchase from request to approval, purchase order, goods receipt, invoice match, exception resolution and order closure.

[Live CAP workbench](https://enterpriseos-ai-preview.onrender.com/workbench/) · [Public walkthrough](https://kaushik0307.github.io/enterpriseos-ai/) · [Run and test the full application](PROJECT_GUIDE.md)

## Who would use it

| Team | Use in practice |
| --- | --- |
| Operations and requesters | Create line-item purchase requests, follow decisions and revise rejected drafts. |
| Approvers and purchasing | Review requests against a currency-specific limit. Issue an order only after approval. |
| Receiving | Record separate deliveries and track ordered versus received quantities. |
| Accounts payable | Compare order, receipt and invoice lines, flag discrepancies and explain a reconciliation. |
| Finance and auditors | Review an organization-scoped trail, filter commitments, inspect exceptions and export a report. |

For example, a maintenance team orders three units and receives two. A supplier invoices for all three. The application flags the discrepancy instead of matching the invoice. The receiver posts the final unit. Accounts payable adds a correction reason and reconciles, and the buyer can close the fully allocated order. This gives teams a common record for investigating overbilling or disputes. Business savings have not been measured.

## What the project demonstrates

| Area | Technology and design |
| --- | --- |
| SAP engineering | SAP Cloud Application Programming Model, CDS entities and service contracts, OData V4, and a SAPUI5 Fiori elements requisition report. |
| Backend | Node.js and TypeScript. Explicit business transitions, consistent allocation and exact minor-unit money arithmetic. |
| Data and recovery | PostgreSQL and SQLite, versioned migrations, foreign keys and indexes, advisory migration locking, verified backup restoration. |
| Reliability and security | Organization and role scoping, separation of duties, compare-and-set updates, command idempotency, audit events and database-backed notification delivery with retries. |
| Interface and delivery | Responsive HTML/CSS and JavaScript, Anime.js with reduced-motion support, Docker, GitHub Actions, and CAP/Playwright verification. |

## How to show it in an interview

1. Open the hosted workbench and show how an invoice exception links to its transaction. Show analytics and the activity log.
2. Use the public walkthrough to show approval and reconciliation. For hands-on writes, run the local app and switch among the synthetic roles.
3. Explain how three-way matching works and where the transaction boundaries are. Start with [CDS services](../srv/procurement.cds), [workflow handlers](../srv/workflow.ts), [notifications](../srv/notifications.ts) and the [migration runbook](m5/DATABASE_ROLLOUT.md).
4. Describe a trade-off. SQLite makes local evaluation simple. PostgreSQL supplies an independently tested deployment path and durable shared storage. The public auditor preview uses synthetic in-memory data and HTTP read-only access.

### Resume-ready wording

**EnterpriseOS AI | SAP CAP procurement and invoice controls**

- Built a SAP CAP and OData V4 procure-to-pay workbench supporting role-separated approvals, partial receipts and invoicing, three-way matching, and audited exception resolution.
- Implemented organization-scoped access, transactional idempotency, versioned PostgreSQL migrations, notification retries, and automated API, database recovery and browser tests.

### Release scope

The read-only public CAP preview is backed by real OData requests against synthetic in-memory data. The write-enabled local application supports demo profiles and SQLite or PostgreSQL. Hosted XSUAA, S/4HANA connectivity, live model and RAG, OCR, anomaly detection and configurable SLA workflows remain future milestones. The current policy assistant has a verified deterministic retrieval path with citations.
