---
id: API_client_get_scopes
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/client/get-scopes/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-scopes/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-scopes/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/commerce
  - platform/website
invariants:
  - "Client identity MUST come from the verified Bearer session, never from request parameters."
  - "The response MUST NOT include project_deliverables.environment_variables; select explicit deliverable columns."
  - "The client_email filter MUST keep results scoped to the verified email unless the caller is an admin."
  - "Scopes, change orders, and invoices MUST use explicit column whitelists (never select(*)) and sanitize metadata secrets (retriever_api_key, tokens, sow_hash) before returning."
  - "Supabase failures MUST return 500 instead of a fake 200 empty list."
test_suites:
  - src/app/api/__tests__/client-scopes.test.ts
  - src/app/api/__tests__/m1-client-response-hardening.test.ts
downstream:
  - Schema_client_scopes
  - Route_dashboard
  - Lib_sessionVerify
---

# API: `GET /api/client/get-scopes`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-scopes/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-scopes/route.ts)**

#api #persistence #client #session

> **Authenticated Scope Retrieval for Client Dashboard & Scoping History.**

- **Endpoint:** `GET /api/client/get-scopes`
- **Path:** `src/app/api/client/get-scopes/route.ts`
- **Authentication:** Session JWT bearer token via `sessionVerify.ts`
- **Persistence:** Explicit column whitelists (`clientSafeRows.ts`) for `client_scopes`, `scope_change_orders`, `invoices`, and `project_deliverables` — no `select('*')` and no internal `client_id`; scope/change-order `metadata` is deep-sanitized (drops `retriever_api_key`, `sow_hash`, token/secret/password keys) before returning.
- **Deliverables response:** explicit columns only (`id`, `scope_id`, `staging_url`, `production_url`, `github_repo`, `figma_url`, `signoff_pdf_url`, `created_at`). `project_deliverables.environment_variables` is intentionally never selected or returned; environment-variable **names** live in `client_scopes.handover_pack.env_var_names`.
- **Failure Mode:** Supabase query failures return `500 { error }`; never a fake `200 { scopes: [] }`.

---

## 🔗 Related Architecture & Cross-References
- [Schema: client_scopes](Schema_client_scopes.md)
- [Route: /dashboard](Route_dashboard.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Client identity MUST come from the verified Bearer session, never from request parameters.**
2. **The response MUST NOT include project_deliverables.environment_variables; select explicit deliverable columns.**
3. **The client_email filter MUST keep results scoped to the verified email unless the caller is an admin.**
4. **Scopes, change orders, and invoices MUST use explicit column whitelists (never select(*)) and sanitize metadata secrets (retriever_api_key, tokens, sow_hash) before returning.**
5. **Supabase failures MUST return 500 instead of a fake 200 empty list.**

