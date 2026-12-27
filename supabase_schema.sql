-- ============================================================
-- Supabase Telemetry Schema & Query Index Optimization
-- Project: Prateek Sharma Website
-- ============================================================

-- 1. Create page visits log table
CREATE TABLE IF NOT EXISTS page_visits (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  path TEXT NOT NULL,
  country TEXT,
  region TEXT,
  city TEXT,
  browser TEXT,
  os TEXT,
  device TEXT,
  referrer TEXT,
  ip_hash TEXT,
  is_bot BOOLEAN DEFAULT FALSE
);

-- 2. Configure Row Level Security (RLS)
ALTER TABLE page_visits ENABLE ROW LEVEL SECURITY;

-- IMPORTANT SECURITY NOTE:
-- Public write access is disabled. Proxy logging is handled via server-side
-- SUPABASE_SERVICE_ROLE_KEY which bypasses RLS policies automatically.
-- To drop the old policy in your database run:
-- DROP POLICY IF EXISTS "Allow public insert access" ON page_visits;

-- Allow public read access to the dashboard for telemetry display
DROP POLICY IF EXISTS "Allow public select access" ON page_visits;
CREATE POLICY "Allow public select access" 
  ON page_visits 
  FOR SELECT 
  USING (true);

-- 90-day log retention / pruning trigger
-- Deletes page visit logs older than 90 days automatically on new inserts.
CREATE OR REPLACE FUNCTION purge_old_page_visits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Only execute the purge delete query on ~1% of inserts to reduce CPU & lock overhead
  IF random() < 0.01 THEN
    DELETE FROM public.page_visits WHERE created_at < NOW() - INTERVAL '90 days';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_purge_old_visits ON page_visits;
CREATE TRIGGER trg_purge_old_visits
AFTER INSERT ON page_visits
FOR EACH STATEMENT
EXECUTE FUNCTION purge_old_page_visits();

-- 3. Database Indexes for Query Optimization (High Priority)
-- Optimized for: cutoff date time filters, bot exclusions, and sorting
CREATE INDEX IF NOT EXISTS idx_page_visits_created_at 
  ON page_visits (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_page_visits_is_bot 
  ON page_visits (is_bot);

-- Optimized for path matching aggregate summaries
CREATE INDEX IF NOT EXISTS idx_page_visits_path 
  ON page_visits (path);

-- Composite partial index for the most common dashboard query pattern:
--   WHERE is_bot = FALSE AND created_at >= cutoff ORDER BY created_at DESC
-- Covers both filtering conditions and sort order in one index scan.
CREATE INDEX IF NOT EXISTS idx_page_visits_dashboard 
  ON page_visits (created_at DESC) WHERE is_bot = FALSE;

-- ============================================================
-- Portfolio Content Tables
-- ============================================================

-- Enable pgcrypto for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 4. Projects
CREATE TABLE IF NOT EXISTS projects (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  "longDescription" TEXT NOT NULL DEFAULT '',
  description_business TEXT DEFAULT '',
  "longDescription_business" TEXT DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]',
  "liveUrl" TEXT NOT NULL DEFAULT '',
  "githubUrl" TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#00E676',
  "isLive" BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'soon' CHECK (status IN ('live', 'soon', 'personal')),
  category TEXT DEFAULT 'fullstack',
  "ctaLabel" TEXT DEFAULT '',
  "systemRole" TEXT DEFAULT '',
  "telemetryBadge" TEXT DEFAULT '',
  "architectureHighlights" JSONB DEFAULT '[]',
  "architectureHighlights_business" JSONB DEFAULT '[]',
  challenges JSONB DEFAULT '[]',
  "challenges_business" JSONB DEFAULT '[]',
  "keyDeliverables" JSONB DEFAULT '[]',
  "keyDeliverables_business" JSONB DEFAULT '[]',
  metrics JSONB DEFAULT '[]',
  "metrics_business" JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'fullstack';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "architectureHighlights" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "architectureHighlights_business" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS challenges JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "challenges_business" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "keyDeliverables" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "keyDeliverables_business" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "metrics" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "metrics_business" JSONB DEFAULT '[]';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "sshCommand" TEXT DEFAULT '';

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select projects" ON projects;
DROP POLICY IF EXISTS "Allow service insert projects" ON projects;
DROP POLICY IF EXISTS "Allow service update projects" ON projects;
DROP POLICY IF EXISTS "Allow service delete projects" ON projects;
CREATE POLICY "Allow public select projects" ON projects FOR SELECT USING (true);
-- Server-side and local tooling writes use SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS.
-- Do not add public write policies for portfolio content tables.

CREATE INDEX IF NOT EXISTS idx_projects_slug ON projects (slug);
CREATE INDEX IF NOT EXISTS idx_projects_created_at ON projects (created_at DESC);

-- 5. Skills
CREATE TABLE IF NOT EXISTS skills (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  name_business TEXT DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'sparkles',
  description TEXT NOT NULL DEFAULT '',
  description_business TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'dynamic' CHECK (category IN ('orchestration', 'logic', 'product', 'dynamic')),
  color TEXT NOT NULL DEFAULT '#00E676',
  level TEXT,
  prereq TEXT,
  status TEXT,
  projects JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE skills ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select skills" ON skills;
DROP POLICY IF EXISTS "Allow service insert skills" ON skills;
DROP POLICY IF EXISTS "Allow service update skills" ON skills;
DROP POLICY IF EXISTS "Allow service delete skills" ON skills;
CREATE POLICY "Allow public select skills" ON skills FOR SELECT USING (true);
-- Writes must remain service-role only.

CREATE INDEX IF NOT EXISTS idx_skills_name ON skills (name);
CREATE INDEX IF NOT EXISTS idx_skills_category ON skills (category);

-- 6. Certificates
CREATE TABLE IF NOT EXISTS certificates (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  issuer TEXT NOT NULL,
  date TEXT NOT NULL,
  "credentialId" TEXT,
  "verifyUrl" TEXT,
  image TEXT,
  tags JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE certificates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select certificates" ON certificates;
DROP POLICY IF EXISTS "Allow service insert certificates" ON certificates;
DROP POLICY IF EXISTS "Allow service update certificates" ON certificates;
DROP POLICY IF EXISTS "Allow service delete certificates" ON certificates;
CREATE POLICY "Allow public select certificates" ON certificates FOR SELECT USING (true);
-- Writes must remain service-role only.

CREATE INDEX IF NOT EXISTS idx_certificates_slug ON certificates (slug);

-- 7. Profile (singleton resume row)
CREATE TABLE IF NOT EXISTS profile (
  id INTEGER DEFAULT 1 PRIMARY KEY CHECK (id = 1),
  data JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE profile ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select profile" ON profile;
DROP POLICY IF EXISTS "Allow service insert profile" ON profile;
DROP POLICY IF EXISTS "Allow service update profile" ON profile;
CREATE POLICY "Allow public select profile" ON profile FOR SELECT USING (true);
-- Writes must remain service-role only.

-- 8. Normalized Client Infrastructure & Commercial Entities

-- 8a. Central Clients Table
CREATE TABLE IF NOT EXISTS clients (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT DEFAULT '',
  company_name TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  tax_id_gst TEXT DEFAULT '',
  billing_state TEXT DEFAULT '',
  country TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients can select own profile" ON clients;
CREATE POLICY "Clients can select own profile" ON clients FOR SELECT
  USING (email = ((SELECT auth.jwt()) ->> 'email'));

ALTER TABLE clients ADD COLUMN IF NOT EXISTS billing_state TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_clients_email ON clients (email);

-- 8b. Normalized Client Scopes Table
CREATE TABLE IF NOT EXISTS client_scopes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_code TEXT UNIQUE NOT NULL,
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  client_email TEXT NOT NULL,
  company_name TEXT NOT NULL,
  client_phone TEXT DEFAULT '',
  base_engine TEXT DEFAULT 'Full-Stack Web Engine',
  features JSONB NOT NULL DEFAULT '[]',
  brand_asset TEXT DEFAULT 'Standard',
  maintenance_plan TEXT DEFAULT 'Self-Managed (30-Day Warranty)',
  total_cost_inr NUMERIC DEFAULT 0,
  total_cost_usd NUMERIC DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  timeline TEXT DEFAULT 'Standard Turnaround',
  status TEXT DEFAULT 'Draft Proposal',
  delivery_stage TEXT DEFAULT 'architecture',
  deposit_paid BOOLEAN DEFAULT false,
  beta_paid BOOLEAN DEFAULT false,
  beta_amount_inr NUMERIC DEFAULT 0,
  beta_amount_usd NUMERIC DEFAULT 0,
  beta_paid_at TIMESTAMPTZ,
  beta_payment_id TEXT DEFAULT '',
  balance_paid BOOLEAN DEFAULT false,
  is_fully_paid BOOLEAN DEFAULT false,
  balance_amount_inr NUMERIC DEFAULT 0,
  balance_amount_usd NUMERIC DEFAULT 0,
  balance_paid_at TIMESTAMPTZ,
  final_payment_id TEXT DEFAULT '',
  business_kpi TEXT DEFAULT '',
  payment_structure TEXT DEFAULT '50/50',
  signed_at TIMESTAMPTZ,
  signed_by_email TEXT DEFAULT '',
  onboarding_checklist JSONB DEFAULT '{}',
  sow_hash TEXT DEFAULT '',
  catalog_version INTEGER,
  pricing_snapshot JSONB DEFAULT NULL,
  retriever_tenant_id TEXT,
  metadata JSONB DEFAULT '{}',
  maintenance_subscription_id TEXT DEFAULT '',
  maintenance_status TEXT DEFAULT 'inactive',
  maintenance_current_period_end TIMESTAMPTZ,
  architecture_decisions JSONB NOT NULL DEFAULT '[]'::jsonb,
  service_registry JSONB NOT NULL DEFAULT '[]'::jsonb,
  handover_pack JSONB NOT NULL DEFAULT '{}'::jsonb,
  valid_until TIMESTAMPTZ,
  blocker_status JSONB NOT NULL DEFAULT '{"state": "clear"}'::jsonb,
  discovery JSONB NOT NULL DEFAULT '{}'::jsonb,
  parent_scope_id UUID NULL REFERENCES client_scopes(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS beta_paid BOOLEAN DEFAULT false;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS beta_amount_inr NUMERIC DEFAULT 0;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS beta_amount_usd NUMERIC DEFAULT 0;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS beta_paid_at TIMESTAMPTZ;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS beta_payment_id TEXT DEFAULT '';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS balance_paid BOOLEAN DEFAULT false;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS is_fully_paid BOOLEAN DEFAULT false;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS balance_amount_inr NUMERIC DEFAULT 0;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS balance_amount_usd NUMERIC DEFAULT 0;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS balance_paid_at TIMESTAMPTZ;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS final_payment_id TEXT DEFAULT '';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS business_kpi TEXT DEFAULT '';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS payment_structure TEXT DEFAULT '50/50';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS signed_by_email TEXT DEFAULT '';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS onboarding_checklist JSONB DEFAULT '{}';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS sow_hash TEXT DEFAULT '';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS retriever_tenant_id TEXT;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS maintenance_subscription_id TEXT DEFAULT '';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS maintenance_status TEXT DEFAULT 'inactive';
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS maintenance_current_period_end TIMESTAMPTZ;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS architecture_decisions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS service_registry JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS handover_pack JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS valid_until TIMESTAMPTZ;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS blocker_status JSONB NOT NULL DEFAULT '{"state": "clear"}'::jsonb;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS discovery JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS parent_scope_id UUID NULL REFERENCES client_scopes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_client_scopes_parent_scope_id ON client_scopes (parent_scope_id) WHERE parent_scope_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_scopes_maint_sub ON client_scopes (maintenance_subscription_id);
CREATE INDEX IF NOT EXISTS idx_client_scopes_maint_status ON client_scopes (maintenance_status);

ALTER TABLE client_scopes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients can select own client_scopes" ON client_scopes;
CREATE POLICY "Clients can select own client_scopes" ON client_scopes FOR SELECT
  USING (client_email = ((SELECT auth.jwt()) ->> 'email'));

DROP POLICY IF EXISTS "Clients can delete own unpaid client_scopes" ON client_scopes;
CREATE POLICY "Clients can delete own unpaid client_scopes" ON client_scopes FOR DELETE
  USING (((SELECT auth.jwt()) ->> 'email') = client_email AND deposit_paid = false);

CREATE INDEX IF NOT EXISTS idx_client_scopes_email ON client_scopes (client_email);
CREATE INDEX IF NOT EXISTS idx_client_scopes_code ON client_scopes (scope_code);
CREATE INDEX IF NOT EXISTS idx_client_scopes_client ON client_scopes (client_id);
CREATE INDEX IF NOT EXISTS idx_client_scopes_catalog_version ON client_scopes (catalog_version);

-- 8c. Invoices & Payment Ledger
CREATE TABLE IF NOT EXISTS invoices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  scope_id UUID REFERENCES client_scopes(id) ON DELETE CASCADE,
  client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
  customer_name TEXT,
  customer_email TEXT,
  customer_phone TEXT,
  customer_gstin TEXT,
  billing_address JSONB,
  shipping_address JSONB,
  place_of_supply TEXT,
  is_gst BOOLEAN DEFAULT false,
  line_items JSONB,
  tax_breakup JSONB,
  milestone_name TEXT NOT NULL,
  milestone_type TEXT,
  amount NUMERIC NOT NULL DEFAULT 0,
  amount_paid NUMERIC NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('draft', 'pending', 'issued', 'paid', 'cancelled', 'refunded', 'expired')),
  razorpay_order_id TEXT DEFAULT '',
  razorpay_payment_id TEXT DEFAULT '',
  razorpay_invoice_id TEXT DEFAULT '',
  payment_url TEXT DEFAULT '',
  issue_date TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  expiry_date TIMESTAMPTZ,
  customer_notes TEXT,
  terms_and_conditions TEXT,
  allow_partial BOOLEAN DEFAULT false,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients can select own invoices" ON invoices;
CREATE POLICY "Clients can select own invoices" ON invoices FOR SELECT
  USING (
    ((SELECT auth.jwt()) ->> 'email') = customer_email
    OR ((SELECT auth.jwt()) ->> 'email') = (SELECT email FROM clients WHERE id = invoices.client_id)
  );

CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices (client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_scope ON invoices (scope_id);

-- 8c-2. Scope Change Orders Table
CREATE TABLE IF NOT EXISTS scope_change_orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID REFERENCES client_scopes(id) ON DELETE CASCADE,
  change_order_number TEXT NOT NULL,
  requested_by_email TEXT NOT NULL,
  added_features TEXT[] NOT NULL DEFAULT '{}',
  removed_features TEXT[] NOT NULL DEFAULT '{}',
  price_delta_inr NUMERIC DEFAULT 0.00,
  price_delta_usd NUMERIC DEFAULT 0.00,
  timeline_impact TEXT,
  status TEXT DEFAULT 'pending',
  invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE scope_change_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read policy on scope_change_orders" ON scope_change_orders;
DROP POLICY IF EXISTS "Clients can select own scope_change_orders" ON scope_change_orders;
CREATE POLICY "Clients can select own scope_change_orders" ON scope_change_orders FOR SELECT
  USING (requested_by_email = ((SELECT auth.jwt()) ->> 'email'));

CREATE INDEX IF NOT EXISTS idx_scope_change_orders_scope ON scope_change_orders (scope_id);
CREATE INDEX IF NOT EXISTS idx_scope_change_orders_email ON scope_change_orders (requested_by_email);
CREATE INDEX IF NOT EXISTS idx_scope_change_orders_invoice ON scope_change_orders (invoice_id);

-- 8d. Project Deliverables Vault & Credentials
CREATE TABLE IF NOT EXISTS project_deliverables (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID UNIQUE REFERENCES client_scopes(id) ON DELETE CASCADE,
  staging_url TEXT DEFAULT '',
  production_url TEXT DEFAULT '',
  github_repo TEXT DEFAULT '',
  figma_url TEXT DEFAULT '',
  signoff_pdf_url TEXT DEFAULT '',
  environment_variables JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE project_deliverables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients can select own deliverables" ON project_deliverables;
CREATE POLICY "Clients can select own deliverables" ON project_deliverables FOR SELECT
  USING (
    ((SELECT auth.jwt()) ->> 'email') = (SELECT client_email FROM client_scopes WHERE id = project_deliverables.scope_id)
  );

-- 8e. Async Client <-> Operator Project Messages
CREATE TABLE IF NOT EXISTS project_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('client', 'admin')),
  sender_email TEXT NOT NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_messages_scope_created
  ON project_messages (scope_id, created_at DESC);

ALTER TABLE project_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own project_messages" ON project_messages;
CREATE POLICY "Clients can select own project_messages"
  ON project_messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM client_scopes
      WHERE client_scopes.id = project_messages.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Clients can insert own project_messages" ON project_messages;
CREATE POLICY "Clients can insert own project_messages"
  ON project_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_role = 'client'
    AND sender_email = ((SELECT auth.jwt()) ->> 'email')
    AND EXISTS (
      SELECT 1 FROM client_scopes
      WHERE client_scopes.id = project_messages.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages project_messages" ON project_messages;
CREATE POLICY "Service role manages project_messages"
  ON project_messages TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON project_messages FROM anon, authenticated;
GRANT SELECT, INSERT ON project_messages TO authenticated;
GRANT ALL ON project_messages TO service_role;

-- 8e-2. Client Project Files (private Storage bucket, signed URLs)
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

CREATE INDEX IF NOT EXISTS idx_project_files_scope_created
  ON project_files (scope_id, created_at DESC);

ALTER TABLE project_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own project_files" ON project_files;
CREATE POLICY "Clients can select own project_files"
  ON project_files FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM client_scopes
      WHERE client_scopes.id = project_files.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages project_files" ON project_files;
CREATE POLICY "Service role manages project_files"
  ON project_files TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON project_files FROM anon, authenticated;
GRANT SELECT ON project_files TO authenticated;
GRANT ALL ON project_files TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'project-files',
  'project-files',
  false,
  26214400,
  ARRAY[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/postscript',
    'application/octet-stream'
  ]
) ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Deny public download for project-files" ON storage.objects;
CREATE POLICY "Deny public download for project-files"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'project-files' AND false);

DROP POLICY IF EXISTS "Service role manages project-files" ON storage.objects;
CREATE POLICY "Service role manages project-files"
  ON storage.objects TO service_role
  USING (bucket_id = 'project-files')
  WITH CHECK (bucket_id = 'project-files');

-- 8e-3. Async Update Layer: Build Log, Milestone Approvals & Notification Preferences
CREATE TABLE IF NOT EXISTS project_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL DEFAULT 'note' CHECK (event_type IN ('shipped', 'milestone', 'decision', 'blocker', 'note')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 4000),
  author_email TEXT NOT NULL,
  visible_to_client BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_project_events_scope_created
  ON project_events (scope_id, created_at DESC);

ALTER TABLE project_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own project_events" ON project_events;
CREATE POLICY "Clients can select own project_events"
  ON project_events FOR SELECT
  TO authenticated
  USING (
    visible_to_client = true
    AND EXISTS (
      SELECT 1 FROM client_scopes
      WHERE client_scopes.id = project_events.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages project_events" ON project_events;
CREATE POLICY "Service role manages project_events"
  ON project_events TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON project_events FROM anon, authenticated;
GRANT SELECT ON project_events TO authenticated;
GRANT ALL ON project_events TO service_role;

CREATE TABLE IF NOT EXISTS milestone_approvals (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
  milestone_key TEXT NOT NULL CHECK (milestone_key IN ('architecture', 'staging', 'final')),
  delivery_stage TEXT NOT NULL DEFAULT '',
  checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by_email TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  approved_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (scope_id, milestone_key)
);

CREATE INDEX IF NOT EXISTS idx_milestone_approvals_scope
  ON milestone_approvals (scope_id, approved_at DESC);

ALTER TABLE milestone_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own milestone_approvals" ON milestone_approvals;
CREATE POLICY "Clients can select own milestone_approvals"
  ON milestone_approvals FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM client_scopes
      WHERE client_scopes.id = milestone_approvals.scope_id
        AND client_scopes.client_email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

DROP POLICY IF EXISTS "Service role manages milestone_approvals" ON milestone_approvals;
CREATE POLICY "Service role manages milestone_approvals"
  ON milestone_approvals TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON milestone_approvals FROM anon, authenticated;
GRANT SELECT ON milestone_approvals TO authenticated;
GRANT ALL ON milestone_approvals TO service_role;

-- 8e-2. Staging QA / Revision Queue
CREATE TABLE IF NOT EXISTS qa_revisions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID NOT NULL REFERENCES client_scopes(id) ON DELETE CASCADE,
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
  ON qa_revisions (scope_id, created_at DESC);

ALTER TABLE qa_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Clients can select own qa_revisions" ON qa_revisions;
CREATE POLICY "Clients can select own qa_revisions"
  ON qa_revisions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM client_scopes
      WHERE client_scopes.id = qa_revisions.scope_id
        AND lower(trim(client_scopes.client_email)) = lower(trim(((SELECT auth.jwt()) ->> 'email')))
    )
  );

DROP POLICY IF EXISTS "Service role manages qa_revisions" ON qa_revisions;
CREATE POLICY "Service role manages qa_revisions"
  ON qa_revisions TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON qa_revisions FROM anon, authenticated;
GRANT SELECT ON qa_revisions TO authenticated;
GRANT ALL ON qa_revisions TO service_role;

CREATE TABLE IF NOT EXISTS notification_preferences (
  client_email TEXT PRIMARY KEY,
  message_email BOOLEAN NOT NULL DEFAULT true,
  milestone_email BOOLEAN NOT NULL DEFAULT true,
  digest_email BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages notification_preferences" ON notification_preferences;
CREATE POLICY "Service role manages notification_preferences"
  ON notification_preferences TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON notification_preferences FROM anon, authenticated;
GRANT ALL ON notification_preferences TO service_role;

-- 8f. RAG & AI Subscriptions
CREATE TABLE IF NOT EXISTS rag_subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
  tenant_id UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  plan_tier TEXT DEFAULT 'starter',
  monthly_token_limit INTEGER DEFAULT 100000,
  tokens_used_this_month INTEGER DEFAULT 0,
  api_key_hash TEXT DEFAULT '',
  is_active BOOLEAN DEFAULT true,
  current_period_end TIMESTAMPTZ,
  razorpay_subscription_id TEXT DEFAULT '',
  razorpay_customer_id TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE rag_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Clients can select own RAG subscriptions" ON rag_subscriptions;
CREATE POLICY "Clients can select own RAG subscriptions" ON rag_subscriptions FOR SELECT
  USING (
    ((SELECT auth.jwt()) ->> 'email') = (SELECT email FROM clients WHERE id = rag_subscriptions.client_id)
  );

-- 8f. RAG Multi-Tenant Schemas & Team Memberships
CREATE TABLE IF NOT EXISTS rag_tenants (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  name TEXT NOT NULL DEFAULT 'My Workspace',
  plan_tier TEXT DEFAULT 'starter' CHECK (plan_tier IN ('starter', 'pro', 'business', 'growth', 'enterprise', 'free')),
  api_key TEXT DEFAULT '',
  api_key_hash TEXT DEFAULT '',
  api_key_ciphertext TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE rag_tenants ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS rag_tenant_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES rag_tenants(tenant_id) ON UPDATE CASCADE ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT unique_tenant_user UNIQUE (tenant_id, user_id),
  CONSTRAINT unique_tenant_email UNIQUE (tenant_id, email)
);

ALTER TABLE rag_tenant_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own memberships" ON rag_tenant_members;
CREATE POLICY "Users can select own memberships" ON rag_tenant_members FOR SELECT
  USING (
    user_id = (SELECT auth.uid())
    OR email = ((SELECT auth.jwt()) ->> 'email')
  );

DROP POLICY IF EXISTS "Members can select matching rag_tenants" ON rag_tenants;
CREATE POLICY "Members can select matching rag_tenants" ON rag_tenants FOR SELECT
  USING (
    tenant_id IN (
      SELECT tenant_id FROM rag_tenant_members
      WHERE user_id = (SELECT auth.uid()) OR email = ((SELECT auth.jwt()) ->> 'email')
    )
  );

CREATE INDEX IF NOT EXISTS idx_rag_tenants_tenant_id ON rag_tenants (tenant_id);
CREATE INDEX IF NOT EXISTS idx_rag_tenants_client_id ON rag_tenants (client_id);
CREATE INDEX IF NOT EXISTS idx_rag_tenant_members_tenant ON rag_tenant_members (tenant_id);
CREATE INDEX IF NOT EXISTS idx_rag_tenant_members_user ON rag_tenant_members (user_id);
CREATE INDEX IF NOT EXISTS idx_rag_tenant_members_email ON rag_tenant_members (email);

-- Legacy plaintext api_key column must never be readable by clients.
-- RLS stays the row-level gate; column grants exclude api_key.
REVOKE ALL ON rag_tenants FROM anon, authenticated;
GRANT SELECT (
  id,
  tenant_id,
  client_id,
  name,
  plan_tier,
  api_key_hash,
  api_key_ciphertext,
  is_active,
  created_at,
  updated_at
) ON rag_tenants TO anon, authenticated;

-- Dedicated Credentials Table for Multi-Tenant Workspaces (RSK-06)
-- Protects master administrative API keys from standard workspace members
CREATE TABLE IF NOT EXISTS rag_tenant_credentials (
  tenant_id UUID PRIMARY KEY REFERENCES rag_tenants(tenant_id) ON DELETE CASCADE,
  api_key TEXT,
  api_key_hash TEXT DEFAULT '',
  api_key_ciphertext TEXT,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE rag_tenant_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only owners can select credentials" ON rag_tenant_credentials;
CREATE POLICY "Only owners can select credentials" ON rag_tenant_credentials FOR SELECT
  USING (
    tenant_id IN (
      SELECT tenant_id FROM rag_tenant_members
      WHERE (user_id = (SELECT auth.uid()) OR email = ((SELECT auth.jwt()) ->> 'email'))
      AND role = 'owner'
    )
  );

DROP POLICY IF EXISTS "Service role manages credentials" ON rag_tenant_credentials;
CREATE POLICY "Service role manages credentials" ON rag_tenant_credentials
  TO service_role USING (true) WITH CHECK (true);

-- New tables inherit Supabase default privileges (GRANT ALL to anon/authenticated).
-- Revoke them; RLS stays the row-level gate.
REVOKE ALL ON rag_tenant_credentials FROM anon, authenticated;
GRANT SELECT (
  tenant_id,
  api_key_hash,
  api_key_ciphertext,
  created_at,
  updated_at
) ON rag_tenant_credentials TO authenticated;
GRANT ALL ON rag_tenant_credentials TO service_role;


-- Legacy client_orders Table (preserves backward compatibility for legacy queries)
CREATE TABLE IF NOT EXISTS client_orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_code TEXT UNIQUE NOT NULL,
  company_name TEXT NOT NULL,
  client_email TEXT NOT NULL,
  client_phone TEXT DEFAULT '',
  base_engine TEXT DEFAULT 'Full-Stack Web Engine',
  features JSONB NOT NULL DEFAULT '[]',
  brand_asset TEXT DEFAULT 'Standard',
  maintenance_plan TEXT DEFAULT 'Self-Managed (30-Day Warranty)',
  total_cost_inr NUMERIC DEFAULT 0,
  total_cost_usd NUMERIC DEFAULT 0,
  currency TEXT DEFAULT 'INR',
  timeline TEXT DEFAULT 'Standard Turnaround',
  status TEXT DEFAULT 'Draft Proposal',
  delivery_stage TEXT DEFAULT 'architecture',
  deposit_paid BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE client_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select client_orders" ON client_orders;
DROP POLICY IF EXISTS "Clients can select own scopes" ON client_orders;
CREATE POLICY "Clients can select own scopes" ON client_orders FOR SELECT
  USING (client_email = ((SELECT auth.jwt()) ->> 'email'));

CREATE INDEX IF NOT EXISTS idx_client_orders_email ON client_orders (client_email);
CREATE INDEX IF NOT EXISTS idx_client_orders_scope ON client_orders (scope_code);

-- ============================================================
-- 8. High-Performance Analytics Aggregation Stored Procedure
-- ============================================================
-- Returns aggregated telemetry statistics in a single query pass
-- to minimize database connection hits and JSON transfer size.
CREATE OR REPLACE FUNCTION get_analytics_summary(cutoff_time TIMESTAMPTZ)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result JSON;
BEGIN
  WITH stats AS (
    SELECT 
      COUNT(*) FILTER (WHERE is_bot = FALSE) as total_views,
      COUNT(*) FILTER (WHERE is_bot = TRUE) as total_bots,
      COUNT(DISTINCT ip_hash) FILTER (WHERE is_bot = FALSE) as unique_visitors,
      COUNT(*) FILTER (WHERE is_bot = FALSE AND device = 'desktop') as desktop_count,
      COUNT(*) FILTER (WHERE is_bot = FALSE AND device = 'mobile') as mobile_count,
      COUNT(*) FILTER (WHERE is_bot = FALSE AND device = 'tablet') as tablet_count
    FROM public.page_visits
    WHERE created_at >= cutoff_time
  ),
  pages AS (
    SELECT COALESCE(json_agg(p), '[]'::json) as popular_pages FROM (
      SELECT path, COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= cutoff_time
      GROUP BY path
      ORDER BY count DESC
      LIMIT 6
    ) p
  ),
  referrers AS (
    SELECT COALESCE(json_agg(r), '[]'::json) as top_referrers FROM (
      SELECT referrer as name, COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= cutoff_time
      GROUP BY referrer
      ORDER BY count DESC
      LIMIT 10
    ) r
  ),
  countries AS (
    SELECT COALESCE(json_agg(c), '[]'::json) as top_countries FROM (
      SELECT country as code, COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= cutoff_time
      GROUP BY country
      ORDER BY count DESC
      LIMIT 5
    ) c
  ),
  timeline AS (
    SELECT COALESCE(json_agg(t), '[]'::json) as daily_views FROM (
      SELECT 
        DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')::DATE::TEXT as date_str,
        COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '14 days'
      GROUP BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')
      ORDER BY date_str ASC
    ) t
  )
  SELECT row_to_json(res) INTO result FROM (
    SELECT 
      s.total_views,
      s.total_bots,
      s.unique_visitors,
      s.desktop_count,
      s.mobile_count,
      s.tablet_count,
      p.popular_pages,
      r.top_referrers,
      c.top_countries,
      t.daily_views
    FROM stats s
    CROSS JOIN pages p
    CROSS JOIN referrers r
    CROSS JOIN countries c
    CROSS JOIN timeline t
  ) res;
  
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION get_analytics_summary(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_analytics_summary(TIMESTAMPTZ) TO service_role;


-- ============================================================
-- 9. Blog Posts
-- ============================================================

CREATE TABLE IF NOT EXISTS posts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]',
  "coverImage" TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select posts" ON posts;
DROP POLICY IF EXISTS "Allow service insert posts" ON posts;
DROP POLICY IF EXISTS "Allow service update posts" ON posts;
DROP POLICY IF EXISTS "Allow service delete posts" ON posts;
CREATE POLICY "Allow public select posts" ON posts FOR SELECT USING (true);
-- Writes must remain service-role only.

CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts (slug);
CREATE INDEX IF NOT EXISTS idx_posts_date ON posts (date DESC);
CREATE INDEX IF NOT EXISTS idx_posts_status ON posts (status);

-- ============================================================
-- 10. Scoping Intake Leads
-- ============================================================

CREATE TABLE IF NOT EXISTS intake_leads (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  draft_token TEXT UNIQUE NOT NULL DEFAULT ('draft_' || gen_random_uuid()::text),
  scope_code TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  company_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  project_goal TEXT,
  target_audience TEXT,
  base_engine_id TEXT NOT NULL,
  base_engine_title TEXT NOT NULL,
  selected_features JSONB DEFAULT '[]'::jsonb,
  brand_asset_option TEXT,
  maintenance_plan TEXT,
  total_cost_inr NUMERIC NOT NULL DEFAULT 0,
  total_cost_usd NUMERIC NOT NULL DEFAULT 0,
  timeline TEXT,
  inspiration_links TEXT,
  additional_notes TEXT,
  status TEXT DEFAULT 'new' NOT NULL,
  ip_hash TEXT,
  notes_internal TEXT DEFAULT '',
  chat_session_id TEXT,
  chat_transcript JSONB DEFAULT '[]'::jsonb,
  promo_code TEXT DEFAULT NULL,
  discovery JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE intake_leads ADD COLUMN IF NOT EXISTS ip_hash TEXT;
ALTER TABLE intake_leads ADD COLUMN IF NOT EXISTS chat_session_id TEXT;
ALTER TABLE intake_leads ADD COLUMN IF NOT EXISTS chat_transcript JSONB DEFAULT '[]'::jsonb;
ALTER TABLE intake_leads ADD COLUMN IF NOT EXISTS promo_code TEXT DEFAULT NULL;
ALTER TABLE intake_leads ADD COLUMN IF NOT EXISTS discovery JSONB NOT NULL DEFAULT '{}'::jsonb;
UPDATE intake_leads SET draft_token = 'draft_' || gen_random_uuid()::text WHERE draft_token IS NULL OR btrim(draft_token) = '';
ALTER TABLE intake_leads ALTER COLUMN draft_token SET DEFAULT ('draft_' || gen_random_uuid()::text);
ALTER TABLE intake_leads ALTER COLUMN draft_token SET NOT NULL;
ALTER TABLE intake_leads ENABLE ROW LEVEL SECURITY;
-- Direct public reads/writes are disabled; all interactions go through service-role API routes.

CREATE INDEX IF NOT EXISTS idx_intake_leads_email ON intake_leads (contact_email);
CREATE INDEX IF NOT EXISTS idx_intake_leads_token ON intake_leads (draft_token);
CREATE INDEX IF NOT EXISTS idx_intake_leads_status ON intake_leads (status);
CREATE INDEX IF NOT EXISTS idx_intake_leads_created_at ON intake_leads (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_intake_leads_ip_hash ON intake_leads (ip_hash);
CREATE INDEX IF NOT EXISTS idx_intake_leads_promo_code ON intake_leads (promo_code) WHERE promo_code IS NOT NULL;

-- ============================================================
-- 11. Lead Conversion & Scope Binding Stored Procedure
-- ============================================================
CREATE OR REPLACE FUNCTION convert_draft_lead_to_scope(
  p_draft_token TEXT,
  p_client_email TEXT,
  p_full_name TEXT DEFAULT ''
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lead RECORD;
  v_client_id UUID;
  v_scope_id UUID;
BEGIN
  -- 1. Locate intake lead by draft token or email
  SELECT * INTO v_lead
  FROM public.intake_leads
  WHERE (draft_token IS NOT NULL AND draft_token = p_draft_token AND draft_token != '')
     OR (contact_email = p_client_email AND status = 'new')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_lead IS NULL THEN
    RETURN json_build_object('success', false, 'reason', 'No matching pending lead found');
  END IF;

  -- 2. Upsert client record
  INSERT INTO public.clients AS c (email, full_name, company_name, phone)
  VALUES (p_client_email, COALESCE(p_full_name, ''), v_lead.company_name, COALESCE(v_lead.contact_phone, ''))
  ON CONFLICT (email) DO UPDATE SET
    company_name = EXCLUDED.company_name,
    phone = CASE WHEN c.phone = '' THEN EXCLUDED.phone ELSE c.phone END,
    updated_at = NOW()
  RETURNING id INTO v_client_id;

  -- 3. Insert converted scope
  INSERT INTO public.client_scopes (
    scope_code,
    client_id,
    client_email,
    company_name,
    client_phone,
    base_engine,
    features,
    brand_asset,
    maintenance_plan,
    total_cost_inr,
    total_cost_usd,
    timeline,
    status
  ) VALUES (
    COALESCE(NULLIF(v_lead.scope_code, ''), 'SCOPE-' || floor(10000 + random() * 90000)::text),
    v_client_id,
    p_client_email,
    v_lead.company_name,
    COALESCE(v_lead.contact_phone, ''),
    v_lead.base_engine_title,
    v_lead.selected_features,
    COALESCE(v_lead.brand_asset_option, 'Standard'),
    COALESCE(v_lead.maintenance_plan, 'Self-Managed (30-Day Warranty)'),
    v_lead.total_cost_inr,
    v_lead.total_cost_usd,
    COALESCE(v_lead.timeline, 'Standard Turnaround'),
    'Draft Proposal'
  )
  ON CONFLICT (scope_code) DO NOTHING
  RETURNING id INTO v_scope_id;

  -- 4. Mark lead as converted
  UPDATE public.intake_leads
  SET status = 'converted',
      notes_internal = 'Converted to client_scope ' || COALESCE(v_scope_id::text, '')
  WHERE id = v_lead.id;

  RETURN json_build_object(
    'success', true,
    'client_id', v_client_id,
    'scope_id', v_scope_id,
    'scope_code', v_lead.scope_code
  );
END;
$$;

REVOKE ALL ON FUNCTION convert_draft_lead_to_scope(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION convert_draft_lead_to_scope(TEXT, TEXT, TEXT) TO service_role;


-- ============================================================
-- 12. Razorpay Webhook Idempotency & Event Audit Ledger
-- ============================================================
CREATE TABLE IF NOT EXISTS processed_webhooks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE processed_webhooks ENABLE ROW LEVEL SECURITY;
-- Writes are service-role only via API routes.
-- event_id is UNIQUE NOT NULL (which creates an implicit unique B-Tree index).

-- Performance Indexes for Invoices & RAG Subscriptions
CREATE INDEX IF NOT EXISTS idx_invoices_status_date 
  ON invoices (payment_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rag_subscriptions_active 
  ON rag_subscriptions (client_id, is_active);

-- Webhook idempotency ledger auto-pruning (60-day retention window)
CREATE OR REPLACE FUNCTION purge_old_webhooks()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF random() < 0.05 THEN
    DELETE FROM public.processed_webhooks WHERE processed_at < NOW() - INTERVAL '60 days';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_purge_webhooks ON processed_webhooks;
CREATE TRIGGER trg_purge_webhooks
AFTER INSERT ON processed_webhooks
FOR EACH STATEMENT EXECUTE FUNCTION purge_old_webhooks();


-- ============================================================
-- 13. Terminal Snake Global Leaderboard Table
-- ============================================================
CREATE TABLE IF NOT EXISTS snake_leaderboard (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  player_name TEXT NOT NULL,
  score INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE snake_leaderboard ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public select snake_leaderboard" ON snake_leaderboard;
CREATE POLICY "Allow public select snake_leaderboard" ON snake_leaderboard FOR SELECT USING (true);
-- Service role key writes bypass RLS policies.

CREATE INDEX IF NOT EXISTS idx_snake_leaderboard_score ON snake_leaderboard (score DESC, created_at ASC);

-- ============================================================
-- 14. Autonomous Lead Prospecting & Control Queue
-- ============================================================
CREATE TABLE IF NOT EXISTS outreach_leads (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  lead_name TEXT NOT NULL,
  company TEXT NOT NULL,
  role TEXT,
  email TEXT,
  source_url TEXT,
  ai_generated_pitch TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'sent', 'dismissed', 'shortlisted', 'declined', 'rejected')),
  quality_score INTEGER DEFAULT 80,
  intent_source TEXT DEFAULT 'google',
  verification_reason TEXT DEFAULT '',
  snippet TEXT DEFAULT '',
  lead_type TEXT DEFAULT 'job',
  compensation TEXT DEFAULT NULL,
  linkedin_url TEXT DEFAULT '',
  twitter_handle TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE outreach_leads ADD COLUMN IF NOT EXISTS linkedin_url TEXT DEFAULT '';
ALTER TABLE outreach_leads ADD COLUMN IF NOT EXISTS twitter_handle TEXT DEFAULT '';
ALTER TABLE outreach_leads ADD COLUMN IF NOT EXISTS snippet TEXT DEFAULT '';
ALTER TABLE outreach_leads ADD COLUMN IF NOT EXISTS lead_type TEXT DEFAULT 'job';
ALTER TABLE outreach_leads ADD COLUMN IF NOT EXISTS compensation TEXT DEFAULT NULL;

ALTER TABLE outreach_leads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role full access outreach_leads" ON outreach_leads;
CREATE POLICY "Allow service role full access outreach_leads" ON outreach_leads TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_outreach_leads_status ON outreach_leads (status, created_at DESC);


-- ============================================================
-- 15. Scoping Chat Traces & Cognitive Observability Telemetry
-- ============================================================
CREATE TABLE IF NOT EXISTS scoping_chat_traces (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id TEXT NOT NULL,
  scope_code TEXT DEFAULT '',
  turn_index INTEGER NOT NULL DEFAULT 1,
  user_query TEXT NOT NULL,
  assistant_response TEXT NOT NULL,
  agent_intent TEXT DEFAULT '',
  agent_reasoning TEXT DEFAULT '',
  retrieved_chunks JSONB DEFAULT '[]'::jsonb,
  model_used TEXT DEFAULT 'retriever',
  latency_ms INTEGER DEFAULT 0,
  tokens_prompt INTEGER DEFAULT 0,
  tokens_completion INTEGER DEFAULT 0,
  is_fallback BOOLEAN DEFAULT false,
  currency TEXT DEFAULT 'INR',
  current_engine TEXT DEFAULT '',
  selected_features JSONB DEFAULT '[]'::jsonb,
  quote_inr NUMERIC DEFAULT 0,
  quote_usd NUMERIC DEFAULT 0,
  visitor_ip_hash TEXT DEFAULT '',
  visitor_country TEXT DEFAULT '',
  visitor_user_agent TEXT DEFAULT '',
  user_email TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE scoping_chat_traces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role full access scoping_chat_traces" ON scoping_chat_traces;
CREATE POLICY "Allow service role full access scoping_chat_traces" ON scoping_chat_traces TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_scoping_traces_session ON scoping_chat_traces (session_id, turn_index);
CREATE INDEX IF NOT EXISTS idx_scoping_traces_scope ON scoping_chat_traces (scope_code);
CREATE INDEX IF NOT EXISTS idx_scoping_traces_email ON scoping_chat_traces (user_email);
CREATE INDEX IF NOT EXISTS idx_scoping_traces_created ON scoping_chat_traces (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scoping_traces_country ON scoping_chat_traces (visitor_country);

-- 13. Retriever Cognitive Engine & Cross-Workspace Storage (Managed by Alembic)
-- Baseline DDL definitions matching OpenAPI schemas to guarantee cross-workspace query alignment.

CREATE TABLE IF NOT EXISTS tenants (
  tenant_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'active',
  tier TEXT DEFAULT 'free',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages tenants" ON tenants;
CREATE POLICY "Service role manages tenants" ON tenants TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS documents (
  document_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL,
  collection_id UUID,
  filename TEXT NOT NULL,
  file_hash TEXT,
  storage_path TEXT,
  file_size INTEGER,
  mime_type TEXT,
  status TEXT DEFAULT 'pending',
  tags TEXT[],
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  is_deleted BOOLEAN DEFAULT false
);

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages documents" ON documents;
CREATE POLICY "Service role manages documents" ON documents TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS document_chunks (
  chunk_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id UUID REFERENCES documents(document_id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL,
  collection_id UUID,
  content TEXT NOT NULL,
  token_count INTEGER,
  chunk_index INTEGER,
  parent_chunk_id UUID,
  meta_data JSONB,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages document_chunks" ON document_chunks;
CREATE POLICY "Service role manages document_chunks" ON document_chunks TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS vector_records (
  chunk_id UUID PRIMARY KEY REFERENCES document_chunks(chunk_id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL,
  collection_id UUID,
  embedding TEXT,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE vector_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages vector_records" ON vector_records;
CREATE POLICY "Service role manages vector_records" ON vector_records TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS social_drafts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  platform TEXT NOT NULL,
  post_body TEXT NOT NULL,
  content_category TEXT,
  status TEXT DEFAULT 'draft',
  scheduled_time TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE social_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages social_drafts" ON social_drafts;
CREATE POLICY "Service role manages social_drafts" ON social_drafts TO service_role USING (true) WITH CHECK (true);

-- 14. Contact Form Inbound Submissions (RSK-02)
-- Guaranteed persistence for general inquiries and intake briefs
CREATE TABLE IF NOT EXISTS contact_submissions (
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

ALTER TABLE contact_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages contact submissions" ON contact_submissions;
CREATE POLICY "Service role manages contact submissions" ON contact_submissions TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_contact_submissions_email ON contact_submissions (email);
CREATE INDEX IF NOT EXISTS idx_contact_submissions_created ON contact_submissions (created_at DESC);

REVOKE ALL ON contact_submissions FROM anon, authenticated;
GRANT ALL ON contact_submissions TO service_role;

-- 15. Scoping Promo Codes & Referral Engine (RSK-05)
-- Zero public SELECT policies: validation occurs strictly server-side via service role client
CREATE TABLE IF NOT EXISTS promo_codes (
  code VARCHAR(50) PRIMARY KEY CHECK (code = UPPER(TRIM(code)) AND code ~ '^[A-Z0-9_-]{3,50}$'),
  discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percentage', 'fixed', 'fixed_price')),
  discount_value NUMERIC NOT NULL CHECK (discount_value > 0),
  currency VARCHAR(10) DEFAULT 'ALL' CHECK (currency IN ('ALL', 'INR', 'USD')),
  max_uses INTEGER DEFAULT NULL CHECK (max_uses IS NULL OR max_uses >= 1),
  used_count INTEGER DEFAULT 0 CHECK (used_count >= 0),
  is_active BOOLEAN DEFAULT TRUE,
  expires_at TIMESTAMPTZ DEFAULT NULL,
  partner_id VARCHAR(100) DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CHECK (discount_type <> 'percentage' OR discount_value <= 100),
  CHECK (discount_type NOT IN ('fixed', 'fixed_price') OR currency IN ('INR', 'USD'))
);

ALTER TABLE promo_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role full access promo_codes" ON promo_codes;
CREATE POLICY "Allow service role full access promo_codes" ON promo_codes TO service_role USING (true) WITH CHECK (true);

CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_codes_upper_code_unique ON promo_codes (UPPER(code));
CREATE INDEX IF NOT EXISTS idx_promo_codes_upper ON promo_codes (UPPER(code));

-- 15b. Promo Redemption Audit Ledger (service_role only)
CREATE TABLE IF NOT EXISTS promo_redemptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  promo_code TEXT NOT NULL,
  scope_id UUID REFERENCES client_scopes(id) ON DELETE SET NULL,
  scope_code TEXT,
  client_email TEXT,
  playground_order_id UUID REFERENCES playground_orders(id) ON DELETE SET NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  discount_amount_inr NUMERIC NOT NULL DEFAULT 0,
  discount_amount_usd NUMERIC NOT NULL DEFAULT 0,
  commission_amount NUMERIC NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('webhook', 'admin', 'playground', 'zero_cost')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE promo_redemptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role full access promo_redemptions" ON promo_redemptions;
CREATE POLICY "Allow service role full access promo_redemptions"
  ON promo_redemptions TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON promo_redemptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON promo_redemptions TO service_role;

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_code_created
  ON promo_redemptions (UPPER(promo_code), created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_scope_unique
  ON promo_redemptions (scope_id) WHERE scope_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_playground_unique
  ON promo_redemptions (playground_order_id) WHERE playground_order_id IS NOT NULL;

-- 16. Email Delivery Audit Ledger
CREATE TABLE IF NOT EXISTS email_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  template_name TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT DEFAULT '',
  status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed')),
  error_message TEXT DEFAULT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role manages email logs" ON email_logs;
CREATE POLICY "Service role manages email logs" ON email_logs TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON email_logs FROM anon, authenticated;
GRANT ALL ON email_logs TO service_role;

-- ============================================================
-- 17. The Playground: Products, Digital Goods & Orders Schema
-- ============================================================

-- 17.1 Playground Products & Catalog Table
CREATE TABLE IF NOT EXISTS playground_products (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('saas', 'interactive-toy', 'generative-media', 'cognitive-tool', 'experiment')),
  taxonomy TEXT NOT NULL DEFAULT 'toys-and-games' CHECK (taxonomy IN ('commercial', 'toys-and-games', 'ecosystem')),
  tags JSONB NOT NULL DEFAULT '[]',
  vibe_coded_date DATE NOT NULL DEFAULT CURRENT_DATE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'beta', 'concept', 'archived')),
  metrics_badge TEXT DEFAULT '',
  preview_image TEXT DEFAULT '',
  
  -- Commercial Configuration (Optional for Backward Compatibility)
  is_commercial BOOLEAN NOT NULL DEFAULT FALSE,
  price_inr INTEGER DEFAULT NULL,
  price_usd INTEGER DEFAULT NULL,
  pricing_tiers JSONB DEFAULT '[]', -- Array of { id, title, priceINR, priceUSD, features, licenseType, downloadKey }
  pricing_model TEXT DEFAULT 'Free',
  
  -- Component Decoupling & Interactive Execution
  component_name TEXT DEFAULT NULL,
  app_url TEXT DEFAULT '',
  github_url TEXT DEFAULT '',
  tech_stack JSONB NOT NULL DEFAULT '[]',
  highlights JSONB NOT NULL DEFAULT '[]',
  controls_guide JSONB NOT NULL DEFAULT '[]',
  
  -- Digital Goods & Asset Packaging
  download_package_key TEXT DEFAULT NULL, -- Path in private 'playground-releases' bucket
  github_repo_source TEXT DEFAULT NULL,   -- e.g. 'prat3010/job-hunter' for GitHub invite delivery rail
  file_size TEXT DEFAULT NULL,            -- e.g. '14.8 MB'
  checksum_sha256 TEXT DEFAULT NULL,      -- SHA-256 binary hash
  version TEXT DEFAULT '1.0.0',
  license_type TEXT DEFAULT 'free' CHECK (license_type IN ('free', 'personal', 'commercial_single', 'commercial_unlimited', 'cloud_pass')),
  showcase_projects JSONB NOT NULL DEFAULT '[]', -- Array of { title, url, description, author, stats }
  
  -- Dynamic Media & Cognitive Parameters
  parameters JSONB DEFAULT '{}',
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Indexes for Catalog Queries
CREATE INDEX IF NOT EXISTS idx_playground_products_slug ON playground_products (slug);
CREATE INDEX IF NOT EXISTS idx_playground_products_taxonomy ON playground_products (taxonomy);
CREATE INDEX IF NOT EXISTS idx_playground_products_commercial ON playground_products (is_commercial);
CREATE INDEX IF NOT EXISTS idx_playground_products_featured ON playground_products (featured, vibe_coded_date DESC);

-- 17.2 Playground Orders & Transactions Table
CREATE TABLE IF NOT EXISTS playground_orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL, -- Format: ORD-PLAY-YYYYMMDD-XXXX
  product_id UUID REFERENCES playground_products(id) ON DELETE SET NULL,
  product_slug TEXT NOT NULL,
  product_title TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  tier_id TEXT NOT NULL DEFAULT 'standard',
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  
  -- Razorpay Payment Bridge
  razorpay_order_id TEXT UNIQUE DEFAULT NULL,
  razorpay_payment_id TEXT DEFAULT NULL,
  razorpay_signature TEXT DEFAULT NULL,
  
  -- Digital Fulfillment Guardrails & Tokenized Guest Re-downloads
  download_count INTEGER NOT NULL DEFAULT 0,
  max_downloads INTEGER NOT NULL DEFAULT 10,
  download_token TEXT UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(32), 'hex'),
  github_username TEXT DEFAULT NULL, -- Optional handle for automated GitHub repo invite
  
  -- Affiliate & Middleman Partner Attribution
  referral_code TEXT DEFAULT NULL,
  referral_partner_id TEXT DEFAULT NULL,
  
  metadata JSONB NOT NULL DEFAULT '{}',
  paid_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playground_orders_email ON playground_orders (customer_email);
CREATE INDEX IF NOT EXISTS idx_playground_orders_rzp_order ON playground_orders (razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_playground_orders_status ON playground_orders (status);
CREATE INDEX IF NOT EXISTS idx_playground_orders_referral ON playground_orders (referral_code);
CREATE INDEX IF NOT EXISTS idx_playground_orders_product_id ON playground_orders (product_id);

-- 17.3 Digital Licenses Table
CREATE TABLE IF NOT EXISTS playground_licenses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  license_key TEXT UNIQUE NOT NULL, -- Format: PRTK-PLAY-XXXX-XXXX-XXXX-XXXX
  order_id UUID REFERENCES playground_orders(id) ON DELETE CASCADE NOT NULL UNIQUE, -- Strict 1-to-1 constraint
  customer_email TEXT NOT NULL,
  product_slug TEXT NOT NULL,
  license_type TEXT NOT NULL DEFAULT 'commercial_single',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  revocation_reason TEXT DEFAULT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  expires_at TIMESTAMP WITH TIME ZONE DEFAULT NULL, -- NULL = Perpetual Lifetime
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playground_licenses_key ON playground_licenses (license_key);
CREATE INDEX IF NOT EXISTS idx_playground_licenses_email ON playground_licenses (customer_email);

-- Row Level Security (RLS) Policies
ALTER TABLE playground_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE playground_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE playground_licenses ENABLE ROW LEVEL SECURITY;

-- Products: Public Read-Only
DROP POLICY IF EXISTS "Allow public read access to playground_products" ON playground_products;
CREATE POLICY "Allow public read access to playground_products"
  ON playground_products FOR SELECT USING (true);

DROP POLICY IF EXISTS "Service role manages playground_products" ON playground_products;
CREATE POLICY "Service role manages playground_products"
  ON playground_products TO service_role USING (true) WITH CHECK (true);

-- Orders: Service-Role Only (Never exposed to anonymous public queries; tokenized guest downloads query via server API)
DROP POLICY IF EXISTS "Deny anonymous access to playground_orders" ON playground_orders;
CREATE POLICY "Deny anonymous access to playground_orders"
  ON playground_orders FOR ALL USING (false);

DROP POLICY IF EXISTS "Service role manages playground_orders" ON playground_orders;
CREATE POLICY "Service role manages playground_orders"
  ON playground_orders TO service_role USING (true) WITH CHECK (true);

-- Licenses: Read allowed if caller matches authenticated session email
DROP POLICY IF EXISTS "Allow users to read their own licenses" ON playground_licenses;
CREATE POLICY "Allow users to read their own licenses"
  ON playground_licenses FOR SELECT
  USING (customer_email = ((SELECT auth.jwt()) ->> 'email'));

DROP POLICY IF EXISTS "Service role manages playground_licenses" ON playground_licenses;
CREATE POLICY "Service role manages playground_licenses"
  ON playground_licenses TO service_role USING (true) WITH CHECK (true);

-- Grants: products are the public catalog; orders stay service-role only;
-- licenses expose only the caller's own rows via RLS.
REVOKE ALL ON playground_products FROM anon, authenticated;
GRANT SELECT ON playground_products TO anon, authenticated;
GRANT ALL ON playground_products TO service_role;

REVOKE ALL ON playground_orders FROM anon, authenticated;
GRANT ALL ON playground_orders TO service_role;

REVOKE ALL ON playground_licenses FROM anon, authenticated;
GRANT SELECT ON playground_licenses TO authenticated;
GRANT ALL ON playground_licenses TO service_role;

-- 17.4 Private Supabase Storage Bucket for Digital Goods Releases
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'playground-releases',
  'playground-releases',
  false,
  262144000, -- 250 MB limit (Pro tier max 5 GB)
  ARRAY['application/zip', 'application/x-zip-compressed', 'application/gzip', 'application/x-tar']
) ON CONFLICT (id) DO NOTHING;

-- Storage RLS Policies for playground-releases
DROP POLICY IF EXISTS "Deny public download for playground-releases" ON storage.objects;
CREATE POLICY "Deny public download for playground-releases"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'playground-releases' AND false);

DROP POLICY IF EXISTS "Service role manages playground-releases" ON storage.objects;
CREATE POLICY "Service role manages playground-releases"
  ON storage.objects TO service_role
  USING (bucket_id = 'playground-releases')
  WITH CHECK (bucket_id = 'playground-releases');

-- ============================================================
-- 18. Versioned Pricing Catalog, Drift Events & Promo Accounting
-- ============================================================
CREATE TABLE IF NOT EXISTS pricing_catalog_versions (
  version INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  catalog_json JSONB NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  notes TEXT DEFAULT '',
  published_by TEXT DEFAULT 'system',
  published_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pricing_catalog_single_active
  ON pricing_catalog_versions ((status))
  WHERE status = 'active';

ALTER TABLE pricing_catalog_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public select active pricing catalog" ON pricing_catalog_versions;
CREATE POLICY "Allow public select active pricing catalog"
  ON pricing_catalog_versions FOR SELECT
  USING (status = 'active');

DROP POLICY IF EXISTS "Service role manages pricing catalog" ON pricing_catalog_versions;
CREATE POLICY "Service role manages pricing catalog"
  ON pricing_catalog_versions TO service_role USING (true) WITH CHECK (true);

ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS catalog_version INTEGER REFERENCES pricing_catalog_versions(version);
ALTER TABLE client_scopes ADD COLUMN IF NOT EXISTS pricing_snapshot JSONB DEFAULT NULL;

CREATE TABLE IF NOT EXISTS pricing_drift_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  scope_id UUID REFERENCES client_scopes(id) ON DELETE CASCADE,
  scope_code TEXT NOT NULL,
  signed_total_inr NUMERIC NOT NULL DEFAULT 0,
  signed_total_usd NUMERIC NOT NULL DEFAULT 0,
  catalog_total_inr NUMERIC NOT NULL DEFAULT 0,
  catalog_total_usd NUMERIC NOT NULL DEFAULT 0,
  catalog_version INTEGER,
  context TEXT DEFAULT 'checkout',
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pricing_drift_events_scope ON pricing_drift_events (scope_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pricing_drift_events_scope_id ON pricing_drift_events (scope_id);

ALTER TABLE pricing_drift_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role manages pricing drift events" ON pricing_drift_events;
CREATE POLICY "Service role manages pricing drift events"
  ON pricing_drift_events TO service_role USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION increment_promo_code_usage(p_code TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  UPDATE public.promo_codes
  SET used_count = COALESCE(used_count, 0) + 1,
      updated_at = timezone('utc'::text, now())
  WHERE UPPER(code) = UPPER(p_code)
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses);

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION increment_promo_code_usage(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_promo_code_usage(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.redeem_promo_code(
  p_code TEXT,
  p_scope_id UUID DEFAULT NULL,
  p_scope_code TEXT DEFAULT NULL,
  p_client_email TEXT DEFAULT NULL,
  p_playground_order_id UUID DEFAULT NULL,
  p_currency TEXT DEFAULT 'INR',
  p_discount_inr NUMERIC DEFAULT 0,
  p_discount_usd NUMERIC DEFAULT 0,
  p_commission NUMERIC DEFAULT 0,
  p_source TEXT DEFAULT 'webhook'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT;
  v_normalized_source TEXT;
  v_already_exists BOOLEAN := FALSE;
BEGIN
  v_normalized_source := CASE
    WHEN p_source IN ('webhook', 'admin', 'playground', 'zero_cost') THEN p_source
    ELSE 'webhook'
  END;

  IF p_scope_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.promo_redemptions WHERE scope_id = p_scope_id
    ) INTO v_already_exists;
    IF v_already_exists THEN
      RETURN jsonb_build_object('redeemed', true, 'already_recorded', true, 'reason', 'already_recorded');
    END IF;
  END IF;

  IF p_playground_order_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.promo_redemptions WHERE playground_order_id = p_playground_order_id
    ) INTO v_already_exists;
    IF v_already_exists THEN
      RETURN jsonb_build_object('redeemed', true, 'already_recorded', true, 'reason', 'already_recorded');
    END IF;
  END IF;

  UPDATE public.promo_codes
  SET used_count = COALESCE(used_count, 0) + 1,
      updated_at = timezone('utc'::text, now())
  WHERE UPPER(code) = UPPER(TRIM(p_code))
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses)
  RETURNING code INTO v_code;

  IF v_code IS NULL THEN
    RETURN jsonb_build_object('redeemed', false, 'already_recorded', false, 'reason', 'unavailable_or_exhausted');
  END IF;

  BEGIN
    INSERT INTO public.promo_redemptions (
      promo_code,
      scope_id,
      scope_code,
      client_email,
      playground_order_id,
      currency,
      discount_amount_inr,
      discount_amount_usd,
      commission_amount,
      source
    ) VALUES (
      v_code,
      p_scope_id,
      NULLIF(TRIM(COALESCE(p_scope_code, '')), ''),
      NULLIF(LOWER(TRIM(COALESCE(p_client_email, ''))), ''),
      p_playground_order_id,
      CASE WHEN UPPER(COALESCE(p_currency, 'INR')) = 'USD' THEN 'USD' ELSE 'INR' END,
      GREATEST(0, COALESCE(p_discount_inr, 0)),
      GREATEST(0, COALESCE(p_discount_usd, 0)),
      GREATEST(0, COALESCE(p_commission, 0)),
      v_normalized_source
    );
  EXCEPTION WHEN unique_violation THEN
    UPDATE public.promo_codes
    SET used_count = GREATEST(0, COALESCE(used_count, 1) - 1),
        updated_at = timezone('utc'::text, now())
    WHERE code = v_code;
    RETURN jsonb_build_object('redeemed', true, 'already_recorded', true, 'reason', 'already_recorded');
  END;

  RETURN jsonb_build_object('redeemed', true, 'already_recorded', false, 'reason', 'ok', 'code', v_code);
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_promo_code(TEXT, UUID, TEXT, TEXT, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(TEXT, UUID, TEXT, TEXT, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT) TO service_role;







