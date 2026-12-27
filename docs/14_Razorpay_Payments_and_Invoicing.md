# **14. Razorpay Payment Gateway, Promo Codes & Invoicing System**

## **Purpose**

This specification defines the architecture, endpoints, security safeguards, database schema, promo code engine, webhook settlement authority, and execution flows for the **Razorpay Payment Gateway & Invoicing Integration** in Prateek Sharma's portfolio website (`prateeq.in`).

The system enables clients to settle fixed-scope project milestones (`50/50` or `40/30/30`), change orders, maintenance/Retriever SaaS subscriptions, and Playground digital products via Razorpay, with **webhook-only ledger truth** and DB polling confirmation in `/dashboard`.

---

## **System Architecture Overview**

```text
                    ┌──────────────────────────────────────────┐
                    │              Client Browser              │
                    │     (/scoping Cart & /dashboard UI)      │
                    └──────┬─────────────────┬────────────┬────┘
                           │                 │            ▲
             1. Create     │   3. Verify     │            │ 4. Poll DB Truth
                Order      │      HMAC (202) │            │    (pollUntil: 3s / 90s)
                           ▼                 ▼            │
     ┌──────────────────────────┐    ┌──────────────────────────┐
     │ /api/client/             │    │ /api/client/             │
     │ create-razorpay-order    │    │ verify-razorpay-payment  │
     └─────────────┬────────────┘    └─────────────┬────────────┘
                   │                               │ (Verifies HMAC & ownership;
                   │ 2. POST /v1/orders            │  never marks rows paid)
                   ▼                               ▼
     ┌──────────────────────────┐    ┌──────────────────────────┐
     │   Razorpay API Gateway   │    │    Supabase Database     │
     │ (api.razorpay.com)       │    │  • invoices              │
     └─────────────┬────────────┘    │  • client_scopes         │
                   │                 │  • processed_webhooks    │
                   │ 5. Signed       │  • promo_codes           │
                   │    Webhook      │  • playground_orders     │
                   ▼                 └─────────────▲────────────┘
     ┌──────────────────────────┐                  │
     │ /api/webhooks/razorpay   ├──────────────────┘
     │ (Sole Paid Authority)    │ 6. Atomic Settlement +
     └──────────────────────────┘    Promo Counter RPC
```

**Core Invariant (No Optimistic Paid UI):** Client-side verification (`/api/client/verify-razorpay-payment`) validates the Razorpay HMAC signature and returns `202 Accepted` without mutating paid flags. The browser enters a pending confirmation state (`pollUntil` in [`src/lib/paymentPolling.ts`](../src/lib/paymentPolling.ts)) and polls `/api/client/get-scopes` or `/api/client/get-invoices` every 3 seconds for up to 90 seconds (with `AbortController` unmount cleanup and timeout state reset). Only the signed webhook mutates `invoices.payment_status = 'paid'` and `client_scopes` milestone flags.

---

## **API Routes & Responsibilities**

### 1. **Order Creation Endpoint**: [`POST /api/client/create-razorpay-order`](../src/app/api/client/create-razorpay-order/route.ts)

* **Authentication**: Requires valid Supabase session token via `Authorization: Bearer <token>` verified by [`getVerifiedSessionEmail`](../src/lib/sessionVerify.ts).
* **Anti-Price Tampering**: Order cost is derived strictly on the server from `client_scopes` (and active pricing catalog / locked scope totals + `pricing_drift_events` telemetry). Clients cannot supply a custom payment amount.
* **Milestone Structures**: Supports both `50/50` (50% deposit, 50% final balance) and `40/30/30` (40% deposit, 30% staging beta, 30% final balance) via `calculateMilestoneBreakdown`, plus change order and direct invoice settlement.
* **Currency & USD Fallback**: Supports native `USD` when international cards/currency are enabled, or converts `USD` to `INR` using `getSettlementFxRate()` from [`src/lib/pricing.ts`](../src/lib/pricing.ts) when `forceInr` is set. On `/dashboard`, [`ScopeCard.tsx`](../src/components/ClientDashboard/ScopeCard.tsx) also displays an honest `mailto:` fallback for USD clients requesting a native USD invoice or Wise/bank transfer (settled manually only after transfer verification).
* **GST Rules**: Applies 18% inclusive GST breakup only when `SELLER_CONFIG.gstin` is configured and currency is `INR`; otherwise `0%`. Place of supply is computed from the client's validated Indian `billing_state` (stored on `clients.billing_state` via `/api/client/save-scope`, the onboarding profile form, or the optional `billingState` checkout payload) and normalized against the canonical states/UTs (`src/lib/indianStates.ts`): Delhi (intra-state) produces CGST+SGST, any non-Delhi Indian state produces IGST only. Falls back to the seller's registered state only when no billing state is stored.
* **Invoice Record**: Inserts/reuses a `pending` invoice record in `invoices` (`INV-...`) linked to `razorpay_order_id`.

---

### 2. **Payment Verification Endpoint**: [`POST /api/client/verify-razorpay-payment`](../src/app/api/client/verify-razorpay-payment/route.ts)

* **Authentication**: Session-gated via JWT bearer token; verifies scope and invoice ownership by verified email.
* **Signature Verification**: Verifies Razorpay HMAC-SHA256 signature using `crypto.timingSafeEqual`:
  ```ts
  const expectedSignature = crypto
    .createHmac('sha256', KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expBuf = Buffer.from(expectedSignature, 'utf-8');
  const sigBuf = Buffer.from(razorpaySignature, 'utf-8');
  const isValid =
    expBuf.byteLength === sigBuf.byteLength &&
    crypto.timingSafeEqual(expBuf, sigBuf);
  ```
* **Response**: Returns `202 Accepted` on valid signature (or `409` if already recorded). Never sets `deposit_paid`, `beta_paid`, `balance_paid`, or `payment_status = 'paid'`.

---

### 3. **Idempotent Webhook Handler (Sole Paid Authority)**: [`POST /api/webhooks/razorpay`](../src/app/api/webhooks/razorpay/route.ts)

* **Raw Body HMAC Validation**: Verifies HTTP header `x-razorpay-signature` against raw request body using the dedicated `RAZORPAY_WEBHOOK_SECRET` only (missing secret returns `500`; there is no `RAZORPAY_KEY_SECRET` fallback).
* **Claim-and-Release Idempotency (`processed_webhooks`)**: Inserts `event_id` into `processed_webhooks` before mutating state. Duplicate deliveries return `200 { duplicate: true }`. If any settlement write fails mid-flight, `releaseEventClaim()` deletes the claim before returning `500` so Razorpay's retry can settle instead of being dropped as duplicate.
* **Handled Events**:
  1. `payment.captured`, `order.paid`, `invoice.paid`:
     - Settles Playground digital orders (`playground_orders` + `playground_licenses` + fulfillment email/GitHub invite).
     - Marks matching `invoices` rows `paid` with `paid_at` and `razorpay_payment_id`.
     - Advances `client_scopes` milestones via compare-and-set (`deposit_paid`, `beta_paid`, `balance_paid`, `is_fully_paid`, `delivery_stage`, `sow_hash`) and change orders (`scope_change_orders`). Only the CAS-winning transition provisions the Retriever tenant, indexes SOW markdown, redeems promos, and sends receipt/settlement emails.
     - Calls the `service_role`-only `increment_promo_code_usage` RPC when `scope.metadata.promoCode.code` is present.
     - Sends Resend payment receipt & admin alert emails.
  2. `refund.created`, `refund.processed`, `payment.refunded`: Idempotently marks the matched invoice `refunded` (CAS `paid -> refunded`), reverses the settled scope milestone, revokes the Retriever engine tenant/key entitlement, or marks a Playground order refunded and its license inactive.
  3. `subscription.charged`, `subscription.activated`, `subscription.halted`, `subscription.cancelled`: Updates `rag_subscriptions`, `rag_tenants.plan_tier`, and Care Plan maintenance status. Renewals of an already-active matching subscription reuse the stored workspace key without re-provisioning the engine tenant or re-upserting credential rows.

---

### 4. **Promo Code Engine**: [`src/lib/promo.ts`](../src/lib/promo.ts), [`/api/scoping/validate-promo`](../src/app/api/scoping/validate-promo/route.ts), [`/api/admin/promo-codes`](../src/app/api/admin/promo-codes/route.ts)

* **Admin Management (`/admin` → Promo Codes tab)**: [`PromoCodesTab.tsx`](../src/components/admin/PromoCodesTab.tsx) lets admins list, create (`POST`), edit (`PATCH`), and soft-activate/deactivate codes via bearer-authenticated `/api/admin/promo-codes`. Hard delete is intentionally omitted so `used_count` redemption history stays intact (`maxUses` cannot be lowered below `used_count`).
* **Server-Side Validation (`validatePromoCodeServer`)**: Checks `promo_codes` in Supabase (bundled fallback is disabled in `production`) for `is_active`, `expires_at`, `used_count < max_uses`, and currency compatibility (`ALL`, `INR`, `USD`).
* **Anti-Tampering Flow**:
  1. Client applies code in `/scoping` ([`ArchitectureCartDrawer.tsx`](../src/components/Intake/ArchitectureCartDrawer.tsx)) or `/dashboard` ([`ScopeEditorModal.tsx`](../src/components/ClientDashboard/ScopeEditorModal.tsx)) → previewed via `POST /api/scoping/validate-promo`.
  2. On [`POST /api/client/save-scope`](../src/app/api/client/save-scope/route.ts), the server computes gross subtotal from the active pricing catalog, re-runs `validatePromoCodeServer()`, and saves the authoritative discounted total + `metadata.promoCode`.
  3. Only when `/api/webhooks/razorpay` settles a verified deposit does `increment_promo_code_usage` increment `promo_codes.used_count` by 1.

---

### 5. **Invoice Creation Endpoint**: [`POST /api/client/create-razorpay-invoice`](../src/app/api/client/create-razorpay-invoice/route.ts)

* **Authentication**: Requires valid session token via `Authorization: Bearer <token>`.
* **GST & Tax Rules**: Validates and normalizes the Indian billing state / place of supply (`billing_address.state` / `place_of_supply`) before calculating totals, persisting the validated `billing_state` to the matching `clients` profile when present. Intra-state (Delhi) produces CGST 9% + SGST 9%; non-Delhi Indian states produce IGST 18% only (SAC `998314`), when `SELLER_CONFIG.gstin` is configured; international currencies reset tax to 0%. Invalid Indian states return `400`.
* **Atomic Ledger Reservation & Razorpay Invoices API Sync**: Reserves the local `issued` invoice row first using `crypto.randomUUID()` and an FY-scoped number, retrying on `23505` unique conflicts and failing `500` loudly if persistence fails. Supports hosted invoice creation with `email_notify: 0`, embeds `notes.invoice_id`/`notes.invoice_number` for webhook matching, sends tax-inclusive per-unit line amounts reconciled to local `grand_total`, then records `razorpay_invoice_id`/`payment_url` and dispatches the branded Resend email (`sendClientInvoiceIssuedNotification`).
* **Client Settlement Sync & Change Orders**: Payable Change Order invoices surface an inline `Pay Change Order` button inside [`ScopeCard.tsx`](../src/components/ClientDashboard/ScopeCard.tsx), and `waitForInvoicePayment` in [`dashboard/page.tsx`](../src/app/dashboard/page.tsx) refreshes both active scopes and Change Orders once webhook confirmation arrives. Additionally, `/api/cron/lifecycle-checks` (`0 10 * * *` via `vercel.json`) sends overdue invoice reminders deduplicated via `email_logs`.

---

### 6. **Invoice Retrieval Endpoint**: [`GET /api/client/get-invoices`](../src/app/api/client/get-invoices/route.ts)

* **Authentication**: Session-gated via JWT bearer token.
* **Scope Isolation**: Returns invoices belonging strictly to the verified client email (`customer_email`), plus invoices for scopes where the verified caller holds a collaborator seat.
* **Field & Failure Contract**: Selects an explicit invoice column whitelist (no `select('*')`, no internal `client_id`); Supabase query failures return `500 { error }` rather than a misleading `200 { invoices: [] }`.

---

### 7. **Subscription Creation Endpoint**: [`POST /api/client/create-razorpay-subscription`](../src/app/api/client/create-razorpay-subscription/route.ts)

* **Authentication**: Requires valid Supabase session token in production (verified via `getVerifiedSessionUser` / `getVerifiedSessionEmail`).
* **Plan Support**: Resolves Retriever SaaS tiers (`starter`, `pro`, `business`) and Care Plan retainers (`care_*`) via `resolveOrCreateRazorpayPlanId` (`src/lib/subscriptionPlans.ts`), then creates the subscription on `https://api.razorpay.com/v1/subscriptions`. Fails explicitly (`500`) if Razorpay credentials are absent (no simulated mock fallback).

---

### 8. **Subscription Verification Endpoint**: [`POST /api/client/verify-razorpay-subscription`](../src/app/api/client/verify-razorpay-subscription/route.ts)

* **Authentication**: Session-gated via JWT bearer token.
* **Subscription Signature Verification**: Verifies `HMAC-SHA256(KEY_SECRET, "${razorpayPaymentId}|${razorpaySubscriptionId}")` using `crypto.timingSafeEqual`, updates `rag_tenants.plan_tier` / `rag_subscriptions` (or Care Plan scope state), syncs quota with the Retriever engine, and sends confirmation notifications.

---

## **Database Schema ([`supabase_schema.sql`](../supabase_schema.sql))**

### **`invoices` Table**

```sql
CREATE TABLE IF NOT EXISTS invoices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  scope_id UUID REFERENCES client_scopes(id) ON DELETE CASCADE,
  client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
  customer_name TEXT,
  customer_email TEXT,
  customer_phone TEXT,
  customer_gstin TEXT,
  billing_address JSONB,
  shipping_address JSONB,
  place_of_supply TEXT,
  is_gst BOOLEAN DEFAULT false,
  line_items JSONB,
  tax_breakup JSONB,
  milestone_name TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('draft', 'pending', 'issued', 'paid', 'cancelled', 'refunded', 'expired')),
  razorpay_order_id TEXT DEFAULT '',
  razorpay_payment_id TEXT DEFAULT '',
  razorpay_invoice_id TEXT DEFAULT '',
  payment_url TEXT DEFAULT '',
  issue_date TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  expiry_date TIMESTAMPTZ,
  customer_notes TEXT,
  terms_and_conditions TEXT,
  allow_partial BOOLEAN DEFAULT false,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

### **`processed_webhooks` Table**

```sql
CREATE TABLE IF NOT EXISTS processed_webhooks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

### **`promo_codes` & `promo_redemptions` Tables**

```sql
CREATE TABLE IF NOT EXISTS promo_codes (
  code VARCHAR(50) PRIMARY KEY CHECK (code = UPPER(TRIM(code)) AND code ~ '^[A-Z0-9_-]{3,50}$'),
  discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percentage', 'fixed', 'fixed_price')),
  discount_value NUMERIC NOT NULL CHECK (discount_value > 0),
  currency VARCHAR(10) DEFAULT 'ALL' CHECK (currency IN ('ALL', 'INR', 'USD')),
  max_uses INTEGER DEFAULT NULL CHECK (max_uses IS NULL OR max_uses >= 1),
  used_count INTEGER DEFAULT 0 CHECK (used_count >= 0),
  is_active BOOLEAN DEFAULT TRUE,
  expires_at TIMESTAMPTZ DEFAULT NULL,
  partner_id VARCHAR(100) DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (discount_type <> 'percentage' OR discount_value <= 100),
  CHECK (discount_type NOT IN ('fixed', 'fixed_price') OR currency IN ('INR', 'USD'))
);
```

- `redeem_promo_code(...)` (`SECURITY DEFINER`, `service_role` only, alongside legacy `increment_promo_code_usage(p_code TEXT)`) atomically increments `used_count` while inserting an idempotent `promo_redemptions` audit record (`source IN ('webhook', 'admin', 'playground', 'zero_cost')`).
- `POST /api/client/create-razorpay-order` re-validates `metadata.promoCode` live (`409 PROMO_NO_LONGER_VALID` on expired/deactivated/exhausted codes) and handles authenticated `₹0` zero-cost milestone settlement when a valid `100%` or zero-balance promo clears the payable amount.

---

## **Security & Compliance Controls**

1. **Row-Level Security (RLS) & Grants**:
   - Clients can `SELECT` only their own `invoices` rows (`client_email` / JWT email); writes to `invoices`, `processed_webhooks`, and `promo_codes` are restricted to server routes using `SUPABASE_SERVICE_ROLE_KEY`.
   - `promo_codes` has zero public/client `SELECT` policies so unpublished/partner codes cannot be enumerated from the browser.
2. **Content Security Policy (CSP)**:
   - `next.config.ts` permits `https://checkout.razorpay.com`, `https://api.razorpay.com`, `https://lumberjack.razorpay.com`, and `https://rzp.io` across `script-src`, `style-src`, `img-src`, `connect-src`, and `frame-src`.
3. **Environment Variables**:
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID` (public key for Checkout modal).
   - `RAZORPAY_KEY_SECRET` (server-only key for Razorpay REST API + payment/subscription HMAC).
   - `RAZORPAY_WEBHOOK_SECRET` (server-only secret for `x-razorpay-signature` verification).
   - `USD_TO_INR_RATE` (optional settlement FX override used by `getSettlementFxRate()`).

---

## **Automated Testing**

Payment, webhook, promo, and polling tests are maintained across:
- [`src/app/api/__tests__/razorpay.test.ts`](../src/app/api/__tests__/razorpay.test.ts) — order creation, signature verification `202` response, and auth/ownership checks.
- [`src/app/api/__tests__/razorpay-webhook.test.ts`](../src/app/api/__tests__/razorpay-webhook.test.ts) — signature rejection, idempotent replay, and `processed_webhooks` claim release on settlement failure.
- [`src/app/api/__tests__/validate-promo.test.ts`](../src/app/api/__tests__/validate-promo.test.ts) & [`src/app/api/__tests__/admin-promo-codes.test.ts`](../src/app/api/__tests__/admin-promo-codes.test.ts) — promo code validation rules, production fallback guard, and admin CRUD.
- [`src/app/api/__tests__/client-change-orders.test.ts`](../src/app/api/__tests__/client-change-orders.test.ts) — change order invoicing and checkout flows.
- [`src/lib/__tests__/paymentPolling.test.ts`](../src/lib/__tests__/paymentPolling.test.ts) & [`src/app/dashboard/__tests__/payment-polling.test.tsx`](../src/app/dashboard/__tests__/payment-polling.test.tsx) — 90s polling timeout recovery, unmount cancellation, and UI state updates.

---

## **Related Architecture & Cross-References**

- [50% Scope Deposit Escrow & CPQ Math](25_SOTA_Scoping_Engine_PRD.md)
- [Client Workspace Invoice Ledger](09_Section_Specifications/13_Client_Workspace_Dashboard.md)
- [HMAC Signature Verification & Webhooks](16_Security_and_Privacy.md)
- [RAG SaaS Subscriptions Billing](24_RAG_App_Studio_PRD.md)
- [Payment Milestones (M64, M67)](archive/UNIFIED_MASTER_ROADMAP.md)
- [Architecture Node: Create Order API](architecture_nodes/API_client_create_razorpay_order.md)
- [Architecture Node: Verify Payment API](architecture_nodes/API_client_verify_razorpay_payment.md)
- [Architecture Node: Invoices Schema](architecture_nodes/Schema_invoices.md)