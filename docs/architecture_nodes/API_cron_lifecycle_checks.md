---
id: API_cron_lifecycle_checks
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/cron/lifecycle-checks/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/lifecycle-checks/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/lifecycle-checks/route.ts"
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
  - UI_ClientWorkspaceDashboard
  - API_cron_weekly_digest
  - Schema_invoices
  - Schema_rag_tenants
---

# API: `GET/POST /api/cron/lifecycle-checks`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/lifecycle-checks/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/lifecycle-checks/route.ts)**

#api #cron #notifications #lifecycle #automation

> **Scheduled Daily Audit & Automated Lifecycle Notification Dispatcher.**

- **Endpoints:** `GET`, `POST`
- **Path:** `src/app/api/cron/lifecycle-checks/route.ts`
- **Schedule:** Daily at `10:00 UTC` via `vercel.json` (`0 10 * * *`)
- **Authentication:** `Authorization: Bearer <CRON_SECRET>` header only (no query-string secret, no `SYNC_API_KEY` fallback) validated via `timingSafeCompare` (`service_role` DB queries)
- **Function:** Audits unpaid overdue invoices and expiring/expired 7-day RAG SaaS trials, dispatches Resend alerts (`sendOverdueInvoiceReminderNotification`, `sendTrialExpiryReminderNotification`, `sendAdminLifecycleSummaryNotification`), and deduplicates repeat alerts via `email_logs` (overdue/expiring by recent `sent` log; expired trials by `metadata.tenant_id + metadata.trial_end` so each trial end is reminded once).

---

## 🔗 Related Architecture & Cross-References
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [API: cron/weekly-digest](API_cron_weekly_digest.md)
- [Schema: invoices](Schema_invoices.md)
- [Schema: rag_tenants](Schema_rag_tenants.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

