-- Tighten statement-level table privileges for async client tables.
-- Previous migrations only revoked default privileges from `anon`, leaving
-- Supabase's default `GRANT ALL` intact for `authenticated`. Revoke all
-- from both `anon` and `authenticated`, then grant only the intended surface.
-- RLS policies remain the row-level gate.

-- project_messages: clients may SELECT and INSERT own messages; service_role manages all.
REVOKE ALL ON public.project_messages FROM anon, authenticated;
GRANT SELECT, INSERT ON public.project_messages TO authenticated;
GRANT ALL ON public.project_messages TO service_role;

-- project_events: clients may SELECT own visible build-log events; writes stay service_role only.
REVOKE ALL ON public.project_events FROM anon, authenticated;
GRANT SELECT ON public.project_events TO authenticated;
GRANT ALL ON public.project_events TO service_role;

-- milestone_approvals: clients may SELECT own approval records; writes stay service_role only.
REVOKE ALL ON public.milestone_approvals FROM anon, authenticated;
GRANT SELECT ON public.milestone_approvals TO authenticated;
GRANT ALL ON public.milestone_approvals TO service_role;
