# 🗄️ Architecture Runbook: Database Schema Migration & Synchronization

**Objective:** Standard Operating Procedure (SOP) for executing PostgreSQL DDL migrations across Supabase, keeping migration history, local schema mirrors, and RLS/grants consistent.

> **Current state (2026-12-06):** Live migration history matches `supabase/migrations/` and `npm run db:audit` is green. `supabase db push` is safe only while that remains true — always confirm with `list_migrations` + `db:audit` before using it.

---

## 🛡️ Step 1: Draft the Migration Locally

1. Create a timestamped file in `supabase/migrations/` (UTC, format `YYYYMMDDHHMMSS_snake_case_name.sql`).
2. Use non-destructive DDL:
   ```sql
   ALTER TABLE <target_table> ADD COLUMN IF NOT EXISTS <col_name> <type> DEFAULT <default_val>;
   ```
3. If creating a new table, include:
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL`
   - Explicit `ALTER TABLE <target_table> ENABLE ROW LEVEL SECURITY;`
   - Explicit RLS policies scoped by `(SELECT auth.jwt() ->> 'email')` or `(SELECT auth.uid())`.
   - **Grants:** new Supabase tables inherit `GRANT ALL` for `anon`/`authenticated`. Revoke it and grant only the intended statements:
     ```sql
     REVOKE ALL ON <target_table> FROM anon, authenticated;
     GRANT SELECT ON <target_table> TO authenticated; -- only what clients need
     GRANT ALL ON <target_table> TO service_role;
     ```
4. Mirror the same DDL into `supabase_schema.sql` so a fresh environment and the audit script agree.

---

## ⚡ Step 2: Apply to Live Supabase

1. Apply through the Supabase MCP `apply_migration` tool (**not** raw `execute_sql`) so the live migration history records the version and statement text.
   - Use only `supabase-website` for this project. Do not apply website migrations through `supabase-retriever`.
2. If the MCP assigns a different timestamp than the local filename, rename the local file to the live version so history and files match exactly.
3. Verify schema and policy state:
   ```sql
   SELECT column_name, data_type
   FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = '<target_table>';

   SELECT policyname, cmd, roles::text, qual, with_check
   FROM pg_policies
   WHERE schemaname = 'public' AND tablename = '<target_table>';
   ```
4. Verify effective privileges, not just `information_schema` output:
   ```sql
   SELECT has_table_privilege('anon', 'public.<target_table>', 'SELECT'),
          has_table_privilege('authenticated', 'public.<target_table>', 'INSERT');
   ```

---

## 🔄 Step 3: Verification & Cache Invalidation

1. Run the schema audit and contract checks:
   ```bash
   npm run db:audit          # wrapper for scripts/audit_db.py
   python3 scripts/audit_contracts.py
   ```
   The audit must end with **“Audit Passed!”**. Do not proceed on mismatches.
2. Re-run the Supabase advisors (`get_advisors`) and resolve any new duplicate-index, unindexed-FK, or RLS findings introduced by the migration.
3. Revalidate Next.js cache tags if public content tables were altered:
   ```bash
   curl -X POST "https://prateeq.in/api/revalidate?secret=$SYNC_API_KEY"
   ```

---

## 🏛️ Step 4: Architecture Node Creation & Sync

1. Update or create `docs/architecture_nodes/Schema_<target_table>.md`.
2. Run `python3 scripts/sync_graph_with_code.py`.

---

## 🚫 Failure Modes to Avoid

- **`supabase db push` against a drifted project** — it can replay old migrations or fail mid-history. Confirm `list_migrations` matches local filenames first.
- **Editing an already-applied migration file** — add a follow-up migration instead; editing history causes checksum/statement drift.
- **Relying on RLS alone for exposure** — RLS is the row-level gate, grants are the statement-level gate. Revoke default `ALL` on every new table.
- **Skipping `supabase_schema.sql`** — a green live DB with a stale local mirror will fail the next fresh setup and hide columns from agents.
