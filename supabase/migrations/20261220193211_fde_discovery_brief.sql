ALTER TABLE public.client_scopes
  ADD COLUMN IF NOT EXISTS discovery JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS parent_scope_id UUID NULL REFERENCES public.client_scopes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_client_scopes_parent_scope_id
  ON public.client_scopes(parent_scope_id)
  WHERE parent_scope_id IS NOT NULL;

ALTER TABLE public.intake_leads
  ADD COLUMN IF NOT EXISTS discovery JSONB NOT NULL DEFAULT '{}'::jsonb;
