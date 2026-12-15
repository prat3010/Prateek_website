---
id: API_files
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/files/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/files/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/files/route.ts"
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
  - ../archive/CLIENT_DASHBOARD_ROADMAP
  - Route_dashboard
  - Schema_project_files
  - Schema_client_scopes
  - Lib_sessionVerify
---

# API: `/api/files`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/files/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/files/route.ts)**

#api #files #client #storage

> **Session-gated project file registry backed by the private `project-files` Storage bucket.**

- **Endpoints:** `GET` (list + signed downloads), `POST` (mint signed upload URL), `PUT` (confirm upload metadata)
- **Path:** `src/app/api/files/route.ts`
- **Authentication:** verified Bearer token via `sessionVerify.ts`; role derived server-side
- **Limits:** 25 MB per file; images, PDFs, documents, spreadsheets, presentations, and ZIP archives
- **URL lifetime:** upload URLs from Supabase (default), download URLs 10 minutes
- **Notifications:** `PUT` confirmation dispatches non-blocking Resend alerts (`sendProjectFileUploadedNotification`) — admin alert on client uploads and `milestone_email`-gated client alert on admin deliverable uploads

---

## 🔗 Related Architecture & Cross-References
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)
- [Route: /dashboard](Route_dashboard.md)
- [Schema: project_files](Schema_project_files.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

