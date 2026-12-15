---
id: Schema_project_files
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
  - ../archive/CLIENT_DASHBOARD_ROADMAP
  - API_files
  - Schema_client_scopes
---

# Schema: `project_files`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/supabase_schema.sql)**

#db #files #client #storage

> **Metadata registry for client files stored in the private `project-files` bucket.**

## 📊 PostgreSQL Table Definition
```sql
CREATE TABLE IF NOT EXISTS project_files (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
    uploaded_by_role TEXT NOT NULL CHECK (uploaded_by_role IN ('client', 'admin')),
    uploaded_by_email TEXT NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX idx_project_files_scope_created
    ON project_files (scope_id, created_at DESC);
```

Migration: `supabase/migrations/20261205202053_create_project_files.sql` (applied live 2026-12-06).

## 🪣 Storage Contract
- Bucket `project-files` is private, capped at 26,214,400 bytes (25 MB), and limited to images, PDFs, office documents, text/CSV/JSON, PostScript, ZIP, and `application/octet-stream`.
- `storage.objects` denies public SELECT for the bucket; `service_role` manages it.
- Objects live at `<scope_id>/<uuid><ext>`; downloads are signed for 600 seconds with the original file name.

---

## 🔗 Related Architecture & Cross-References
- [CLIENT_DASHBOARD_ROADMAP](../archive/CLIENT_DASHBOARD_ROADMAP.md)
- [API: /api/files](API_files.md)
- [Schema: client_scopes](Schema_client_scopes.md)

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_DATABASE_MIGRATION](../runbooks/RUNBOOK_DATABASE_MIGRATION.md)

1. **All column alterations MUST use non-destructive ADD COLUMN IF NOT EXISTS.**
2. **Row-Level Security (RLS) MUST be enabled with explicit tenant or email isolation policies.**
3. **Local JSON fallbacks MUST remain in 100% data contract synchronization with live tables.**

