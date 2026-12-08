# Local performance and reliability

The bounded sample ran on the existing Windows development host with 7.7 GiB usable RAM, Node 24.23.0 and Docker Desktop. PostgreSQL 17.12 was in a dedicated temporary container. After the database restart, a fresh CAP process received eight warm-up requests, then 48 authenticated `Requisitions/$count` requests at four concurrent clients. The authenticated organization had ten requisitions.

| Metric | Observed |
| --- | --- |
| CAP startup to HTTP health | 420 ms |
| Request latency, p50 / p95 / max | 11.67 / 21.94 / 32.34 ms |
| Request errors | 0 of 48 measured |
| PostgreSQL planning / execution for sampled receipt-line query | 0.492 / 0.051 ms |
| Database container snapshot after sample | 0.13% CPU, 21.26 MiB memory of 3.678 GiB Docker allocation |
| Invoice / matched totals around PostgreSQL restart | 2 / 2 before and after |

The HTTP timer covered local network, CAP, PostgreSQL, serialization and response read. It excluded warm-up and ran in one workstation sample. The receipt query performed a sequential scan of the six-row fixture, returning one matching row. Counts are too small to justify a performance claim about indexing or capacity. The PostgreSQL end-to-end procurement test took approximately 322 ms in this run. This is the duration of the whole automated case with several serial requests and assertions, not a production latency metric.

Two-request contention tests checked correctness for decision, PO issuance, receipt, invoice registration and reconciliation. No uncontrolled load or persistent database test was performed. This review supplies measurements for a local portfolio demonstration. Production capacity, network latency, backing up and restoring actual environments, high availability and long-running job recovery were not assessed. [Raw PostgreSQL and timing evidence](evidence/postgres-results.txt).
