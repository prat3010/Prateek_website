---
id: Schema_milestone_approvals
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
---

# Schema: `milestone_approvals`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #workspace #milestones #async

> **Client sign-off audit trail for architecture, staging, and final handover.**

## 📊 PostgreSQL Table Definition
```sql
CREATE TABLE IF NOT EXISTS milestone_approvals (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
    milestone_key TEXT NOT NULL
        CHECK (milestone_key IN ('architecture', 'staging', 'final')),
    delivery_stage TEXT NOT NULL DEFAULT '',
    checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
    approved_by_email TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
    approved_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE (scope_id, milestone_key)
);
```

## 🔐 Access Rules
- RLS enabled; clients select only approvals belonging to their own scopes.
- `service_role` performs writes after the API verifies scope ownership and stage readiness.
- Payment state lives in `client_scopes` and `invoices`; this table never updates them.

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **All column alterations MUST use non-destructive ADD COLUMN IF NOT EXISTS.**
2. **Row-Level Security (RLS) MUST be enabled with explicit tenant or email isolation policies.**
3. **Local JSON fallbacks MUST remain in 100% data contract synchronization with live tables.**

