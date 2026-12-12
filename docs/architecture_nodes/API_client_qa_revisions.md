---
id: API_client_qa_revisions
tier: 4_api_gateway
platform: Prateek_Website
status: planned
auth_level: bearer_jwt
blast_radius: high
file_path: src/app/api/client/qa-revisions/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/qa-revisions/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/qa-revisions/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/content_api
  - platform/website
invariants:
  - "GET/POST/PATCH MUST derive the caller from the verified Bearer token and verify scope ownership before any write."
  - "A client-supplied scope_id is never trusted; PATCH loads the row and checks its scope ownership (admin bypasses)."
  - "round_number is server-computed as max(round_number)+1; reported_by_email is server-set."
  - "reference_url MUST start with https:// or http://; javascript: and other schemes are rejected."
  - "Client transitions are limited to fixed -> verified, or fixed -> open with a client_note reason; admin_note is admin-only."
  - "All writes use the service-role client; authenticated direct access is SELECT-only via RLS."
test_suites:
  - src/app/api/__tests__/qa-revisions.test.ts
downstream:
  - Schema_qa_revisions
  - Schema_client_scopes
  - UI_ClientWorkspaceDashboard
  - Lib_sessionVerify
---

# API: `GET/POST/PATCH /api/client/qa-revisions`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/qa-revisions/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/qa-revisions/route.ts)**

#api #persistence #client #qa #staging #planned

> **Staging QA / Revision Queue with Ownership-Gated Reads and Server-Computed Rounds.**

- **Endpoints:** `GET`, `POST`, `PATCH`
- **Path:** `src/app/api/client/qa-revisions/route.ts` *(planned — Phase 5)*
- **Authentication:** `Authorization: Bearer <supabase_access_token>` (client owner or admin)
- **Identity Derivation:** Caller email is read strictly from the verified JWT; `scope_id` ownership is checked on every request and admin callers bypass the ownership check.
- **Contract:** `QaRevisionEntity` in `src/lib/clientOrder.ts`.
- **Writes:** POST/PATCH use the service-role client because `authenticated` has SELECT-only grants on `qa_revisions`.
- **Server-Owned Fields:** `round_number` is `max(round_number) + 1` for the scope (default 1); `reported_by_email` comes from the session, never the payload; `updated_at` is set explicitly on PATCH.
- **Client Transitions:** only `fixed → verified`, or `fixed → open` with a reason written to `client_note`. Clients cannot edit `admin_note` or `scope_id`.
- **Validation:** `reference_url` must start with `https://` or `http://` (`javascript:` and other schemes are rejected); all fields respect the DB check constraints.

---

## 🔗 Related Architecture & Cross-References
- [Schema: qa_revisions](Schema_qa_revisions.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **GET/POST/PATCH MUST derive the caller from the verified Bearer token and verify scope ownership before any write.**
2. **A client-supplied scope_id is never trusted; PATCH loads the row and checks its scope ownership (admin bypasses).**
3. **round_number is server-computed as max(round_number)+1; reported_by_email is server-set.**
4. **reference_url MUST start with https:// or http://; javascript: and other schemes are rejected.**
5. **Client transitions are limited to fixed -> verified, or fixed -> open with a client_note reason; admin_note is admin-only.**
6. **All writes use the service-role client; authenticated direct access is SELECT-only via RLS.**

