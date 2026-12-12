-- Phase 0 (§3.1 + §3.2): async delivery & client ownership schema.
-- Adds typed JSONB ownership/handover columns on client_scopes and the
-- normalized QA revision queue with client-ownership SELECT RLS.

-- 1. client_scopes ownership, architecture, handover & quote-validity fields.
ALTER TABLE public.client_scopes
  ADD COLUMN IF NOT EXISTS architecture_decisions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS service_registry JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS handover_pack JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS valid_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS blocker_status JSONB NOT NULL DEFAULT '{"state": "clear"}'::jsonb;

-- 2. Staging QA / revision queue.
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

ALTER TABLE public.qa_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own qa_revisions" ON public.qa_revisions;
CREATE POLICY "Clients can select own qa_revisions"
  ON public.qa_revisions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = qa_revisions.scope_id
        AND lower(trim(client_scopes.client_email)) = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    )
  );

DROP POLICY IF EXISTS "Service role manages qa_revisions" ON public.qa_revisions;
CREATE POLICY "Service role manages qa_revisions"
  ON public.qa_revisions TO service_role USING (true) WITH CHECK (true);

-- Match 20261206180318_tighten_async_table_grants.sql: Supabase leaves the
-- default GRANT ALL on authenticated, so revoke from BOTH roles first.
REVOKE ALL ON public.qa_revisions FROM anon, authenticated;
GRANT SELECT ON public.qa_revisions TO authenticated;
GRANT ALL ON public.qa_revisions TO service_role;
