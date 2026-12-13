---
id: Lib_onboardingChecklist
tier: 5_domain_providers
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/lib/onboardingChecklist.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/lib/onboardingChecklist.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/lib/onboardingChecklist.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/5_domain_providers
  - security/bearer_jwt
  - domain/domain_lib
  - platform/website
invariants:
  - "dns_access and hosting_credentials MUST be emitted for every project scope; hosting-ownership intent is never re-asked."
  - "Credential items MUST ask for collaborator invites or 1Password/Doppler links; raw API keys, passwords, and connection strings are never requested."
  - "project_deliverables.environment_variables is never returned to clients; handover_pack.env_var_names is the only names-only store."
  - "Mandatory ownership items intentionally lower legacy readiness; do not special-case previously complete rows."
test_suites:
  - src/lib/__tests__/onboardingChecklist.test.ts
  - src/components/ClientDashboard/__tests__/OnboardingChecklistWidget.test.tsx
downstream:
  - UI_ClientWorkspaceDashboard
  - API_client_get_scopes
  - Schema_client_scopes
  - Tool_Synchronizer
---

# Lib: `onboardingChecklist.ts` (Async Client Readiness Contract)

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/lib/onboardingChecklist.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/lib/onboardingChecklist.ts)**

#lib #onboarding #ownership #zero_secret #async

> **Generates the async-first client readiness checklist and computes mandatory non-payment completion.**

- **Path:** `src/lib/onboardingChecklist.ts`
- **Exports:** `generateOnboardingChecklist(scope)`, `isChecklistItemCompleted(itemId, checklist)`, `isOnboardingChecklistComplete(scope)`, `calcOnboardingReadiness(scope)`.
- **Always-on ownership items:** `dns_access` (domain purchase/registrar details) and `hosting_credentials` (service ownership email and collaborator access) are emitted for every project scope, regardless of base engine.
- **Taste & visual references:** `taste_references` (optional, `design`) is the single visual-reference checklist item; `OnboardingChecklistWidget` falls back to `scope.inspiration_links` when `taste_references_note` is empty and mirrors edits back to `inspiration_links` without duplicating the question across `brand_palette` or `async_kickoff_brief`.
- **Collaborator-first credentials:** `ai_credentials`, `payment_credentials`, `oauth_credentials`, and `legacy_migration_data` collect invites, secure links, or Project Files uploads. They never request raw keys, passwords, or database connection strings.
- **Completion:** only mandatory **non-payment** items drive `isOnboardingChecklistComplete`; financial milestones remain webhook-controlled.

---

## 🔗 Related Architecture & Cross-References
- [UI: Client Workspace Dashboard](UI_ClientWorkspaceDashboard.md)
- [API: client/get-scopes](API_client_get_scopes.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [Tool: Synchronizer](Tool_Synchronizer.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **dns_access and hosting_credentials MUST be emitted for every project scope; hosting-ownership intent is never re-asked.**
2. **Credential items MUST ask for collaborator invites or 1Password/Doppler links; raw API keys, passwords, and connection strings are never requested.**
3. **project_deliverables.environment_variables is never returned to clients; handover_pack.env_var_names is the only names-only store.**
4. **Mandatory ownership items intentionally lower legacy readiness; do not special-case previously complete rows.**

