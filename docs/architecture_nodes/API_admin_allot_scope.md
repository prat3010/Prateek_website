---
id: API_admin_allot_scope
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: critical
file_path: src/app/api/admin/allot-scope/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/allot-scope/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/allot-scope/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/content_api
  - platform/website
invariants:
  - "Only verified admin emails may allot a scope; targetEmail is lowercased/trimmed and must contain @."
  - "Reject allotment when signed_at, sow_hash, deposit_paid, beta_paid, or balance_paid is set."
  - "Rebind client_scopes.client_id to the target clients row (or NULL) instead of leaving a cross-account linkage."
  - "Magic-link invites use token_hash and a click-to-confirm interstitial; never a direct GET verify link."
  - "Never delete a clients row to revoke access; client_scopes.client_id is ON DELETE SET NULL."
test_suites:
  - src/app/api/__tests__/allot-scope.test.ts
downstream:
  - Schema_client_scopes
  - API_client_save_scope
  - Route_admin
  - Lib_sessionVerify
---

# API: `POST /api/admin/allot-scope`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/allot-scope/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/allot-scope/route.ts)**

#api #admin #ownership #allotment #invite

> **Admin-Assisted Scope Allotment with Ownership Rebind and Scanner-Safe Invite.**

- **Endpoint:** `POST /api/admin/allot-scope`
- **Path:** `src/app/api/admin/allot-scope/route.ts`
- **Authentication:** verified Bearer session + `isAdminEmail()` (401/403 otherwise).
- **Payload:** `{ scopeCode, targetEmail, validUntil?, sendInvite? }`; `targetEmail` is lowercased/trimmed and must contain `@`.
- **Commercial Guard:** reject allotment when `signed_at`, `sow_hash`, `deposit_paid`, `beta_paid`, or `balance_paid` is set; re-allotting a live contract is a manual support action.
- **Ownership Rebind:** upsert the `clients` row for the target email and set `client_scopes.client_id` to that id (or `NULL` explicitly) — never leave the previous client linked.
- **Provisioning:** service-role `auth.admin.createUser({ email_confirm: true })`; treat “already registered” as a benign no-op and paginate any user lookup.
- **Invite Safety:** email `/auth/confirm?token_hash=...&type=magiclink&next=...`; the interstitial requires a click (`POST /auth/confirm/verify`) before `verifyOtp`, so mail scanners cannot burn the one-time token. Validate `next` as a same-origin relative path.

---

## 🔗 Related Architecture & Cross-References
- [Schema: client_scopes](Schema_client_scopes.md)
- [API: client/save-scope](API_client_save_scope.md)
- [Route: /admin](Route_admin.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `CRITICAL` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Only verified admin emails may allot a scope; targetEmail is lowercased/trimmed and must contain @.**
2. **Reject allotment when signed_at, sow_hash, deposit_paid, beta_paid, or balance_paid is set.**
3. **Rebind client_scopes.client_id to the target clients row (or NULL) instead of leaving a cross-account linkage.**
4. **Magic-link invites use token_hash and a click-to-confirm interstitial; never a direct GET verify link.**
5. **Never delete a clients row to revoke access; client_scopes.client_id is ON DELETE SET NULL.**

