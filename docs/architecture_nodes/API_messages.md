---
id: API_messages
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: high
file_path: src/app/api/messages/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/messages/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/messages/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/client_communication
  - platform/website
invariants:
  - "Sender role and email MUST be derived from the verified Bearer token, never from request parameters."
  - "Clients MUST only read/write scopes where client_scopes.client_email matches the verified token email."
  - "GET ?all=true summaries MUST be restricted to admin emails."
  - "project_messages MUST NOT be readable by anon; RLS and grants mirror client ownership."
test_suites:
  - src/app/api/__tests__/messages.test.ts
downstream:
  - ../archive/CLIENT_DASHBOARD_ROADMAP
  - Route_dashboard
  - Schema_project_messages
  - Schema_client_scopes
  - Lib_sessionVerify
---

# API: `/api/messages`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/messages/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/messages/route.ts)**

#api #messages #client #async

> **Session-gated client ↔ operator project message thread anchored on a project scope.**

- **Endpoints:** `GET` (thread or admin summaries), `POST` (send), `PATCH` (read receipt)
- **Path:** `src/app/api/messages/route.ts`
- **Authentication:** verified Bearer token via `sessionVerify.ts`; role derived server-side
- **Limits:** plain text, 1–4000 characters. No attachments, reactions, realtime, or polling.
- **Notifications:** new messages trigger a Resend alert to the other party (`sendProjectMessageNotification`).

---

## 🔗 Related Architecture & Cross-References
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)
- [Route: /dashboard](Route_dashboard.md)
- [Schema: project_messages](Schema_project_messages.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Sender role and email MUST be derived from the verified Bearer token, never from request parameters.**
2. **Clients MUST only read/write scopes where client_scopes.client_email matches the verified token email.**
3. **GET ?all=true summaries MUST be restricted to admin emails.**
4. **project_messages MUST NOT be readable by anon; RLS and grants mirror client ownership.**

