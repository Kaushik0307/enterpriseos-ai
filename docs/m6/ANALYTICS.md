# Procurement analytics

The CAP analytics function reads actual requisitions, purchase orders and invoices from the authenticated organization. Access is limited to Approver, Buyer, Accounts payable and Auditor. A supplier selection resolves inside the same organization before the report runs. The default range is 90 days, and a requested range is limited to 366 days and 10,000 rows per source. Date boundaries are UTC calendar days and include both selected dates.

| Metric | Calculation |
| --- | --- |
| Requisitions and approvals | Count requisitions created during the range. Pending uses current submitted status, approved includes ordered, and rejected uses current rejected status. |
| Purchase orders and receipt completion | Count orders created during the range. Received and closed orders count as fully received. |
| Invoice match rate | Matched invoice count divided by invoice count for invoices created during the range. A period without invoices displays an em dash. |
| Committed, matched and exception amounts | Sum PO totals and invoice amounts by their currency, using integer minor units. Commitments are ordered values. They do not represent payments. |
| Monthly and supplier commitments | Group order values by UTC creation month and currency, and separately by supplier and currency. |

The workbench supports date and supplier filters, a monthly chart, a currency breakdown and a supplier commitment table. The supplier link drills into orders with that supplier and report period applied. CSV export contains only the supplier commitments already authorized and displayed. It protects formula-like supplier names as text. Each currency remains separate with no exchange-rate assumption.

This first M6 slice uses current statuses for documents created during the reporting period. It does not reconstruct historical point-in-time balances. Department and category analytics require the respective dimensions. SLA, approval turnaround, supplier delivery performance, exception aging and anomaly scores require additional lifecycle data and workflow work. Do not present the report as an accounting ledger or a payment report.

## Verification

The SQLite and PostgreSQL tests verify a precise ₹319.99 commitment delta, scoped supplier results, the month bucket, blocked requester access, isolated Harbor results and an invalid report range. Edge exercises the rendered dashboard, CSV download and scope-preserving drill-down. The live advanced demo uses a copy of the reference SQLite data and exposes Analytics to the Auditor, Approver, Buyer and Accounts payable demo profiles.

Latest regression totals include 22 Node/SQLite, 15 PostgreSQL and 9 Edge executions. The PostgreSQL run also restored its backup into a separate database and reverified the legacy rollout. The original demo remained healthy on port 4177.

[Analytics screenshot](procurement-analytics.png) · [Node/SQLite results](node-results.txt) · [PostgreSQL results](postgres-results.txt) · [Edge results](edge-results.txt)
