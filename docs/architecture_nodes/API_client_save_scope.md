---
id: API_client_save_scope
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/client/save-scope/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/save-scope/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/save-scope/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/commerce
  - platform/website
invariants:
  - "Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks."
  - "Component / handler MUST handle missing Supabase connections gracefully via local fallback."
test_suites:
  - src/lib/__tests__/data.test.ts
downstream:
  - Schema_client_scopes
  - Schema_qa_revisions
  - UI_ClientWorkspaceDashboard
  - UI_ProjectOwnershipPanel
  - UI_ArchitectureCartDrawer
  - ../archive/CLIENT_DASHBOARD_ROADMAP
---

# API: `POST /api/client/save-scope`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/save-scope/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/save-scope/route.ts)**

#api #persistence #client #session #ownership

> **Session-Gated Client Scope Revision & Draft State Persistence.**

- **Endpoint:** `POST /api/client/save-scope`
- **Path:** `src/app/api/client/save-scope/route.ts`
- **Authentication:** `Authorization: Bearer <supabase_access_token>`
- **Identity Derivation:** Client email derived strictly from verified JWT claims.
- **Database Target:** Supabase table `client_scopes`.
- **Ownership Payload:** accepts `architectureDecisions`, `serviceRegistry`, `handoverPack`, `validUntil` (`null` explicitly clears an expiry), `blockerStatus` (state restricted to `clear` / `waiting_on_client` / `waiting_on_third_party`, reason capped at 500 chars), and admin-only `targetClientEmail`. camelCase and snake_case aliases are both accepted.
- **Admin-Only Persistence:** the five ownership/handover columns are written only when `isAdmin === true` and the raw payload explicitly contains the field. Omitting a field preserves the existing value so client checklist saves cannot wipe admin data. Commercial totals stay pinned for locked scopes.
- **First-Save Identity:** new scopes insert with `.select('id').single()`, so the returned `scope.id` is the real row id. The first-call `project_deliverables` upsert and promo redemption depend on it; without it those writes were silently skipped.
- **Admin Editor:** `ClientsLedgerTab.tsx` sends the ownership fields from `ownershipEdits` (`src/lib/ownershipEditor.ts`), including `validUntil` and `blockerStatus`; invalid JSON is rejected before the request is sent. `save-scope` sets `blocker_status.since` server-side when transitioning into a non-clear state and clears `reason`/`since` when returning to `clear`.
- **FDE Discovery State Machine:** Accepts `discovery` (`DiscoveryBrief`) and admin-only `parentScopeId` / `sourceLeadId`. Enforces secret rejection (`400`), `intake → ready_for_review → confirmed`, `409 DISCOVERY_NOT_READY`, `409 DISCOVERY_LOCKED` (append-only `unknowns`/`assumptions`/`out_of_scope`), and `409 FDE_PHASE_GUARD` for `pilot`/`rollout`/`handover`. Key-presence-aware merges preserve omitted fields on partial updates while letting admins clear optional diagnosis fields; linked pilot scopes (`parent_scope_id`) preserve credited totals for non-admins and lock `convertedFromDiagnosis`/`auditFeeCreditApplied` metadata.

---

## 🔗 Related Architecture & Cross-References
- [Schema: client_scopes](Schema_client_scopes.md)
- [Schema: qa_revisions](Schema_qa_revisions.md)
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [UI: ProjectOwnershipPanel](UI_ProjectOwnershipPanel.md)
- [UI: ArchitectureCartDrawer](UI_ArchitectureCartDrawer.md)
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

