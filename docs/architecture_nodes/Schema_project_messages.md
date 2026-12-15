---
id: Schema_project_messages
tier: 8_persistence
platform: Prateek_Website
status: production
auth_level: bearer_jwt
blast_radius: high
file_path: supabase_schema.sql
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql"
runbook: docs/runbooks/RUNBOOK_DATABASE_MIGRATION.md
tags:
  - tier/8_persistence
  - security/bearer_jwt
  - domain/database
  - platform/website
invariants:
  - "A message scope_id MUST reference client_scopes(id) with ON DELETE CASCADE."
  - "Clients may INSERT only as sender_role='client' with sender_email equal to the verified JWT email."
  - "Clients may SELECT only messages whose scope belongs to their verified email."
  - "anon MUST have no privileges; authenticated gets SELECT/INSERT only; service_role manages admin replies."
test_suites:
  - src/app/api/__tests__/messages.test.ts
downstream:
  - ../archive/CLIENT_DASHBOARD_ROADMAP
  - API_messages
  - Schema_client_scopes
---

# Schema: `project_messages`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #messages #async #client

> **Async client ↔ operator message thread anchored on a project scope.**

## 📊 PostgreSQL Table Definition
```sql
CREATE TABLE IF NOT EXISTS project_messages (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('client', 'admin')),
    sender_email TEXT NOT NULL,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_project_messages_scope_created
    ON project_messages (scope_id, created_at DESC);
```

Migration: `supabase/migrations/20261205193907_create_project_messages.sql` (applied live 2026-12-06).

---

## 🔗 Related Architecture & Cross-References
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)
- [API: /api/messages](API_messages.md)
- [Schema: client_scopes](Schema_client_scopes.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **A message scope_id MUST reference client_scopes(id) with ON DELETE CASCADE.**
2. **Clients may INSERT only as sender_role='client' with sender_email equal to the verified JWT email.**
3. **Clients may SELECT only messages whose scope belongs to their verified email.**
4. **anon MUST have no privileges; authenticated gets SELECT/INSERT only; service_role manages admin replies.**

