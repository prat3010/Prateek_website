import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import {
  deactivateRetrieverEngineTenant,
  ensureRetrieverEngineTenant,
  ProvisioningError,
  rotateRetrieverEngineTenantKey,
} from '@/lib/retrieverProvision';
import { clearStoredTenantKey } from '@/lib/ragTenantKeys';
import { decryptSecret, encryptSecret, hashSecret } from '@/lib/secretBox';
import { getVerifiedSessionUser } from '@/lib/sessionVerify';

interface SessionUser {
  id: string;
  email: string;
}

interface TenantMember {
  tenant_id: string;
  role: string;
  email: string;
  user_id: string | null;
}

interface TenantRow {
  tenant_id: string;
  name?: string | null;
  plan_tier?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
  api_key?: string | null;
  api_key_hash?: string | null;
  api_key_ciphertext?: string | null;
}

interface SubscriptionRow {
  plan_tier?: string | null;
  is_active?: boolean | null;
  razorpay_subscription_id?: string | null;
  current_period_end?: string | null;
}

interface CredentialRow {
  api_key?: string | null;
  api_key_hash?: string | null;
  api_key_ciphertext?: string | null;
  updated_at?: string | null;
}

// Engine workspace keys are finite-lived (default 90 days). Rotate well before
// expiry so owners keep receiving a working key from this endpoint.
const ENGINE_KEY_ROTATION_AGE_MS = 60 * 24 * 60 * 60 * 1000;

function isStoredKeyDueForRotation(
  tenant: TenantRow | null,
  credentials: CredentialRow | null
): boolean {
  const stamp = credentials?.updated_at || tenant?.updated_at;
  if (!stamp) return false;
  const parsed = new Date(stamp).getTime();
  if (!Number.isFinite(parsed)) return false;
  return Date.now() - parsed >= ENGINE_KEY_ROTATION_AGE_MS;
}

function isProvisioningError(err: unknown): err is ProvisioningError {
  if (typeof ProvisioningError === 'function' && err instanceof ProvisioningError) {
    return true;
  }
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { name?: unknown }).name === 'ProvisioningError'
  );
}

function resolveWorkspaceState(tenant: TenantRow | null, sub: SubscriptionRow | null) {
  const activePlanTier = sub?.plan_tier || tenant?.plan_tier || 'starter';
  const periodEndMs = sub?.current_period_end
    ? new Date(sub.current_period_end).getTime()
    : Number.NaN;
  const isPeriodExpired = Number.isFinite(periodEndMs) && periodEndMs <= Date.now();
  const isSubActive = Boolean(sub?.is_active ?? tenant?.is_active ?? true) && !isPeriodExpired;
  const hasPaidRazorpaySub = Boolean(
    sub?.razorpay_subscription_id && String(sub.razorpay_subscription_id).trim() !== ''
  );
  const isPaidSubscription =
    isSubActive && (hasPaidRazorpaySub || (activePlanTier !== 'starter' && activePlanTier !== 'free'));

  const createdAtMs = tenant?.created_at ? new Date(tenant.created_at).getTime() : Date.now();
  const elapsedDays = Math.floor((Date.now() - createdAtMs) / (1000 * 60 * 60 * 24));

  let trialDaysRemaining = 7;
  if (!isSubActive) {
    trialDaysRemaining = 0;
  } else if (isPaidSubscription) {
    trialDaysRemaining = 365;
  } else {
    trialDaysRemaining = Math.max(0, 7 - elapsedDays);
  }

  const isExpired = !isSubActive || (!isPaidSubscription && trialDaysRemaining <= 0);

  return { activePlanTier, isSubActive, isPaidSubscription, isExpired, trialDaysRemaining };
}

async function findMembership(
  sessionUser: SessionUser,
  requestedTenantId: string | null
): Promise<TenantMember | null> {
  if (!supabase) return null;

  let memberQuery = supabase
    .from('rag_tenant_members')
    .select('tenant_id, role, email, user_id');

  if (requestedTenantId) {
    memberQuery = memberQuery.eq('tenant_id', requestedTenantId);
  }

  const { data } = await memberQuery
    .or(`user_id.eq.${sessionUser.id},email.eq.${sessionUser.email}`)
    .limit(1)
    .maybeSingle();

  return (data as TenantMember | null) ?? null;
}

async function loadTenant(tenantId: string): Promise<TenantRow | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('rag_tenants').select('*').eq('tenant_id', tenantId).maybeSingle();
  return (data as TenantRow | null) ?? null;
}

async function loadSubscription(tenantId: string): Promise<SubscriptionRow | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('rag_subscriptions')
    .select('*')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  return (data as SubscriptionRow | null) ?? null;
}

async function loadCredentials(tenantId: string): Promise<CredentialRow | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('rag_tenant_credentials')
    .select('api_key, api_key_hash, api_key_ciphertext, updated_at')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  return (data as CredentialRow | null) ?? null;
}

/** Reads the stored workspace key, preferring encrypted material over legacy plaintext. */
async function loadStoredApiKey(
  tenant: TenantRow | null,
  credentials: CredentialRow | null
): Promise<{ apiKey: string; isLegacy: boolean }> {
  if (tenant?.api_key_ciphertext) {
    return { apiKey: decryptSecret(tenant.api_key_ciphertext), isLegacy: false };
  }
  if (credentials?.api_key_ciphertext) {
    return { apiKey: decryptSecret(credentials.api_key_ciphertext), isLegacy: false };
  }
  const legacy = (tenant?.api_key || credentials?.api_key || '').trim();
  return { apiKey: legacy, isLegacy: Boolean(legacy) };
}

async function persistWorkspaceKey(params: {
  tenantId: string;
  previousTenantId: string;
  planTier: string;
  apiKey: string;
  nowIso: string;
}): Promise<void> {
  if (!supabase) return;

  const { tenantId, previousTenantId, planTier, apiKey, nowIso } = params;
  const apiKeyHash = hashSecret(apiKey);
  const apiKeyCiphertext = encryptSecret(apiKey);
  const tenantChanged = tenantId !== previousTenantId;

  const tenantUpdate: Record<string, unknown> = {
    api_key: '',
    api_key_hash: apiKeyHash,
    api_key_ciphertext: apiKeyCiphertext,
    plan_tier: planTier,
    updated_at: nowIso,
  };
  if (tenantChanged) {
    tenantUpdate.tenant_id = tenantId;
  }

  const { error: tenantErr } = await supabase
    .from('rag_tenants')
    .update(tenantUpdate)
    .eq('tenant_id', previousTenantId);
  if (tenantErr) {
    console.warn('RAG tenant key reconciliation warning:', tenantErr.message);
  }

  if (tenantChanged) {
    await supabase
      .from('rag_subscriptions')
      .update({ tenant_id: tenantId, updated_at: nowIso })
      .eq('tenant_id', previousTenantId);
  }

  const { error: credErr } = await supabase.from('rag_tenant_credentials').upsert(
    {
      tenant_id: tenantId,
      api_key: '',
      api_key_hash: apiKeyHash,
      api_key_ciphertext: apiKeyCiphertext,
      updated_at: nowIso,
    },
    { onConflict: 'tenant_id' }
  );
  if (credErr) {
    console.warn('RAG tenant credential reconciliation warning:', credErr.message);
  }
}

export async function GET(req: Request) {
  try {
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase client unavailable' }, { status: 503 });
    }

    const sessionUser = await getVerifiedSessionUser(req);
    if (!sessionUser) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const requestedTenantId = searchParams.get('tenantId');

    const member = await findMembership(sessionUser, requestedTenantId);
    if (!member) {
      return NextResponse.json(
        { error: 'No RAG workspace is provisioned for this account. Provision one with POST /api/rag/tenant.' },
        { status: 404 }
      );
    }

    const tenant = await loadTenant(member.tenant_id);
    const sub = await loadSubscription(member.tenant_id);
    const credentials = await loadCredentials(member.tenant_id);
    const state = resolveWorkspaceState(tenant, sub);
    const hasApiKey =
      !state.isExpired &&
      Boolean(
        tenant?.api_key_hash ||
          tenant?.api_key_ciphertext ||
          tenant?.api_key ||
          credentials?.api_key_hash ||
          credentials?.api_key_ciphertext ||
          credentials?.api_key
      );

    return NextResponse.json({
      tenantId: member.tenant_id,
      userId: sessionUser.id,
      email: sessionUser.email,
      role: member.role,
      planTier: state.activePlanTier,
      name: tenant?.name || 'My Workspace',
      isActive: state.isSubActive,
      isPaidSubscription: state.isPaidSubscription,
      isExpired: state.isExpired,
      hasApiKey,
      currentPeriodEnd: sub?.current_period_end || null,
      trialDaysRemaining: state.trialDaysRemaining,
      createdAt: tenant?.created_at || null,
      availableWorkspaces: [{ tenantId: member.tenant_id, role: member.role }],
    });
  } catch (err: unknown) {
    console.error('Get RAG Tenant API error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase client unavailable' }, { status: 503 });
    }

    const sessionUser = await getVerifiedSessionUser(req);
    if (!sessionUser) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const requestedTenantId = searchParams.get('tenantId');
    const nowIso = new Date().toISOString();

    const member = await findMembership(sessionUser, requestedTenantId);

    // 1. Existing membership: reconcile engine provisioning and return the stored key.
    if (member) {
      const tenant = await loadTenant(member.tenant_id);
      const sub = await loadSubscription(member.tenant_id);
      const state = resolveWorkspaceState(tenant, sub);

      // H5: expired workspaces never provision/reactivate the engine and never
      // receive key material. Best-effort deactivate + revoke before clearing keys.
      if (state.isExpired) {
        try {
          await deactivateRetrieverEngineTenant({ tenantId: member.tenant_id });
        } catch (deactivateErr) {
          console.warn('Expired workspace engine deactivation warning:', deactivateErr);
        }
        await clearStoredTenantKey(member.tenant_id, nowIso);

        return NextResponse.json({
          tenantId: member.tenant_id,
          userId: sessionUser.id,
          email: sessionUser.email,
          role: member.role,
          planTier: state.activePlanTier,
          name: tenant?.name || 'My Workspace',
          isActive: false,
          isPaidSubscription: false,
          isExpired: true,
          hasApiKey: false,
          currentPeriodEnd: sub?.current_period_end || null,
          trialDaysRemaining: 0,
          createdAt: tenant?.created_at || null,
          availableWorkspaces: [{ tenantId: member.tenant_id, role: member.role }],
        });
      }

      const credentials = await loadCredentials(member.tenant_id);
      let tenantId = member.tenant_id;
      const stored = await loadStoredApiKey(tenant, credentials);
      let apiKey = stored.apiKey;

      // H13: raw workspace keys are only returned to workspace owners.
      // Non-owners (admin/member seats) cannot read or cause minting of the
      // shared engine admin key via this endpoint.
      if (member.role !== 'owner') {
        return NextResponse.json({
          tenantId: member.tenant_id,
          userId: sessionUser.id,
          email: sessionUser.email,
          role: member.role,
          planTier: state.activePlanTier,
          name: tenant?.name || 'My Workspace',
          isActive: state.isSubActive,
          isPaidSubscription: state.isPaidSubscription,
          isExpired: state.isExpired,
          hasApiKey: Boolean(apiKey),
          currentPeriodEnd: sub?.current_period_end || null,
          trialDaysRemaining: state.trialDaysRemaining,
          createdAt: tenant?.created_at || null,
          availableWorkspaces: [{ tenantId: member.tenant_id, role: member.role }],
        });
      }

      if (!apiKey || tenantId.startsWith('tenant_')) {
        const provisioned = await ensureRetrieverEngineTenant({
          existingTenantId: tenantId,
          existingApiKey: apiKey || null,
          workspaceName: tenant?.name || `${sessionUser.email.split('@')[0]}'s Workspace`,
          planTier: state.activePlanTier,
        });

        tenantId = provisioned.tenantId;
        apiKey = provisioned.apiKey;
        await persistWorkspaceKey({
          tenantId,
          previousTenantId: member.tenant_id,
          planTier: state.activePlanTier,
          apiKey,
          nowIso,
        });
      } else if (isStoredKeyDueForRotation(tenant, credentials)) {
        try {
          const rotated = await rotateRetrieverEngineTenantKey(tenantId);
          if (rotated.rotated && rotated.apiKey) {
            apiKey = rotated.apiKey;
            await persistWorkspaceKey({
              tenantId,
              previousTenantId: member.tenant_id,
              planTier: state.activePlanTier,
              apiKey,
              nowIso,
            });
          }
        } catch (rotateErr) {
          console.warn('Workspace API key rotation warning:', rotateErr);
        }
      } else if (stored.isLegacy) {
        // Opportunistically replace a legacy plaintext key with encrypted material.
        await persistWorkspaceKey({
          tenantId,
          previousTenantId: member.tenant_id,
          planTier: state.activePlanTier,
          apiKey,
          nowIso,
        });
      }

      if (!member.user_id) {
        await supabase
          .from('rag_tenant_members')
          .update({ user_id: sessionUser.id, updated_at: nowIso })
          .eq('tenant_id', tenantId)
          .eq('email', member.email);
      }

      return NextResponse.json({
        tenantId,
        userId: sessionUser.id,
        email: sessionUser.email,
        role: member.role,
        planTier: state.activePlanTier,
        name: tenant?.name || 'My Workspace',
        isActive: state.isSubActive,
        isPaidSubscription: state.isPaidSubscription,
        isExpired: state.isExpired,
        hasApiKey: true,
        apiKey,
        currentPeriodEnd: sub?.current_period_end || null,
        trialDaysRemaining: state.trialDaysRemaining,
        createdAt: tenant?.created_at || null,
        availableWorkspaces: [{ tenantId, role: member.role }],
      });
    }

    // 2. No membership: provision the engine tenant first, then persist rows.
    const displayName = sessionUser.email.split('@')[0];
    const workspaceName = `${displayName}'s Workspace`;

    const provisioned = await ensureRetrieverEngineTenant({
      workspaceName,
      planTier: 'starter',
    });

    const apiKeyHash = hashSecret(provisioned.apiKey);
    const apiKeyCiphertext = encryptSecret(provisioned.apiKey);

    const { error: tenantErr } = await supabase.from('rag_tenants').insert({
      tenant_id: provisioned.tenantId,
      name: workspaceName,
      plan_tier: 'starter',
      api_key_hash: apiKeyHash,
      api_key_ciphertext: apiKeyCiphertext,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    });

    if (tenantErr && tenantErr.code !== '23505') {
      console.error('Bootstrapping rag_tenants failed:', tenantErr.message);
      return NextResponse.json({ error: 'Could not persist the workspace record.' }, { status: 500 });
    }

    const { error: credErr } = await supabase.from('rag_tenant_credentials').upsert(
      {
        tenant_id: provisioned.tenantId,
        api_key_hash: apiKeyHash,
        api_key_ciphertext: apiKeyCiphertext,
        created_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    );
    if (credErr) {
      console.warn('Bootstrapping rag_tenant_credentials warning:', credErr.message);
    }

    const { error: memberErr } = await supabase.from('rag_tenant_members').insert({
      tenant_id: provisioned.tenantId,
      user_id: sessionUser.id,
      email: sessionUser.email,
      role: 'owner',
      created_at: nowIso,
      updated_at: nowIso,
    });

    if (memberErr && memberErr.code !== '23505') {
      console.warn('Bootstrapping rag_tenant_members warning:', memberErr.message);
    }

    // Seed baseline starter subscription record
    await supabase.from('rag_subscriptions').upsert(
      {
        tenant_id: provisioned.tenantId,
        plan_tier: 'starter',
        monthly_token_limit: 250000,
        api_key_hash: apiKeyHash,
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    );

    return NextResponse.json({
      tenantId: provisioned.tenantId,
      userId: sessionUser.id,
      email: sessionUser.email,
      role: 'owner',
      planTier: 'starter',
      name: workspaceName,
      isActive: true,
      isPaidSubscription: false,
      isExpired: false,
      hasApiKey: true,
      apiKey: provisioned.apiKey,
      trialDaysRemaining: 7,
      createdAt: nowIso,
    });
  } catch (err: unknown) {
    if (isProvisioningError(err)) {
      console.error(
        'RAG tenant provisioning failed:',
        err.message,
        err.upstreamStatus ?? 'no upstream status'
      );
      return NextResponse.json(
        {
          error: `${err.message} No workspace data was saved. Retry shortly; if the problem persists, contact support.`,
          upstreamStatus: err.upstreamStatus,
        },
        { status: 503 }
      );
    }

    console.error('Provision RAG Tenant API error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
