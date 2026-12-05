-- Restore CRM notes and operational tables that existed in supabase_schema.sql
-- but were never applied to the live project.

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS public.rag_tenant_credentials (
  tenant_id UUID PRIMARY KEY REFERENCES public.rag_tenants(tenant_id) ON DELETE CASCADE,
  api_key TEXT NOT NULL,
  api_key_hash TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.rag_tenant_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only owners can select credentials" ON public.rag_tenant_credentials;
CREATE POLICY "Only owners can select credentials" ON public.rag_tenant_credentials FOR SELECT
  USING (
    tenant_id IN (
      SELECT tenant_id FROM public.rag_tenant_members
      WHERE (user_id = (SELECT auth.uid()) OR email = ((SELECT auth.jwt()) ->> 'email'))
      AND role = 'owner'
    )
  );

DROP POLICY IF EXISTS "Service role manages credentials" ON public.rag_tenant_credentials;
CREATE POLICY "Service role manages credentials" ON public.rag_tenant_credentials
  TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.rag_tenant_credentials FROM anon;
GRANT SELECT ON public.rag_tenant_credentials TO authenticated;
GRANT ALL ON public.rag_tenant_credentials TO service_role;

CREATE TABLE IF NOT EXISTS public.contact_submissions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT DEFAULT '',
  message TEXT NOT NULL,
  has_intake BOOLEAN DEFAULT false,
  intake_data JSONB DEFAULT NULL,
  status TEXT DEFAULT 'received' CHECK (status IN ('received', 'emailed', 'failed')),
  ip_hash TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.contact_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages contact submissions" ON public.contact_submissions;
CREATE POLICY "Service role manages contact submissions" ON public.contact_submissions
  TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_contact_submissions_email ON public.contact_submissions (email);
CREATE INDEX IF NOT EXISTS idx_contact_submissions_created ON public.contact_submissions (created_at DESC);

REVOKE ALL ON public.contact_submissions FROM anon, authenticated;
GRANT ALL ON public.contact_submissions TO service_role;

CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  template_name TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT DEFAULT '',
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed')),
  error_message TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages email logs" ON public.email_logs;
CREATE POLICY "Service role manages email logs" ON public.email_logs
  TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.email_logs FROM anon, authenticated;
GRANT ALL ON public.email_logs TO service_role;
