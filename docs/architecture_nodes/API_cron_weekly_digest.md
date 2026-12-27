---
id: API_cron_weekly_digest
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/cron/weekly-digest/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/weekly-digest/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/weekly-digest/route.ts"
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
  - Schema_notification_preferences
  - Schema_project_events
  - API_notification_preferences
---

# API: `/api/cron/weekly-digest`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/weekly-digest/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/cron/weekly-digest/route.ts)**

#api #cron #notifications #async

> **Friday written digest: what shipped, what is next, and what needs a decision.**

- **Endpoint:** `GET` (Vercel Cron, Fridays 09:00 UTC via `vercel.json`)
- **Path:** `src/app/api/cron/weekly-digest/route.ts`
- **Authentication:** `Authorization: Bearer <CRON_SECRET>` header only (no `?secret=` query param, no shared `SYNC_API_KEY` fallback)
- **Eligibility:** settled deposit, client email present, scope not cancelled
- **Content:** last 7 days of visible build log entries per scope, stage-aware next step
- **Audit:** one `email_logs` row per client attempt, with `metadata.week_of`; already-sent recipients for the same `weekOf` are skipped before sending

---

## 🔗 Related Architecture & Cross-References
- Email sender: `src/lib/emailNotification.ts`
- [Schema: notification_preferences](Schema_notification_preferences.md)
- [Schema: project_events](Schema_project_events.md)
- [API: notification-preferences](API_notification_preferences.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

