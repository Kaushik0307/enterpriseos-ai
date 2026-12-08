# Hosted identity boundary

EnterpriseOS AI uses the existing CAP XSUAA strategy for the first hosted profile because it carries CAP scopes and organization attributes without a second permission model. The alternative IAS integration does not itself provide equivalent role scopes, and a generic OIDC provider would require a separate verified mapping from subjects to CAP organization and business roles. No identity account or subscription was enabled. [SAP CAP authentication](https://cap.cloud.sap/docs/node.js/authentication).

Production-mode startup refuses mocked identity, a missing XSUAA service binding, and an inexact or non-HTTPS browser origin. Business authorization remains in CAP. Session establishment and lifecycle belong to the same-origin authenticated gateway and the chosen identity tenant. The existing fixture profiles continue to use loopback-only demo accounts. Their availability is a feature of the local profile.

## Dependent on authorized BTP or compatible hosting

1. Confirm an authorized SAP subaccount, Cloud Foundry environment, XSUAA plan and deployer access.
2. Create the XSUAA service using the repository's `xs-security.json` and assign role collections to named QA identities. Each identity must have exactly one organization attribute. Approvers also require a currency and amount limit.
3. Bind the service using platform secret injection and configure an authenticated HTTPS same-origin gateway with the exact configured `ENTERPRISEOS_PUBLIC_ORIGIN`. Keep credentials outside source and logs.
4. Exercise real login, logout/session expiry, issuer and audience rejection, invalid role and organization access, and gateway write protections before exposing the application.

Local tests use explicitly synthetic binding inputs to exercise startup only. They supply no evidence of real hosted tokens, user registration, invitations, recovery, or a complete public identity rollout.
