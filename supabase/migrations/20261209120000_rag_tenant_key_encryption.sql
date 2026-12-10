-- ============================================================
-- Migration: Encrypted RAG workspace API keys
-- Description:
--   1. Persist AES-256-GCM ciphertext alongside the SHA-256 hash so raw
--      `ret_live_...` keys are no longer stored in plaintext.
--   2. Guarantee one membership row per (tenant_id, email) so idempotent
--      provisioning retries cannot create duplicates.
-- ============================================================

-- 1. Encrypted key material
ALTER TABLE public.rag_tenants
  ADD COLUMN IF NOT EXISTS api_key_ciphertext TEXT;

ALTER TABLE public.rag_tenant_credentials
  ADD COLUMN IF NOT EXISTS api_key_ciphertext TEXT;

-- New credential rows are written as ciphertext only; legacy rows keep their value.
ALTER TABLE public.rag_tenant_credentials
  ALTER COLUMN api_key DROP NOT NULL;

-- 2. Unique membership per (tenant_id, email), skipped when an equivalent
--    unique index already exists (e.g. the legacy `unique_tenant_email`).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    WHERE i.indrelid = 'public.rag_tenant_members'::regclass
      AND i.indisunique
      AND i.indnkeyatts = 2
      AND (SELECT a.attname FROM pg_attribute a
           WHERE a.attrelid = i.indrelid AND a.attnum = i.indkey[0]) IN ('tenant_id', 'email')
      AND (SELECT a.attname FROM pg_attribute a
           WHERE a.attrelid = i.indrelid AND a.attnum = i.indkey[1]) IN ('tenant_id', 'email')
  ) THEN
    ALTER TABLE public.rag_tenant_members
      ADD CONSTRAINT rag_tenant_members_tenant_id_email_key UNIQUE (tenant_id, email);
  END IF;
END $$;
