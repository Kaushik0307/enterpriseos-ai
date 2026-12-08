# UI and UX review

Edge verified the desktop procurement journey, the audit view as Auditor, Harbor isolation, keyboard entry and Escape on a 390 × 844 viewport, and no document-level horizontal overflow at tablet and mobile sizes. The full workflow reported no uncaught JavaScript errors. The Fiori list and object page rendered and made meaningful authenticated OData calls. Fiori testing was desktop only.

| Screen | Evidence |
| --- | --- |
| Landing and dashboard | [Landing](evidence/01-landing.png), [dashboard](evidence/02-dashboard.png) |
| Requisition and approval | [List](evidence/03-requisitions.png), [details](evidence/04-requisition-details.png), [approval](evidence/05-approval.png) |
| Purchase order and receiving | [Purchase order](evidence/06-purchase-order.png), [receipt form](evidence/07-goods-receipt.png) |
| Invoice and exception | [Registration](evidence/08-register-invoice.png), [exception](evidence/09-invoice-exception.png), [matched invoice](evidence/11-matched-invoice.png) |
| Policy and audit | [Policy response](evidence/10-policy-assistant.png), [activity log](evidence/12-audit-history.png) |
| Responsive | [Mobile](evidence/13-mobile.png), [tablet](evidence/14-tablet.png) |
| Fiori | [List Report](evidence/15-fiori-list.png), [Object Page](evidence/16-fiori-object-page.png) |
| Persistent demo | [Original seeded invoice read-only](evidence/17-live-seeded-exception.png) |

The workbench navigation and specialist actions form a coherent local portfolio demo. The top-level counters provide quick operational context. Dialog labels and keyboard focus worked in tested paths. Tables use a fixed server sort and the workbench shows up to 50 records without navigation to later pages. Workbench search, user-controlled filters and sorting, exports, and chart drill-down are missing. Fiori exposes filter and standard table controls. Only list load and drill-in were tested there.

The delayed account-switch case exposed a previous-organization row while the next fetch was pending. The UI now clears the content before refreshing the new account. The regression holds the next list request pending and confirms the prior title is absent. Full screen-reader, contrast and browser-compatibility audits remain open. [Before remediation](evidence/18-account-switch-before.png).
