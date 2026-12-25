import { supabase } from '@/data/supabase';
import { decryptSecret, encryptSecret, hashSecret } from '@/lib/secretBox';

interface TenantKeyRow {
  api_key?: string | null;
  api_key_hash?: string | null;
  api_key_ciphertext?: string | null;
}

export interface StoredTenantKey {
  apiKey: string;
  isLegacy: boolean;
}

/**
 * Reads a workspace key from `rag_tenants`, then `rag_tenant_credentials`.
 * Encrypted material always wins; plaintext is only a legacy migration path.
 */
export async function loadTenantApiKey(tenantId: string): Promise<StoredTenantKey | null> {
  if (!supabase || !tenantId) return null;

  for (const table of ['rag_tenants', 'rag_tenant_credentials'] as const) {
    const { data } = await supabase
      .from(table)
      .select('api_key, api_key_hash, api_key_ciphertext')
      .eq('tenant_id', tenantId)
      .maybeSingle();

    const row = (data as TenantKeyRow | null) ?? null;
    if (row?.api_key_ciphertext) {
      try {
        return { apiKey: decryptSecret(row.api_key_ciphertext), isLegacy: false };
      } catch (err) {
        console.warn(`Could not decrypt ${table} workspace key:`, err);
      }
    }

    const legacy = (row?.api_key || '').trim();
    if (legacy) {
      return { apiKey: legacy, isLegacy: true };
    }
  }

  return null;
}

/**
 * Persists a workspace key as AES-256-GCM ciphertext plus a SHA-256 hash.
 * The plaintext `api_key` column is always cleared. Returns false when the
 * canonical tenant row could not be written so callers can fail loudly.
 */
export async function persistTenantApiKey(params: {
  tenantId: string;
  apiKey: string;
  planTier?: string | null;
  workspaceName?: string | null;
  nowIso?: string;
}): Promise<boolean> {
  if (!supabase) return false;

  const nowIso = params.nowIso ?? new Date().toISOString();
  const apiKeyHash = hashSecret(params.apiKey);
  const apiKeyCiphertext = encryptSecret(params.apiKey);

  const tenantRow: Record<string, unknown> = {
    tenant_id: params.tenantId,
    api_key: '',
    api_key_hash: apiKeyHash,
    api_key_ciphertext: apiKeyCiphertext,
    updated_at: nowIso,
  };
  if (params.planTier) tenantRow.plan_tier = params.planTier;
  if (params.workspaceName) tenantRow.name = params.workspaceName;

  const { error: tenantErr } = await supabase
    .from('rag_tenants')
    .upsert(tenantRow, { onConflict: 'tenant_id' });
  if (tenantErr) {
    console.error('RAG tenant key persistence failed:', tenantErr.message);
    return false;
  }

  const { error: credErr } = await supabase.from('rag_tenant_credentials').upsert(
    {
      tenant_id: params.tenantId,
      api_key: '',
      api_key_hash: apiKeyHash,
      api_key_ciphertext: apiKeyCiphertext,
      updated_at: nowIso,
    },
    { onConflict: 'tenant_id' }
  );
  if (credErr) {
    console.error('RAG tenant credential persistence failed:', credErr.message);
    return false;
  }

  return true;
}

/**
 * Clears stored workspace key material after the engine has revoked the key,
 * so reactivation must mint a fresh engine-issued key instead of reusing a
 * revoked one.
 */
export async function clearStoredTenantKey(
  tenantId: string,
  nowIso = new Date().toISOString()
): Promise<void> {
  if (!supabase || !tenantId) return;
  const cleared = {
    api_key: '',
    api_key_hash: '',
    api_key_ciphertext: null,
    updated_at: nowIso,
  };
  await supabase.from('rag_tenants').update(cleared).eq('tenant_id', tenantId);
  await supabase.from('rag_tenant_credentials').update(cleared).eq('tenant_id', tenantId);
}

/** Removes the legacy plaintext key from `client_scopes.metadata`. */
export function stripLegacyRetrieverKey(metadata: unknown): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  const rest = { ...(metadata as Record<string, unknown>) };
  delete rest.retriever_api_key;
  return rest;
}
