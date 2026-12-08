---
id: API_milestone_approvals
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/milestone-approvals/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/milestone-approvals/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/milestone-approvals/route.ts"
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
  - Schema_milestone_approvals
  - API_webhooks_razorpay
  - Lib_sessionVerify
---

# API: `/api/milestone-approvals`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/milestone-approvals/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/milestone-approvals/route.ts)**

#api #workspace #milestones #async

> **Explicit client sign-off for architecture, staging, and final handover milestones.**

- **Endpoints:** `GET` (list approvals), `POST` (owner approval)
- **Path:** `src/app/api/milestone-approvals/route.ts`
- **Authentication:** verified Bearer token
- **Approval payload:** checklist object of booleans, optional notes (2,000 chars)
- **Notifications:** `POST` sign-offs (`architecture`, `staging`, `final`) dispatch a non-blocking admin Resend alert (`sendAdminMilestoneApprovalNotification`)
- **Money boundary:** never changes payment flags; only the signed Razorpay webhook settles invoices

---

## 🔗 Related Architecture & Cross-References
- [Route: /dashboard](Route_dashboard.md)
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)
- [Schema: milestone_approvals](Schema_milestone_approvals.md)
- [API: webhooks/razorpay](API_webhooks_razorpay.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

