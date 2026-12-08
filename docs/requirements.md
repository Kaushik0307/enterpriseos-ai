# Procurement requirements

## First release

Demonstrate one auditable procure-to-pay workflow with synthetic data in two organizations. A requester records a requisition with one or more supplier items and submits it. An independent approver approves or rejects within their limit. A buyer issues one purchase order for an approved requisition. Receiving staff post one or more goods receipts. Accounts payable manually enters a supplier invoice and sees the result of three-way matching. An auditor can read the organization's evidence but cannot change transactions.

The service supports INR, USD and EUR with two-decimal prices and whole-unit quantities. The first release models one invoice for the full set of PO lines and any number of goods receipts. It handles short receipts and invoice price/quantity mismatches. Revised invoice data requires a reason and is audited. The demo does not move money or post to SAP. No confidential enterprise documents, identities or records are used.

## Roles and invariants

| Role | Permitted mutations |
| --- | --- |
| Requester | Create and submit their own drafts. |
| Approver | Approve or reject a submitted requisition within the configured limit. The requester cannot decide their own requisition. |
| Buyer | Issue an order for an approved requisition. |
| Receiver | Record delivered quantities with a distinct receipt reference. |
| Accounts payable | Register the invoice and reconcile an exception with a documented reason. |
| Auditor | View organization activity and matching evidence. |

The authenticated identity supplies the organization and role. Every client read, ID lookup, write, action and audit event must respect that organization. Transactional writes and append-only audit changes commit together. State transitions use row versions so a stale request cannot overwrite a newer decision. Uniqueness rules must stop duplicate orders, receipts and invoices. The financial matcher uses integer minor units.

## Release evidence

- CAP serves an OData V4 service with CDS metadata and Fiori annotations, using SQLite for the first local demo.
- Each business role can finish its part in the browser. Invalid credentials, missing roles, cross-organization access, stale versions, duplicate invoice/receipt references and requester self-approval fail.
- The approved workflow can produce a matched invoice and a meaningful exception. The audit records who acted and why.
- An optional policy assistant answers from synthetic policy text, returns sources, and cannot invoke writes. Model availability must not affect transactional work.
- PostgreSQL, hosted identity, multi-user concurrency, optional SAP trial/sandbox and public visibility each require separate proof before a corresponding claim.
