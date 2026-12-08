---
id: API_events
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/events/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/events/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/events/route.ts"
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
  - Schema_project_events
  - Lib_sessionVerify
---

# API: `/api/events`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/events/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/events/route.ts)**

#api #workspace #build-log #async

> **Written build log feed for async projects: shipped work, decisions, blockers, and notes.**

- **Endpoints:** `GET` (list up to 50 entries for a scope), `POST` (admin-only entry)
- **Path:** `src/app/api/events/route.ts`
- **Authentication:** verified Bearer token; admin check via `isAdminEmail`
- **Client access:** owner-only, visible entries only
- **Event types:** `shipped`, `milestone`, `decision`, `blocker`, `note`
- **Notifications:** posting `visibleToClient: true` entries triggers an immediate non-blocking Resend alert (`sendClientBuildLogEventNotification`) when `milestone_email` is enabled in `notification_preferences`
- **Limits:** title 140 chars, body 4,000 chars

---

## 🔗 Related Architecture & Cross-References
- [Route: /dashboard](Route_dashboard.md)
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [Schema: project_events](Schema_project_events.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

