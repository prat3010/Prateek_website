---
id: UI_ClientWorkspaceDashboard
tier: 3_workspace_control
platform: Prateek_Website
status: production
auth_level: public
blast_radius: medium
file_path: src/
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/3_workspace_control
  - security/public
  - domain/workspace
  - platform/website
invariants:
  - "Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks."
  - "Component / handler MUST handle missing Supabase connections gracefully via local fallback."
test_suites:
  - src/lib/__tests__/data.test.ts
downstream:
  - ../archive/CLIENT_DASHBOARD_ROADMAP
  - Schema_client_scopes
  - Schema_invoices
  - Schema_qa_revisions
  - API_client_save_scope
  - API_client_qa_revisions
  - API_client_change_orders
  - API_client_copilot
---

# UI: `ClientWorkspaceDashboard.tsx`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/)**

#ui #frontend #dashboard #client #workspace

> **Client Command Center (`prateeq.in/dashboard`) with Quick Service Parity, Inline Change Order Settlement & Multi-Scope Copilot.**

- **Capabilities:** Supports Quick Service scope editing & Phase 2 Change Order deltas (`ScopeEditorModal`), inline `Pay Change Order` buttons (`ScopeCard`), settlement polling refresh (`waitForInvoicePayment`), multi-scope `ClientProjectCopilot` selection, external blocker pause banners (`blocker_status` on `ScopeCard`), unsigned quote expiry gating (`isQuoteExpired` badge + `/scoping` refresh link), post-launch `"Refer a Founder / Partner Commission"` card (`delivery_stage === 'live' && is_fully_paid`), Staging QA revision queue (`StagingPreviewModal`), and immediate async Resend alerts across files, build logs, milestone approvals, QA updates, invoices, and daily lifecycle checks.
- **Onboarding contract:** For productized scopes, `OnboardingChecklistWidget` always collects `dns_access` and `hosting_credentials`, emits `content_copy_source` (with a Week 1 Project Files option when no CMS is present), `legal_kyc_details` (for payment scopes), and `taste_references` (optional visual-reference input pre-filled from and mirrored to `inspiration_links`), renders every note as a plain text input, and shows the collaborator-first security rule. For FDE diagnostic scopes (`isFdeDiagnosticScope`), `generateOnboardingChecklist()` suppresses website/brand/kickoff items and emits a locked 100%-upfront `diagnostic_fee` (synced with payment flags), optional `gst_credentials`, and `discovery_access_<slug>` items for `requested`/`blocked` systems. Raw API keys, passwords, and connection strings are never requested or masked as if they were encrypted.
- **FDE Diagnostic Lifecycle:** When `discovery.mode === 'fde'`, `ScopeCard` renders `DiscoveryBriefPanel` (5-step `diagnosis → integration → pilot → rollout → handover` stepper, single primary timeline replacing the 4-stage `delivery_stage` bar, co-sign CTA, append-only unknowns/assumptions/out-of-scope, `.md` export).

---

## 🔗 Related Architecture & Cross-References
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [Schema: invoices](Schema_invoices.md)
- [Schema: qa_revisions](Schema_qa_revisions.md)
- [API: client/save-scope](API_client_save_scope.md)
- [API: client/qa-revisions](API_client_qa_revisions.md)
- [API: client/change-orders](API_client_change_orders.md)
- [API: client/copilot](API_client_copilot.md)
- [API: cron/lifecycle-checks](API_cron_lifecycle_checks.md)
- [UI: ProjectOwnershipPanel](UI_ProjectOwnershipPanel.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

