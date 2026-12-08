---
id: API_client_change_orders
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/client/change-orders/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/change-orders/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/change-orders/route.ts"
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
---

# API: `GET/POST/PATCH /api/client/change-orders`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/change-orders/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/change-orders/route.ts)**

#api #commerce #change_orders #scope #session

> **Client Scope Change Order Request, Ledger & Approval Engine.**

- **Endpoints:** `GET /api/client/change-orders?scopeCode=...`, `POST /api/client/change-orders`, `PATCH /api/client/change-orders` (`approve` / `reject` / `mark_paid`, admin-only)
- **Path:** `src/app/api/client/change-orders/route.ts`
- **Authentication:** `Authorization: Bearer <supabase_access_token>`
- **Pricing & Quick Services:** Computes authoritative deltas via `calculateChangeOrderDelta` across both standard `catalog.features` and Quick Service `catalog.quickServices` (`quick_service` scopes must retain at least 1 active module), persists `nextSnapshot` & `nextMetadata` (`quickServiceIds`/`featureIds`) on settlement.
- **Database Targets:** Supabase tables `client_scopes`, `scope_change_orders`, `invoices`.

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

