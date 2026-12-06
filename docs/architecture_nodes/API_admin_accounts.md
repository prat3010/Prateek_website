---
id: API_admin_accounts
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/admin/accounts/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/accounts/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/accounts/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/content_api
  - platform/website
invariants:
  - "Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks."
  - "Component / handler MUST handle missing Supabase connections gracefully via local fallback."
test_suites:
  - src/lib/__tests__/data.test.ts
downstream:
  - Route_admin
  - UI_AdminPortal
  - Schema_client_scopes
  - Lib_sessionVerify
---

# API: `/api/admin/accounts`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/accounts/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/accounts/route.ts)**

#api #admin #accounts #identity

> **Read-only admin view of signed-up accounts without manual SQL.**

- **Endpoints:** `GET` (merged account list)
- **Path:** `src/app/api/admin/accounts/route.ts`
- **Authentication:** verified Bearer token + `isAdminEmail`; reads use the service role
- **Merge key:** lowercased email across Supabase Auth users, `clients` profiles, and `client_scopes`
- **Search:** client-side filter over email and name; no pagination beyond the returned set
- **Scope:** read-only; no destructive account actions

---

## 🔗 Related Architecture & Cross-References
- [Route: /admin](Route_admin.md)
- [UI: AdminPortal](UI_AdminPortal.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

