---
id: UI_ProjectOwnershipPanel
tier: 1_frontend
platform: Prateek_Website
status: production
auth_level: public
blast_radius: medium
file_path: src/components/ClientDashboard/ProjectOwnershipPanel.tsx
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/components/ClientDashboard/ProjectOwnershipPanel.tsx"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/components/ClientDashboard/ProjectOwnershipPanel.tsx"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/1_frontend
  - security/public
  - domain/ui
  - platform/website
invariants:
  - "Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks."
  - "Component / handler MUST handle missing Supabase connections gracefully via local fallback."
test_suites:
  - src/lib/__tests__/data.test.ts
downstream:
  - UI_ClientWorkspaceDashboard
  - API_client_save_scope
  - Schema_client_scopes
  - ../archive/CLIENT_DASHBOARD_ROADMAP
---

# UI: `ProjectOwnershipPanel.tsx` (Architecture, Ownership & Clean Exit)

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/components/ClientDashboard/ProjectOwnershipPanel.tsx)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/components/ClientDashboard/ProjectOwnershipPanel.tsx)**

#ui #frontend #dashboard #client #ownership #handover

> **Read-only client surface for developer architecture decisions, service ownership, and the clean-exit handover pack.**

- **Path:** `src/components/ClientDashboard/ProjectOwnershipPanel.tsx`, rendered inside `ScopeCard`.
- **Gating:** renders only after the scope is signed or the deposit is paid, so unsigned quotations never expose internal handover copy.
- **Architecture decisions:** renders `architecture_decisions` (layer, choice, rationale, `est_monthly_cost`) as read-only cards. Clients never edit these fields.
- **Service registry:** renders `service_registry` rows with `owner_email`, `plan_tier`, and an `access_status` badge (`client_owned`, `shared_collaborator`, `pending_transfer`).
- **Handover pack:** lists `handover_pack.env_var_names` as names only (never secret values), plus rotation notes, warranty end date, and a read-only go-live checklist. A client-side `.md` runbook export is generated from the same data with no network call.
- **Care retainer:** `ScopeCard` renders `handover_pack.care_log_summary` (last backup check, last dependency audit, uptime note) and links to the build log through `onNavigateTab('updates')`.
- **Authority:** display only. All writes flow through `POST /api/client/save-scope` from the admin ledger editor.

---

## 🔗 Related Architecture & Cross-References
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [API: client/save-scope](API_client_save_scope.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

