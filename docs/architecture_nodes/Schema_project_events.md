---
id: Schema_project_events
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

# Schema: `project_events`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #workspace #build-log #async

> **Append-only build log feed that replaces status-update calls.**

## 📊 PostgreSQL Table Definition
```sql
CREATE TABLE IF NOT EXISTS project_events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL DEFAULT 'note'
        CHECK (event_type IN ('shipped', 'milestone', 'decision', 'blocker', 'note')),
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
    body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
    author_email TEXT NOT NULL,
    visible_to_client BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);
```

## 🔐 Access Rules
- RLS enabled; authenticated clients select only visible rows for scopes where `client_scopes.client_email` matches the JWT email.
- `service_role` manages all rows; `anon` has no access.
- Indexed by `(scope_id, created_at DESC)` for the feed query.

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **All column alterations MUST use non-destructive ADD COLUMN IF NOT EXISTS.**
2. **Row-Level Security (RLS) MUST be enabled with explicit tenant or email isolation policies.**
3. **Local JSON fallbacks MUST remain in 100% data contract synchronization with live tables.**

