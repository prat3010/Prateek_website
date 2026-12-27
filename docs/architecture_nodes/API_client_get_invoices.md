---
id: API_client_get_invoices
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: critical
file_path: src/app/api/client/get-invoices/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-invoices/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-invoices/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_API_ENDPOINT.md
tags:
  - tier/4_api_gateway
  - security/bearer_jwt
  - domain/commerce
  - platform/website
invariants:
  - "Client email MUST be extracted from verified JWT session, NEVER accepted from request parameters."
  - "Order amounts MUST match exact pricing rules (50% milestone deposit) computed server-side."
  - "Payment signatures MUST be validated using crypto.timingSafeEqual HMAC-SHA256."
  - "Webhook events MUST be deduplicated via processed_webhooks unique event_id ledger."
  - "Invoice rows MUST be selected via explicit column whitelist (never select(*)) and omit internal client_id."
  - "Supabase failures MUST return 500 instead of a fake 200 empty list."
test_suites:
  - src/app/api/__tests__/razorpay.test.ts
  - src/app/api/__tests__/invoicing.test.ts
  - src/app/api/__tests__/m1-client-response-hardening.test.ts
downstream:
  - ../14_Razorpay_Payments_and_Invoicing
  - Route_dashboard
  - Schema_invoices
---

# API: `GET /api/client/get-invoices`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-invoices/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/get-invoices/route.ts)**

#api #financial #ledger #client

> **Authenticated Client Financial Ledger & Receipt Exporter.**

- **Endpoint:** `GET /api/client/get-invoices`
- **Path:** `src/app/api/client/get-invoices/route.ts`
- **Authentication:** Verified Supabase JWT session
- **Output:** List of payment history, timestamps, PDF receipts, and status.
- **Persistence:** Explicit `CLIENT_INVOICE_COLUMNS` whitelist (no `select('*')`, no internal `client_id`).
- **Failure Mode:** Supabase query failures return `500 { error }`; never a fake `200 { invoices: [] }`.

---

## 🔗 Related Architecture & Cross-References
- [14_Razorpay_Payments_and_Invoicing](../14_Razorpay_Payments_and_Invoicing.md)
- [Route: /dashboard](Route_dashboard.md)
- [Schema: invoices](Schema_invoices.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `CRITICAL` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Client email MUST be extracted from verified JWT session, NEVER accepted from request parameters.**
2. **Order amounts MUST match exact pricing rules (50% milestone deposit) computed server-side.**
3. **Payment signatures MUST be validated using crypto.timingSafeEqual HMAC-SHA256.**
4. **Webhook events MUST be deduplicated via processed_webhooks unique event_id ledger.**
5. **Invoice rows MUST be selected via explicit column whitelist (never select(*)) and omit internal client_id.**
6. **Supabase failures MUST return 500 instead of a fake 200 empty list.**

