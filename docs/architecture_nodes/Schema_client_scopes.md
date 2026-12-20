---
id: Schema_client_scopes
tier: 8_persistence
platform: Prateek_Website
status: production
auth_level: public
blast_radius: high
file_path: supabase_schema.sql
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql"
runbook: docs/runbooks/RUNBOOK_DATABASE_MIGRATION.md
tags:
  - tier/8_persistence
  - security/public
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
  - API_client_save_scope
  - API_client_get_scopes
  - API_client_qa_revisions
  - Schema_qa_revisions
  - API_client_create_razorpay_order
  - UI_ArchitectureCartDrawer
  - UI_ClientWorkspaceDashboard
---

# Schema: `client_scopes`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #persistence #scoping #ownership #phase_g

> **Primary Storage Entity for Scoping Wizard Drafts, Confirmed Packages, SOW Configurations, Ownership Proof & Handover Packs.**

## 📊 PostgreSQL Table Definition
```sql
CREATE TABLE IF NOT EXISTS client_scopes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope_code TEXT UNIQUE NOT NULL,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    client_email TEXT NOT NULL,
    company_name TEXT NOT NULL,
    base_engine TEXT DEFAULT 'Full-Stack Web Engine',
    features JSONB NOT NULL DEFAULT '[]',
    brand_asset TEXT DEFAULT 'Standard',
    maintenance_plan TEXT DEFAULT 'Self-Managed (30-Day Warranty)',
    total_cost_inr NUMERIC DEFAULT 0,
    total_cost_usd NUMERIC DEFAULT 0,
    currency TEXT DEFAULT 'INR',
    status TEXT DEFAULT 'Draft Proposal',
    delivery_stage TEXT DEFAULT 'architecture',
    deposit_paid BOOLEAN DEFAULT false,
    signed_at TIMESTAMPTZ,
    signed_by_email TEXT DEFAULT '',
    onboarding_checklist JSONB DEFAULT '{}',
    sow_hash TEXT DEFAULT '',
    maintenance_subscription_id TEXT DEFAULT '',
    maintenance_status TEXT DEFAULT 'inactive',
    maintenance_current_period_end TIMESTAMPTZ,
    architecture_decisions JSONB NOT NULL DEFAULT '[]',
    service_registry JSONB NOT NULL DEFAULT '[]',
    handover_pack JSONB NOT NULL DEFAULT '{}',
    valid_until TIMESTAMPTZ,
    blocker_status JSONB NOT NULL DEFAULT '{"state": "clear"}',
    discovery JSONB NOT NULL DEFAULT '{}',
    parent_scope_id UUID NULL REFERENCES client_scopes(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

- `architecture_decisions` / `service_registry` / `handover_pack` / `blocker_status` are typed JSONB contracts mirrored in `src/lib/clientOrder.ts`.
- `handover_pack.env_var_names` is the **only** environment-variable store; names only, never secret values.
- `blocker_status` is the authoritative SLA-pause banner state; `project_events.event_type = 'blocker'` remains the narrative build log.
- `valid_until` is enforced only for unsigned, un-deposited quotations via the canonical `isQuoteExpired(scope)` helper.
- `discovery` (`DiscoveryBrief`) and `parent_scope_id` (partial index `idx_client_scopes_parent_scope_id`) power the problem-first Diagnose → Pilot → Expand track (`mode: 'fde'`). Empty `{}` means productized.
- Deleting a `clients` profile must leave the scope intact (`client_id` becomes `NULL`), never cascade-delete a project.

---

## 🔗 Related Architecture & Cross-References
- [25_SOTA_Scoping_Engine_PRD](../25_SOTA_Scoping_Engine_PRD.md)
- [API: client/save-scope](API_client_save_scope.md)
- [API: client/get-scopes](API_client_get_scopes.md)
- [API: client/qa-revisions](API_client_qa_revisions.md)
- [Schema: qa_revisions](Schema_qa_revisions.md)
- [API: client/create-razorpay-order](API_client_create_razorpay_order.md)
- [UI: ArchitectureCartDrawer](UI_ArchitectureCartDrawer.md)
- [UI: ClientWorkspaceDashboard](UI_ClientWorkspaceDashboard.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **All column alterations MUST use non-destructive ADD COLUMN IF NOT EXISTS.**
2. **Row-Level Security (RLS) MUST be enabled with explicit tenant or email isolation policies.**
3. **Local JSON fallbacks MUST remain in 100% data contract synchronization with live tables.**

