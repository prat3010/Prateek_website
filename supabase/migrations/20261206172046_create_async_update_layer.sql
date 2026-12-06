-- Async update layer: build log, explicit milestone approvals, and
-- per-client notification preferences. All writes go through service-role
-- APIs after verifying the caller; clients only read their own rows.

-- 1. Build log / project event feed
CREATE TABLE IF NOT EXISTS public.project_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES public.client_scopes(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL DEFAULT 'note' CHECK (event_type IN ('shipped', 'milestone', 'decision', 'blocker', 'note')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
  author_email TEXT NOT NULL,
  visible_to_client BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_events_scope_created
  ON public.project_events (scope_id, created_at DESC);

ALTER TABLE public.project_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own project_events" ON public.project_events;
CREATE POLICY "Clients can select own project_events"
  ON public.project_events FOR SELECT
  TO authenticated
  USING (
    visible_to_client = true
    AND EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = project_events.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages project_events" ON public.project_events;
CREATE POLICY "Service role manages project_events"
  ON public.project_events TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.project_events FROM anon;
GRANT SELECT ON public.project_events TO authenticated;
GRANT ALL ON public.project_events TO service_role;

-- 2. Explicit milestone acceptance (records approval, does not move money)
CREATE TABLE IF NOT EXISTS public.milestone_approvals (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES public.client_scopes(id) ON DELETE CASCADE,
  milestone_key TEXT NOT NULL CHECK (milestone_key IN ('architecture', 'staging', 'final')),
  delivery_stage TEXT NOT NULL DEFAULT '',
  checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  approved_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (scope_id, milestone_key)
);

CREATE INDEX IF NOT EXISTS idx_milestone_approvals_scope
  ON public.milestone_approvals (scope_id, approved_at DESC);

ALTER TABLE public.milestone_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own milestone_approvals" ON public.milestone_approvals;
CREATE POLICY "Clients can select own milestone_approvals"
  ON public.milestone_approvals FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = milestone_approvals.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages milestone_approvals" ON public.milestone_approvals;
CREATE POLICY "Service role manages milestone_approvals"
  ON public.milestone_approvals TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.milestone_approvals FROM anon;
GRANT SELECT ON public.milestone_approvals TO authenticated;
GRANT ALL ON public.milestone_approvals TO service_role;

-- 3. Notification preferences (one row per client email)
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  client_email TEXT PRIMARY KEY,
  message_email BOOLEAN NOT NULL DEFAULT true,
  milestone_email BOOLEAN NOT NULL DEFAULT true,
  digest_email BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages notification_preferences" ON public.notification_preferences;
CREATE POLICY "Service role manages notification_preferences"
  ON public.notification_preferences TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.notification_preferences FROM anon, authenticated;
GRANT ALL ON public.notification_preferences TO service_role;
