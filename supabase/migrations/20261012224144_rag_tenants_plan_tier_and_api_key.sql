-- Allow 'pro' and 'business' plan tiers on rag_tenants alongside legacy tiers
ALTER TABLE public.rag_tenants
  DROP CONSTRAINT IF EXISTS rag_tenants_plan_tier_check;

ALTER TABLE public.rag_tenants
  ADD CONSTRAINT rag_tenants_plan_tier_check
  CHECK (plan_tier IN ('starter', 'pro', 'business', 'growth', 'enterprise', 'free'));

-- Persist the workspace's Retriever engine API key (ret_live_...) so returning sessions stay authenticated
ALTER TABLE public.rag_tenants
  ADD COLUMN IF NOT EXISTS api_key TEXT DEFAULT '';

-- Allow tenant_id reconciliation with the Retriever OCI backend to cascade cleanly to memberships
ALTER TABLE public.rag_tenant_members
  DROP CONSTRAINT IF EXISTS rag_tenant_members_tenant_id_fkey;

ALTER TABLE public.rag_tenant_members
  ADD CONSTRAINT rag_tenant_members_tenant_id_fkey
  FOREIGN KEY (tenant_id) REFERENCES public.rag_tenants(tenant_id)
  ON UPDATE CASCADE ON DELETE CASCADE;
