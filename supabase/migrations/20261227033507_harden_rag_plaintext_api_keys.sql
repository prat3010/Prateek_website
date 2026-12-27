-- M2: Retire legacy plaintext RAG workspace API keys and lock column grants.
--
-- Pre-apply audit (2026-12-27, production):
--   rag_tenants with non-empty api_key:              1 (ciphertext missing)
--   rag_tenant_credentials with non-empty api_key:   1 (ciphertext missing)
--
-- Before applying, the legacy tenant's api_key was encrypted into
-- api_key_ciphertext (AES-256-GCM, RAG_KEY_ENCRYPTION_KEY) and its api_key_hash
-- refreshed in both tables. The guards below abort if any plaintext row still
-- lacks ciphertext so the migration never destroys an unrecoverable key.
--
-- Applied 2026-12-27 via Supabase MCP as migration version 20261227033507.

-- 1. Clear plaintext only where ciphertext is already present.
UPDATE public.rag_tenants
SET api_key = ''
WHERE coalesce(api_key, '') <> ''
  AND coalesce(api_key_ciphertext, '') <> '';

UPDATE public.rag_tenant_credentials
SET api_key = ''
WHERE coalesce(api_key, '') <> ''
  AND coalesce(api_key_ciphertext, '') <> '';

-- 2. Fail closed if any plaintext still lacks an encrypted copy.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.rag_tenants
    WHERE coalesce(api_key, '') <> ''
  ) THEN
    RAISE EXCEPTION 'Legacy rag_tenants.api_key rows remain without ciphertext';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.rag_tenant_credentials
    WHERE coalesce(api_key, '') <> ''
  ) THEN
    RAISE EXCEPTION 'Legacy rag_tenant_credentials.api_key rows remain without ciphertext';
  END IF;
END $$;

-- 3. Revoke table-level SELECT so column-level grants actually exclude api_key.
--    (Column REVOKE is a no-op while a table-level SELECT grant exists.)
REVOKE ALL ON public.rag_tenants FROM anon, authenticated;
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
) ON public.rag_tenants TO anon, authenticated;

REVOKE ALL ON public.rag_tenant_credentials FROM anon, authenticated;
GRANT SELECT (
  tenant_id,
  api_key_hash,
  api_key_ciphertext,
  created_at,
  updated_at
) ON public.rag_tenant_credentials TO authenticated;
GRANT ALL ON public.rag_tenant_credentials TO service_role;
