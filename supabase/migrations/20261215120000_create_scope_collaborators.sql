-- Collaborator / Stakeholder Seats for Client Scopes.
-- Enables scope owners to invite viewer, finance, or approver collaborators.
-- All mutations execute through verified service-role API routes; authenticated
-- users have SELECT-only RLS access for their own collaborator seats.

CREATE TABLE IF NOT EXISTS public.scope_collaborators (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES public.client_scopes(id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (
    email = lower(trim(email))
    AND char_length(email) BETWEEN 3 AND 320
    AND position('@' in email) > 1
  ),
  role TEXT NOT NULL CHECK (role IN ('viewer', 'finance', 'approver')),
  invited_by_email TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (scope_id, email)
);

CREATE INDEX IF NOT EXISTS idx_scope_collaborators_email
  ON public.scope_collaborators (email);

ALTER TABLE public.scope_collaborators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Collaborators and owners can select scope_collaborators" ON public.scope_collaborators;
CREATE POLICY "Collaborators and owners can select scope_collaborators"
  ON public.scope_collaborators FOR SELECT
  TO authenticated
  USING (
    email = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    OR EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = scope_collaborators.scope_id
        AND lower(trim(client_scopes.client_email)) = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    )
  );

DROP POLICY IF EXISTS "Service role manages scope_collaborators" ON public.scope_collaborators;
CREATE POLICY "Service role manages scope_collaborators"
  ON public.scope_collaborators TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.scope_collaborators FROM anon, authenticated;
GRANT SELECT ON public.scope_collaborators TO authenticated;
GRANT ALL ON public.scope_collaborators TO service_role;

-- Extend read-only SELECT RLS on client-scoped tables to active collaborators.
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
    OR EXISTS (
      SELECT 1 FROM public.scope_collaborators
      WHERE scope_collaborators.scope_id = qa_revisions.scope_id
        AND scope_collaborators.email = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    )
  );

DROP POLICY IF EXISTS "Clients can select own project_events" ON public.project_events;
CREATE POLICY "Clients can select own project_events"
  ON public.project_events FOR SELECT
  TO authenticated
  USING (
    visible_to_client = true
    AND (
      EXISTS (
        SELECT 1 FROM public.client_scopes
        WHERE client_scopes.id = project_events.scope_id
          AND lower(trim(client_scopes.client_email)) = lower(trim(((SELECT auth.jwt()) ->> 'email')))
      )
      OR EXISTS (
        SELECT 1 FROM public.scope_collaborators
        WHERE scope_collaborators.scope_id = project_events.scope_id
          AND scope_collaborators.email = lower(trim(((SELECT auth.jwt()) ->> 'email')))
      )
    )
  );

DROP POLICY IF EXISTS "Clients can select own milestone_approvals" ON public.milestone_approvals;
CREATE POLICY "Clients can select own milestone_approvals"
  ON public.milestone_approvals FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = milestone_approvals.scope_id
        AND lower(trim(client_scopes.client_email)) = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    )
    OR EXISTS (
      SELECT 1 FROM public.scope_collaborators
      WHERE scope_collaborators.scope_id = milestone_approvals.scope_id
        AND scope_collaborators.email = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    )
  );
