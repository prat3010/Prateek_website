---
id: API_notification_preferences
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/notification-preferences/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/notification-preferences/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/notification-preferences/route.ts"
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
  - Route_dashboard
  - UI_ClientWorkspaceDashboard
  - Schema_notification_preferences
  - API_cron_weekly_digest
---

# API: `/api/notification-preferences`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/notification-preferences/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/notification-preferences/route.ts)**

#api #workspace #notifications #async

> **Per-client email notification toggles for project messages, milestone changes, and the Friday digest.**

- **Endpoints:** `GET` (read effective preferences), `PUT` (partial update)
- **Path:** `src/app/api/notification-preferences/route.ts`
- **Authentication:** verified Bearer token
- **Defaults:** `message_email`, `milestone_email`, `digest_email` all `true`
- **Storage:** `notification_preferences` is service-role only; browser never queries it directly

---

## 🔗 Related Architecture & Cross-References
- [Route: /dashboard](Route_dashboard.md)
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [Schema: notification_preferences](Schema_notification_preferences.md)
- [API: cron/weekly-digest](API_cron_weekly_digest.md)
- Preference helper: `src/lib/notificationPreferences.ts`

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

