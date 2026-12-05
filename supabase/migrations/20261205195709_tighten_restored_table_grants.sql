-- New tables created via migration inherit Supabase default privileges
-- (GRANT ALL ON TABLES TO anon, authenticated). Revoke those defaults so only
-- the intended statement-level surface is exposed. RLS remains the row-level gate.

-- Credentials: authenticated may SELECT (policy limits to tenant owners); anon nothing.
REVOKE ALL ON public.rag_tenant_credentials FROM anon, authenticated;
GRANT SELECT ON public.rag_tenant_credentials TO authenticated;
GRANT ALL ON public.rag_tenant_credentials TO service_role;

-- Products: public catalog, read-only for anon + authenticated.
REVOKE ALL ON public.playground_products FROM anon, authenticated;
GRANT SELECT ON public.playground_products TO anon, authenticated;
GRANT ALL ON public.playground_products TO service_role;

-- Licenses: authenticated may SELECT own rows (policy); anon nothing.
REVOKE ALL ON public.playground_licenses FROM anon, authenticated;
GRANT SELECT ON public.playground_licenses TO authenticated;
GRANT ALL ON public.playground_licenses TO service_role;

-- Orders and operational logs stay service-role only.
REVOKE ALL ON public.playground_orders FROM anon, authenticated;
GRANT ALL ON public.playground_orders TO service_role;
REVOKE ALL ON public.contact_submissions FROM anon, authenticated;
GRANT ALL ON public.contact_submissions TO service_role;
REVOKE ALL ON public.email_logs FROM anon, authenticated;
GRANT ALL ON public.email_logs TO service_role;
