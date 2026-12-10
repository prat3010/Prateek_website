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
}

export interface EnsureRetrieverTenantResult {
  tenantId: string;
  apiKey: string;
  apiKeyHash: string;
  provisionedOnEngine: boolean;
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
        // Sync tier (best-effort; ignores 405 if older engine is deployed)
        await fetch(`${retrieverApiUrl}/v1/admin/tenants/${existingTenantId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Admin-Master-Key': adminKey,
          },
          body: JSON.stringify({ tier: engineTier, is_active: true }),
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
