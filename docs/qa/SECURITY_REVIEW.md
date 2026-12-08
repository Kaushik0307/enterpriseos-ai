# Security review

## Local controls and observed results

| Boundary | Evidence |
| --- | --- |
| Authentication | Missing and invalid credentials were denied. The selected identity uses CAP mocked HTTP Basic with synthetic accounts. The dev server checks loopback and Host. It establishes no production session. |
| Object-level authorization | Aster and Harbor return scoped supplier and requisition rows. A Harbor request for an Aster record and its supplier expansion returned 404. Cross-organization mutation and direct approval by an unauthorized account were denied. |
| Function and property authorization | Direct OData creation, modification and deletion were denied as applicable. Role-gated actions, requester ownership, no self-approval, currency limits and stale versions were checked. Audit updates and deletes were denied over OData. |
| Input and output | Named CAP queries bind identifiers and values. A literal angle-bracket/apostrophe fixture survived the API round trip and remained text in the workbench. Malformed business IDs return 400, missing valid IDs 404 and invalid quantities/prices 400. This provides targeted regression evidence for input and rendering boundaries. |
| Browser and cross-origin | A cross-origin write was rejected. The workbench sends a restrictive CSP and no ambient production browser session is configured. The Fiori page separately depends on SAP's CDN. |
| AI and rate limits | The policy endpoint caps authenticated requests by actor/organization. Candidate IDs are allowlisted and the local model request now rejects redirects. No write tool is defined. A complete API-wide quota or shared rate-limiting service is absent. |
| Dependencies and config | npm audit reported zero known vulnerabilities during this run. Build/type checks and repository hygiene checks passed. The database password is provided through the runtime environment. No production secrets were used. The image specifies a non-root runtime user. |

The authorization assessment references OWASP API1, API2, API3, API4 and API5. Local negative assertions and a source review support these conclusions. A real hosted identity session, gateway, expired/revoked token behavior, external network boundary, volume of rate-limited traffic and administrator role management are outside the tested environment. A dedicated runtime database role and log redaction policy still need deployment validation. [OWASP API Security Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10/).

No upload endpoint exists. Tests therefore did not evaluate untrusted file scanning or storage. Logs are development-oriented. A mature release needs distributed ingress limits, explicit sensitive-field redaction, secret scanning in CI, and review of SAPUI5 delivery hardening. [Defect tracker](DEFECT_TRACKER.md).
