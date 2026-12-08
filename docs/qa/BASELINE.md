# Acceptance baseline

Captured 8 December 2026 before application changes. The repository was clean at `383cd1ff21aba14456e9cda6657296a1b95f4385`. The running file-backed demonstration on port 4177 reported healthy. All acceptance writes target isolated SQLite or PostgreSQL databases. The seeded persistent example is read-only during QA.

| Check | Baseline evidence |
| --- | --- |
| Installed software | Node 24.23.0, npm 11.21.3, SAP CAP 10.2.2, CDS compiler 7.2.1, SQLite and PostgreSQL adapters 3.1.3, Playwright 1.65.2 |
| Existing tests | 8/8 Node tests and 3/3 Edge tests reproduced. The seven previously documented PostgreSQL tests reuse seven of the Node cases, so the reported 18 executions are not 18 distinct cases. |
| Database integrity | CAP emitted nine business unique constraints and zero PostgreSQL foreign-key clauses from the baseline schema. Association declarations alone did not enforce referential integrity in the generated SQL. |
| UI and identity | The workbench is a custom web client. The Fiori client uses SAPUI5 Fiori elements List Report and Object Page metadata. Local authentication is CAP mocked HTTP Basic with a browser role selector. |
| Assistant | Organization-filtered keyword ranking and fixed source excerpts. Optional model interface may select IDs from the shortlist and was tested with simulated responses. |

The original requirements and current local scope remain recorded in the portfolio plan and [requirements](../requirements.md).

The added delayed-refresh test reproduced previous-organization records remaining visible in the DOM after the destination account name was rendered. [Baseline screenshot](evidence/18-account-switch-before.png). A separate Edge scenario read the original invoice exception using GET requests only and passed. The loopback Ollama endpoint was unavailable.
