# Approval notifications

Approving or rejecting a requisition commits an audit event, an outbox event and a delivery job in the same database transaction. The job uses the outbox ID as its primary key. The worker claims a pending job through a conditional update and inserts the inbox item in that same transaction. An interrupted transaction leaves the job available to another worker. The inbox item uses the job ID, which also prevents duplicate delivery at the database layer.

The worker checks up to 24 ready jobs every two seconds. Failed delivery retries after 30, 60, 120 and 240 seconds. The fifth failure leaves a terminal `DEAD` row for operator inspection. Diagnostics record opaque job IDs and attempt counts. The inbox shows new decisions to the original requester, with read state and a link to the requisition. Both the OData read restriction and mark-read action check organization and recipient. Existing business events keep their audit history and do not generate retroactive inbox items.

## Local run

On an existing SQLite demo, create a new candidate and retain the generated backup. Use the file names that apply to your copy.

```powershell
npm.cmd run build
npm.cmd run db:sqlite:copy -- enterpriseos-advanced-v4.sqlite enterpriseos-advanced-v5.sqlite
$env:CDS_ENV = 'localfile'
$env:cds_requires_db_credentials_url = 'enterpriseos-advanced-v5.sqlite'
$env:ENTERPRISEOS_NOTIFICATION_WORKER = '1'
$env:PORT = '4179'
npm.cmd start
```

For PostgreSQL, use the configured connection and run `npm.cmd run db:postgres:migrate` before starting the worker. Migration 005 creates the queue and inbox, adds two foreign keys and indexes the polling and recipient queries. The write path has no new infrastructure or dependencies. The worker is enabled explicitly with `ENTERPRISEOS_NOTIFICATION_WORKER=1`.

At the [local workbench](http://127.0.0.1:4179/workbench/), submit a synthetic requisition as Requester, approve or reject it as Approver, switch back to Requester and open **Notifications**. Refresh to retrieve the next delivered item. Open the requisition or mark the item as read.

## Evidence and remaining workflow

[Node and SQLite](node-results.txt) · [PostgreSQL](postgres-results.txt) · [Edge](edge-results.txt) · [Desktop inbox](notifications.png) · [Mobile workbench](mobile-workbench.png)

The automated suite covers duplicate commands, concurrent worker polling, transactional delivery, exponential backoff, a recovered job, retry exhaustion and recipient isolation. Browser coverage includes opening a notified requisition and marking it read. The workbench uses offline system fonts with local fallbacks. Infrastructure cost was ₹0.

Versioned approval rules, department and amount routing, multi-level approval, delegation, SLA reminders, external channels and an operator replay interface remain open.
