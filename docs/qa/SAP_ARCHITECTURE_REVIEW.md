# SAP architecture review

**PASS for local SAP technical credibility.** Node 24 runs SAP CAP 10.2.2 and CDS compiler 7.2.1. Both installed CAP database adapters are 3.1.3.

The [CDS domain](../../db/schema.cds) declares managed associations across requisitions, orders, receipts, invoices, line items and the audit outbox. The [service](../../srv/procurement.cds) exposes read-only projections with organization filters, explicit mutating actions with role requirements, and functions for session and receipt progress. Node/TypeScript [handlers](../../srv/workflow.ts) validate lifecycle transitions and write through CAP transactions. OData V4 EDMX was generated and served with entity sets, operations and the SAP UI vocabulary.

There are **two frontends**. The main workbench is custom HTML, CSS and JavaScript using the CAP API. The separate [Fiori client](../../app/fiori/manifest.json) loads SAPUI5 from SAP's CDN. It declares an OData V4 model, a Fiori Elements List Report and an Object Page. Edge opened the list and the detail route and received their authenticated OData reads. The QA evidence includes [Fiori list](evidence/15-fiori-list.png) and [Fiori detail](evidence/16-fiori-object-page.png).

The design follows CAP's declarative authorization and service-projection approach. For development it uses a pinned npm toolchain and SQLite. PostgreSQL is a tested target. Improvements for the next engineering milestone include a versioned database migration, finer aggregate decomposition in the workflow handler, and a formal external API adapter. The current local model uses associated entities instead of deeply writable compositions, with writes deliberately routed through named actions. The SAP cloud stage still requires entitlements and real identity verification. [CAP authorization](https://cap.cloud.sap/docs/guides/security/authorization), [CAP OData](https://cap.cloud.sap/docs/guides/protocols/odata), [CAP guidance for SAP Fiori](https://cap.cloud.sap/docs/guides/uis/fiori).

## Verified scope boundary

SAP BTP/Cloud Foundry, HANA Cloud, Integration Suite, Build Process Automation, SAP AI Core and the generative AI hub are external or deferred. The app records purchase orders in its CAP ledger. It has no verified S/4HANA calls, sandbox transaction, or mock ERP adapter that implements an S/4 contract. The XSUAA descriptor is configuration pending token and role-collection verification.
