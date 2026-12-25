import crypto from 'crypto';
import { hashSecret } from '@/lib/secretBox';

function mapPlanTierToEngineTier(planTier: string): 'standard' | 'premium' | 'enterprise' {
  const normalized = (planTier || 'starter').toLowerCase().trim();
  if (normalized === 'business' || normalized === 'enterprise') {
    return 'enterprise';
  }
  if (normalized === 'pro' || normalized === 'growth') {
    return 'premium';
  }
  return 'standard';
}

/**
 * Raised when the Retriever engine cannot provision or issue a workspace key.
 * `upstreamStatus` is the engine's HTTP status when one was received, and the
 * message is safe to surface to API callers.
 */
export class ProvisioningError extends Error {
  readonly upstreamStatus: number | null;
  readonly status: number | null;

  constructor(message: string, upstreamStatus: number | null = null) {
    super(message);
    this.name = 'ProvisioningError';
    this.upstreamStatus = upstreamStatus;
    this.status = upstreamStatus;
  }
}

export interface EnsureRetrieverTenantOptions {
  existingTenantId?: string | null;
  existingApiKey?: string | null;
  workspaceName: string;
  planTier: string;
  /** Desired engine activation state; defaults to true for active provisioning paths. */
  isActive?: boolean;
}

export interface EnsureRetrieverTenantResult {
  tenantId: string;
  apiKey: string;
  apiKeyHash: string;
  provisionedOnEngine: boolean;
}

export interface DeactivateRetrieverTenantResult {
  deactivated: boolean;
  revokedKeyCount: number;
}

/**
 * Ensures that a tenant exists on the Retriever OCI backend (rag.prateeq.in)
 * and that a live workspace API key (`ret_live_...`) was issued by that engine.
 *
 * Throws `ProvisioningError` when the engine is unreachable, rejects the
 * request, or fails to return a key. It never fabricates a local key.
 */
export async function ensureRetrieverEngineTenant(
  options: EnsureRetrieverTenantOptions
): Promise<EnsureRetrieverTenantResult> {
  const { existingTenantId, existingApiKey, workspaceName, planTier } = options;
  const shouldActivate = options.isActive !== false;
  const engineTier = mapPlanTierToEngineTier(planTier);
  const retrieverApiUrl = (process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in').replace(/\/$/, '');
  const adminKey = process.env.RETRIEVER_ADMIN_KEY || process.env.ADMIN_MASTER_KEY;

  if (!adminKey) {
    throw new ProvisioningError('Retriever engine admin credentials are not configured.');
  }

  const isLegacySyntheticId = Boolean(existingTenantId?.startsWith('tenant_'));
  let resolvedTenantId =
    existingTenantId && !isLegacySyntheticId ? existingTenantId : crypto.randomUUID();
  let resolvedApiKey = existingApiKey?.trim() || '';
  let provisionedOnEngine = false;

  try {
    // 1. If we already have an existing ID, check if it exists on the OCI engine
    let existsOnEngine = false;
    if (existingTenantId && !isLegacySyntheticId) {
      const checkRes = await fetch(`${retrieverApiUrl}/v1/admin/tenants/${existingTenantId}`, {
        method: 'GET',
        headers: { 'X-Admin-Master-Key': adminKey },
      });
      existsOnEngine = checkRes.ok;

      if (existsOnEngine) {
        provisionedOnEngine = true;
        // Sync tier/activation (best-effort; ignores 405 if older engine is deployed).
        // Never force `is_active: true` when the caller asked for an inactive state.
        await fetch(`${retrieverApiUrl}/v1/admin/tenants/${existingTenantId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-Master-Key': adminKey,
          },
          body: JSON.stringify({ tier: engineTier, is_active: shouldActivate }),
        }).catch(() => {});
      }
    }

    // 2. If tenant does not exist on OCI engine yet, provision it via POST /v1/tenants
    if (!existsOnEngine) {
      if (existingTenantId) {
        // The stored key belonged to a tenant that is not present on the engine.
        resolvedApiKey = '';
      }

      const provRes = await fetch(`${retrieverApiUrl}/v1/tenants`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Master-Key': adminKey,
        },
        body: JSON.stringify({
          name: workspaceName,
          tier: engineTier,
          isolation_level: 'logical',
        }),
      });

      if (!provRes.ok) {
        throw new ProvisioningError(
          `Retriever engine rejected tenant provisioning (HTTP ${provRes.status}).`,
          provRes.status
        );
      }

      const provData = await provRes.json();
      const newEngineId = provData?.tenantId || provData?.tenant?.id;
      if (!newEngineId) {
        throw new ProvisioningError('Retriever engine did not return a tenant ID.', provRes.status);
      }

      resolvedTenantId = newEngineId;
      if (provData?.raw_api_key || provData?.apiKey) {
        resolvedApiKey = provData.raw_api_key || provData.apiKey;
      }
      provisionedOnEngine = true;
    }

    // 3. If the tenant is now on the OCI engine and we don't have a stored raw API key, mint one
    if (provisionedOnEngine && !resolvedApiKey) {
      const keyRes = await fetch(`${retrieverApiUrl}/v1/admin/tenants/${resolvedTenantId}/api-keys`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Master-Key': adminKey,
        },
        body: JSON.stringify({
          name: 'Default Workspace Key',
          role: 'admin',
        }),
      });

      if (!keyRes.ok) {
        throw new ProvisioningError(
          `Retriever engine could not issue an API key (HTTP ${keyRes.status}).`,
          keyRes.status
        );
      }

      const keyData = await keyRes.json();
      const mintedKey = keyData?.apiKey || keyData?.raw_api_key;
      if (!mintedKey) {
        throw new ProvisioningError('Retriever engine did not return an API key.', keyRes.status);
      }
      resolvedApiKey = mintedKey;
    }
  } catch (err) {
    if (err instanceof ProvisioningError) {
      throw err;
    }
    throw new ProvisioningError('Retriever engine is unreachable.');
  }

  if (!resolvedApiKey) {
    throw new ProvisioningError('Retriever engine did not issue a workspace API key.');
  }

  return {
    tenantId: resolvedTenantId,
    apiKey: resolvedApiKey,
    apiKeyHash: hashSecret(resolvedApiKey),
    provisionedOnEngine,
  };
}

/**
 * Suspends a Retriever engine tenant and revokes all of its API keys.
 * Used on subscription cancel/halt/pause and expiry so a cancelled workspace
 * can no longer authenticate directly against the engine.
 */
export async function deactivateRetrieverEngineTenant(
  tenantIdOrOptions: string | null | undefined | { tenantId?: string | null }
): Promise<DeactivateRetrieverTenantResult> {
  const rawTenantId =
    typeof tenantIdOrOptions === 'string'
      ? tenantIdOrOptions
      : tenantIdOrOptions?.tenantId;
  const tenantId = rawTenantId?.trim();
  if (!tenantId || tenantId.startsWith('tenant_')) {
    return { deactivated: false, revokedKeyCount: 0 };
  }

  const retrieverApiUrl = (process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in').replace(/\/$/, '');
  const adminKey = process.env.RETRIEVER_ADMIN_KEY || process.env.ADMIN_MASTER_KEY;
  if (!adminKey) {
    throw new ProvisioningError('Retriever engine admin credentials are not configured.');
  }

  const authHeaders = { 'X-Admin-Master-Key': adminKey };
  try {
    const patchRes = await fetch(
      `${retrieverApiUrl}/v1/admin/tenants/${encodeURIComponent(tenantId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ is_active: false }),
      }
    );
    if (patchRes.status === 404) {
      return { deactivated: false, revokedKeyCount: 0 };
    }
    if (!patchRes.ok) {
      throw new ProvisioningError(
        `Retriever engine rejected tenant deactivation (HTTP ${patchRes.status}).`,
        patchRes.status
      );
    }

    let revokedKeyCount = 0;
    const listRes = await fetch(
      `${retrieverApiUrl}/v1/admin/tenants/${encodeURIComponent(tenantId)}/api-keys`,
      { method: 'GET', headers: authHeaders }
    );
    if (!listRes.ok) {
      if (listRes.status !== 404) {
        throw new ProvisioningError(
          `Retriever engine rejected API key listing (HTTP ${listRes.status}).`,
          listRes.status
        );
      }
    } else {
      const listData = await listRes.json().catch(() => null);
      const keys: Array<Record<string, unknown>> = Array.isArray(listData)
        ? (listData as Array<Record<string, unknown>>)
        : Array.isArray((listData as { items?: unknown } | null)?.items)
          ? ((listData as { items: Array<Record<string, unknown>> }).items)
          : [];
      for (const key of keys) {
        const keyId = key?.keyId || key?.key_id || key?.id;
        if (!keyId) continue;
        const revokeRes = await fetch(
          `${retrieverApiUrl}/v1/admin/tenants/${encodeURIComponent(tenantId)}/api-keys/${encodeURIComponent(String(keyId))}`,
          { method: 'DELETE', headers: authHeaders }
        );
        if (!revokeRes.ok && revokeRes.status !== 404) {
          throw new ProvisioningError(
            `Retriever engine rejected API key revocation (HTTP ${revokeRes.status}).`,
            revokeRes.status
          );
        }
        revokedKeyCount++;
      }
    }

    return { deactivated: true, revokedKeyCount };
  } catch (err) {
    if (err instanceof ProvisioningError) {
      throw err;
    }
    throw new ProvisioningError('Retriever engine is unreachable while deactivating tenant.');
  }
}
