---
id: Schema_promo_codes
tier: 8_persistence
platform: Prateek_Website
status: production
auth_level: service_role
blast_radius: high
file_path: supabase_schema.sql
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql"
runbook: docs/runbooks/RUNBOOK_DATABASE_MIGRATION.md
tags:
  - tier/8_persistence
  - security/service_role
  - domain/database
  - platform/website
invariants:
  - "All column alterations MUST use non-destructive ADD COLUMN IF NOT EXISTS."
  - "Row-Level Security (RLS) MUST be enabled with explicit tenant or email isolation policies."
  - "Local JSON fallbacks MUST remain in 100% data contract synchronization with live tables."
test_suites:
  - scripts/audit_contracts.py
  - scripts/audit_db.py
downstream:
  - ../25_SOTA_Scoping_Engine_PRD
  - API_scoping_validate_promo
  - API_admin_promo_codes
  - API_client_create_razorpay_order
  - API_webhooks_razorpay
  - UI_ArchitectureCartDrawer
---

# Schema: `promo_codes` & `promo_redemptions`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #ecommerce #cpq #marketing #promo

> **Service-role-protected promotional discount, fixed-price override, and atomic redemption ledger.**

## 📊 PostgreSQL Table Definitions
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

CREATE TABLE IF NOT EXISTS promo_redemptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  promo_code TEXT NOT NULL,
  scope_id UUID REFERENCES client_scopes(id) ON DELETE SET NULL,
  scope_code TEXT,
  client_email TEXT,
  playground_order_id UUID REFERENCES playground_orders(id) ON DELETE SET NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  discount_amount_inr NUMERIC NOT NULL DEFAULT 0,
  discount_amount_usd NUMERIC NOT NULL DEFAULT 0,
  commission_amount NUMERIC NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('webhook', 'admin', 'playground', 'zero_cost')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);
```

- **RPC:** `public.redeem_promo_code(...)` (`SECURITY DEFINER SET search_path = ''`, granted strictly to `service_role`) atomically increments `used_count` under `used_count < max_uses` and writes an idempotent `promo_redemptions` row enforced by partial unique indexes on `scope_id` and `playground_order_id`.
- **Lead Tracking:** `intake_leads.promo_code` captures unauthenticated draft promo codes for `/admin` leads visibility.

---

## 🔗 Related Architecture & Cross-References
- [25_SOTA_Scoping_Engine_PRD](../25_SOTA_Scoping_Engine_PRD.md)
- [API: scoping/validate-promo](API_scoping_validate_promo.md)
- [API: admin/promo-codes](API_admin_promo_codes.md)
- [API: client/create-razorpay-order](API_client_create_razorpay_order.md)
- [API: webhooks/razorpay](API_webhooks_razorpay.md)
- [UI: ArchitectureCartDrawer](UI_ArchitectureCartDrawer.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **All column alterations MUST use non-destructive ADD COLUMN IF NOT EXISTS.**
2. **Row-Level Security (RLS) MUST be enabled with explicit tenant or email isolation policies.**
3. **Local JSON fallbacks MUST remain in 100% data contract synchronization with live tables.**

