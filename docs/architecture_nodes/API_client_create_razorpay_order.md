---
id: API_client_create_razorpay_order
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: critical
file_path: src/app/api/client/create-razorpay-order/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/create-razorpay-order/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/create-razorpay-order/route.ts"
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
test_suites:
  - src/app/api/__tests__/razorpay.test.ts
  - src/app/api/__tests__/invoicing.test.ts
downstream:
  - ../14_Razorpay_Payments_and_Invoicing
  - Schema_invoices
  - Schema_client_scopes
  - Schema_promo_codes
  - UI_PreDepositBridge
---

# API: `POST /api/client/create-razorpay-order`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/create-razorpay-order/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/client/create-razorpay-order/route.ts)**

#api #payments #razorpay #escrow

> **Server-Side SSoT 50% Milestone Deposit Order Generation.**

- **Endpoint:** `POST /api/client/create-razorpay-order`
- **Security:** Verified Supabase Session Token (`sessionVerify.ts`)
- **Calculation:** Recomputes package total from `intakeQuestionnaireDefaults.json` + bundle tier (preserving stored totals on locked scopes and linked pilot scopes with `parent_scope_id`), rejects expired unsigned/un-deposited quotes via `isQuoteExpired()` (`410 QUOTE_EXPIRED`, signed-but-unpaid scopes ignore expiry), live re-validates unpaid stored `metadata.promoCode` (`409 PROMO_NO_LONGER_VALID` on deactivated/expired/exhausted codes), applies `percentage` / `fixed` / `fixed_price` promo adjustments, and calculates exact 50/50 or 40/30/30 milestone deposit amount. For FDE diagnostic scopes (`isFdeDiagnosticScope`), bills a single 100% upfront fee (`invSuffix = '100'`, line item `Problem Diagnosis Fee (100%)`, pending-invoice match `'%diagnosis%'`) and rejects `beta`/`balance` milestones (`400`).
- **Zero-Cost Settlement:** When a verified promo reduces the payable milestone to zero and SOW is signed, settles idempotently (`zeroCostSettled: true`), writes a zero-amount paid invoice, and calls `redeem_promo_code(..., source: 'zero_cost')`.
- **Output:** `{ orderId, amount, currency, keyId, clientScopeId }` or `{ zeroCostSettled: true, invoiceNumber, scopeCode, currency, amount: 0 }`

---

## 🔗 Related Architecture & Cross-References
- [14_Razorpay_Payments_and_Invoicing](../14_Razorpay_Payments_and_Invoicing.md)
- [Schema: invoices](Schema_invoices.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [Schema: promo_codes](Schema_promo_codes.md)
- [UI: PreDepositBridge](UI_PreDepositBridge.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `CRITICAL` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_API_ENDPOINT](../runbooks/RUNBOOK_NEW_API_ENDPOINT.md)

1. **Client email MUST be extracted from verified JWT session, NEVER accepted from request parameters.**
2. **Order amounts MUST match exact pricing rules (50% milestone deposit) computed server-side.**
3. **Payment signatures MUST be validated using crypto.timingSafeEqual HMAC-SHA256.**
4. **Webhook events MUST be deduplicated via processed_webhooks unique event_id ledger.**

