-- Async client <-> operator message thread anchored on a project scope.
-- Clients read/insert only their own scope's messages. Admin replies and
-- reads go through the service-role API, so no admin RLS policy is needed.

CREATE TABLE IF NOT EXISTS public.project_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES public.client_scopes(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('client', 'admin')),
  sender_email TEXT NOT NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_messages_scope_created
  ON public.project_messages (scope_id, created_at DESC);

ALTER TABLE public.project_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own project_messages" ON public.project_messages;
CREATE POLICY "Clients can select own project_messages"
  ON public.project_messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = project_messages.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Clients can insert own project_messages" ON public.project_messages;
CREATE POLICY "Clients can insert own project_messages"
  ON public.project_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_role = 'client'
    AND sender_email = ((SELECT auth.jwt()) ->> 'email')
    AND EXISTS (
      SELECT 1 FROM public.client_scopes
      WHERE client_scopes.id = project_messages.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages project_messages" ON public.project_messages;
CREATE POLICY "Service role manages project_messages"
  ON public.project_messages TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.project_messages FROM anon;
GRANT SELECT, INSERT ON public.project_messages TO authenticated;
GRANT ALL ON public.project_messages TO service_role;
