---
id: Schema_qa_revisions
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
  - "qa_revisions.scope_id MUST reference client_scopes(id) with ON DELETE CASCADE."
  - "Clients may SELECT only rows whose scope belongs to their normalized JWT email; direct writes are not granted."
  - "round_number is server-computed; admin_note/reported_by_email/scope_id are never client-writable."
  - "anon and authenticated privileges are revoked before granting SELECT to authenticated only; service_role manages writes."
test_suites:
  - src/app/api/__tests__/qa-revisions.test.ts
  - scripts/audit_db.py
downstream:
  - API_client_qa_revisions
  - Schema_client_scopes
  - ../archive/CLIENT_DASHBOARD_ROADMAP
---

# Schema: `qa_revisions`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #persistence #qa #staging

> **Normalized Staging QA / Revision Queue with Client-Ownership SELECT RLS.**

## 📊 PostgreSQL Table Definition
```sql
CREATE TABLE IF NOT EXISTS public.qa_revisions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES public.client_scopes(id) ON DELETE CASCADE,
  reported_by_email TEXT NOT NULL,
  area TEXT NOT NULL CHECK (char_length(area) BETWEEN 1 AND 120),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 1 AND 2000),
  reference_url TEXT NOT NULL DEFAULT '' CHECK (char_length(reference_url) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'fixed', 'verified')),
  round_number INTEGER NOT NULL DEFAULT 1 CHECK (round_number >= 1),
  admin_note TEXT NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 1000),
  client_note TEXT NOT NULL DEFAULT '' CHECK (char_length(client_note) <= 1000),
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_qa_revisions_scope_created
  ON public.qa_revisions (scope_id, created_at DESC);
```

- **RLS:** enabled. Clients may `SELECT` only rows whose `scope_id` belongs to a `client_scopes` row with `lower(trim(client_email)) = lower(trim(auth.jwt()->>'email'))`; `service_role` manages all rows.
- **Grants:** `REVOKE ALL FROM anon, authenticated`, then `GRANT SELECT TO authenticated` and `GRANT ALL TO service_role`; all writes go through the service-role API route.
- **No update trigger:** `updated_at` is set explicitly by `PATCH /api/client/qa-revisions`, matching the repo write convention.
- **Round ownership:** `round_number` is server-computed, never client-supplied.

---

## 🔗 Related Architecture & Cross-References
- [API: client/qa-revisions](API_client_qa_revisions.md)
- [Schema: client_scopes](Schema_client_scopes.md)
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **qa_revisions.scope_id MUST reference client_scopes(id) with ON DELETE CASCADE.**
2. **Clients may SELECT only rows whose scope belongs to their normalized JWT email; direct writes are not granted.**
3. **round_number is server-computed; admin_note/reported_by_email/scope_id are never client-writable.**
4. **anon and authenticated privileges are revoked before granting SELECT to authenticated only; service_role manages writes.**

