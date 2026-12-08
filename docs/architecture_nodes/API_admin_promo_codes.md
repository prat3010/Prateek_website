---
id: API_admin_promo_codes
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: medium
file_path: src/app/api/admin/promo-codes/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/promo-codes/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/promo-codes/route.ts"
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
  - Route_admin
  - UI_AdminPortal
  - Schema_promo_codes
  - API_scoping_validate_promo
  - Lib_sessionVerify
---

# API: `/api/admin/promo-codes`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/promo-codes/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/admin/promo-codes/route.ts)**

#api #admin #promo #commerce

> **Admin-only promo-code manager so codes can be created and retired without SQL.**

- **Endpoints:** `GET` (list codes & recent `promo_redemptions`), `POST` (create), `PATCH` (edit / activate / deactivate)
- **Path:** `src/app/api/admin/promo-codes/route.ts`
- **Authentication:** verified Bearer token + `isAdminEmail`; writes use the service role
- **Rules:** `percentage` (`ALL | INR | USD`, `<= 100%`), `fixed` (`INR | USD` discount off), or `fixed_price` (`INR | USD` fixed payable total override, e.g. `₹5` live test), optional `max_uses` and `expires_at`, server-side validation
- **Deletion:** none; deactivate instead to preserve redemption history
- **Usage counting:** atomic `redeem_promo_code()` RPC triggered on deposit CAS transition (`webhooks/razorpay`), authenticated zero-cost settlement (`create-razorpay-order`), admin manual settlement (`save-scope`), and Playground order settlement (`playgroundCommerce.ts`)

---

## 🔗 Related Architecture & Cross-References
- [Route: /admin](Route_admin.md)
- [UI: AdminPortal](UI_AdminPortal.md)
- [Schema: promo_codes](Schema_promo_codes.md)
- [API: scoping/validate-promo](API_scoping_validate_promo.md)
- [Lib: sessionVerify.ts](Lib_sessionVerify.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `MEDIUM` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Interactive modals inside ScrollSection MUST use <Portal> to escape CSS containing blocks.**
2. **Component / handler MUST handle missing Supabase connections gracefully via local fallback.**

