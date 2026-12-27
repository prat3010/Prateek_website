import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';

type Row = Record<string, unknown>;
type Filter = { col: string; val: unknown };
type UpdateRecord = { table: string; payload: Row; filters: Filter[] };

const mocks = vi.hoisted(() => {
  const state = {
    tables: new Map<string, Row | null>(),
    selects: [] as Array<{ table: string; filters: Filter[] }>,
    updates: [] as UpdateRecord[],
    upserts: [] as Array<{ table: string; payload: Row }>,
    inserts: [] as Array<{ table: string; payload: Row }>,
    deletes: [] as Array<{ table: string; filters: Filter[] }>,
    fetches: [] as Array<{ url: string; method: string; body: unknown }>,
    razorpayCancelStatus: 200,
  };

  const reset = () => {
    state.tables.clear();
    state.selects = [];
    state.updates = [];
    state.upserts = [];
    state.inserts = [];
    state.deletes = [];
    state.fetches = [];
    state.razorpayCancelStatus = 200;
  };

  const fromFn = vi.fn((table: string) => {
    type Action = 'select' | 'insert' | 'upsert' | 'update' | 'delete';
    let action: Action = 'select';
    let payload: Row | null = null;
    const filters: Filter[] = [];
    let recorded = false;

    const record = () => {
      if (recorded) return;
      recorded = true;
      if (action === 'update') state.updates.push({ table, payload: payload || {}, filters: [...filters] });
      else if (action === 'upsert') state.upserts.push({ table, payload: payload || {} });
      else if (action === 'insert') state.inserts.push({ table, payload: payload || {} });
      else if (action === 'delete') state.deletes.push({ table, filters: [...filters] });
    };

    const query: Record<string, unknown> = {};
    query.select = vi.fn((..._args: unknown[]) => {
      void _args;
      return query;
    });
    query.eq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, val });
      return query;
    });
    query.or = vi.fn((..._args: unknown[]) => {
      void _args;
      return query;
    });
    query.limit = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.maybeSingle = vi.fn(async () => {
      if (action === 'select') {
        state.selects.push({ table, filters: [...filters] });
        return { data: state.tables.get(table) ?? null, error: null };
      }
      record();
      return { data: null, error: null };
    });
    query.insert = vi.fn((p: Row) => {
      action = 'insert';
      payload = p;
      return query;
    });
    query.upsert = vi.fn((p: Row) => {
      action = 'upsert';
      payload = p;
      return query;
    });
    query.update = vi.fn((p: Row) => {
      action = 'update';
      payload = p;
      return query;
    });
    query.delete = vi.fn(() => {
      action = 'delete';
      return query;
    });
    query.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (action === 'select') {
        state.selects.push({ table, filters: [...filters] });
        const row = state.tables.get(table) ?? null;
        return Promise.resolve({ data: row ? [row] : [], error: null }).then(resolve, reject);
      }
      record();
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    };
    return query;
  });

  const supabase = {
    from: fromFn,
    rpc: vi.fn(async () => ({ data: null, error: null })),
  };

  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = String(init?.method || 'GET').toUpperCase();
    let body: unknown = null;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    state.fetches.push({ url, method, body });

    if (url.includes('api.razorpay.com')) {
      return new Response(JSON.stringify({ status: 'cancelled' }), {
        status: state.razorpayCancelStatus,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.endsWith('/api-keys') && method === 'GET') {
      return new Response(JSON.stringify([{ keyId: 'key_h5_1', status: 'active' }]), { status: 200 });
    }
    if (url.includes('/api-keys/') && method === 'DELETE') {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url.includes('/v1/admin/tenants/') && method === 'PATCH') {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  return { state, reset, fromFn, supabase, fetchFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return mocks.supabase;
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => 'owner@example.com'),
  getVerifiedSessionUser: vi.fn(async () => ({ id: 'user-1', email: 'owner@example.com' })),
}));

vi.mock('@/lib/subscriptionPlans', () => ({
  resolvePlanSpecAsync: vi.fn(async (id: string) => ({
    planKey: String(id || 'pro_inr'),
    tier: 'pro',
    name: 'Pro',
    canonicalName: 'Pro',
    amount: 99900,
    currency: 'INR',
    formattedPrice: 'INR 999',
    isCarePlan: false,
  })),
}));

vi.mock('@/lib/clientOrder', () => ({
  resolveMaintenancePlanKey: vi.fn(() => 'care_standard_inr'),
}));

vi.mock('@/lib/pricing', () => ({
  getSettlementFxRate: () => 85,
  mergeChangeOrderIntoScope: vi.fn(),
}));

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn(async () => null),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPaymentConfirmationNotifications: vi.fn(async () => true),
  sendRetrieverSubscriptionNotifications: vi.fn(async () => true),
  sendFinalBalanceSettlementNotifications: vi.fn(async () => true),
  sendPlaygroundFulfillmentEmail: vi.fn(async () => true),
}));

vi.mock('@/lib/playgroundCommerce', () => ({
  claimAndSettlePlaygroundOrder: vi.fn(),
  generatePlaygroundLicenseKey: vi.fn(() => 'license-key'),
  inviteCustomerToGitHubRepo: vi.fn(),
  recordPlaygroundAffiliateCommission: vi.fn(),
  resolvePlaygroundTierPackage: vi.fn(() => ({ packageKey: 'package.zip', licenseType: 'commercial_single' })),
}));

vi.mock('@/data/playgroundItems', () => ({
  getPlaygroundItemBySlug: vi.fn(() => null),
}));

import { POST as cancelPOST } from '@/app/api/client/cancel-razorpay-subscription/route';
import { GET as tenantGET, POST as tenantPOST } from '@/app/api/rag/tenant/route';
import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';

const WEBHOOK_SECRET = 'h5_webhook_secret';

function signedWebhookRequest(event: string, eventId: string, payload: Record<string, unknown>) {
  const body = {
    event,
    event_id: eventId,
    payload,
  };
  const rawBody = JSON.stringify(body);
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  return new Request('http://localhost/api/webhooks/razorpay', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signature,
    },
    body: rawBody,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset();
  vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_key');
  vi.stubEnv('RAZORPAY_KEY_SECRET', 'rzp_test_secret');
  vi.stubEnv('RETRIEVER_ADMIN_KEY', 'retriever_admin_secret');
  vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', WEBHOOK_SECRET);
  vi.stubEnv('RAG_KEY_ENCRYPTION_KEY', Buffer.alloc(32, 9).toString('base64'));
  vi.stubGlobal('fetch', mocks.fetchFn);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('H5 cancel-razorpay-subscription', () => {
  it('returns 404 and never calls Razorpay when an owned tenant or scope has no stored subscription ID', async () => {
    mocks.state.tables.set('rag_tenant_members', {
      tenant_id: 'own-tenant',
      role: 'owner',
      email: 'owner@example.com',
      user_id: 'user-1',
    });
    mocks.state.tables.set('rag_subscriptions', {
      tenant_id: 'own-tenant',
      razorpay_subscription_id: null,
    });

    const tenantReq = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ tenantId: 'own-tenant', subscriptionId: 'sub_victim_999' }),
    });
    const tenantRes = await cancelPOST(tenantReq);
    expect(tenantRes.status).toBe(404);
    expect(mocks.state.fetches).toHaveLength(0);
    expect(mocks.state.updates).toHaveLength(0);

    mocks.reset();
    mocks.state.tables.set('client_scopes', {
      id: 'scope-own',
      scope_code: 'SCOPE-OWN',
      client_email: 'owner@example.com',
      maintenance_subscription_id: '',
      metadata: {},
    });

    const scopeReq = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-OWN', subscriptionId: 'sub_victim_999' }),
    });
    const scopeRes = await cancelPOST(scopeReq);
    expect(scopeRes.status).toBe(404);
    expect(mocks.state.fetches).toHaveLength(0);
    expect(mocks.state.updates).toHaveLength(0);
  });

  it('aborts with 502 and no local DB mutation when Razorpay cancel returns 5xx', async () => {
    mocks.state.tables.set('client_scopes', {
      id: 'scope-owned',
      scope_code: 'SCOPE-H5',
      client_email: 'owner@example.com',
      maintenance_subscription_id: 'sub_owned_777',
      metadata: {},
    });
    mocks.state.razorpayCancelStatus = 500;

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-H5' }),
    });
    const res = await cancelPOST(req);
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain('No local changes were made');
    expect(mocks.state.updates).toHaveLength(0);
    expect(mocks.state.upserts).toHaveLength(0);
    expect(mocks.state.fetches.every((call) => call.url.includes('api.razorpay.com'))).toBe(true);
  });

  it('deactivates the engine tenant, revokes keys, and resets SaaS plan tier after provider 2xx', async () => {
    mocks.state.tables.set('rag_tenant_members', {
      tenant_id: 'tenant-h5-cancel',
      role: 'owner',
      email: 'owner@example.com',
      user_id: 'user-1',
    });
    mocks.state.tables.set('rag_subscriptions', {
      tenant_id: 'tenant-h5-cancel',
      razorpay_subscription_id: 'sub_saas_h5',
      plan_tier: 'pro',
      is_active: true,
    });

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ tenantId: 'tenant-h5-cancel' }),
    });
    const res = await cancelPOST(req);
    expect(res.status).toBe(200);

    const enginePatch = mocks.state.fetches.find(
      (call) => call.url.endsWith('/v1/admin/tenants/tenant-h5-cancel') && call.method === 'PATCH'
    );
    expect(enginePatch?.body).toMatchObject({ is_active: false });
    expect(
      mocks.state.fetches.some(
        (call) =>
          call.method === 'PATCH' &&
          (call.body as { is_active?: unknown } | null)?.is_active === true
      )
    ).toBe(false);
    expect(
      mocks.state.fetches.some(
        (call) =>
          call.method === 'DELETE' &&
          call.url.includes('/v1/admin/tenants/tenant-h5-cancel/api-keys/key_h5_1')
      )
    ).toBe(true);

    expect(mocks.state.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'rag_subscriptions',
          payload: expect.objectContaining({ is_active: false }),
        }),
        expect.objectContaining({
          table: 'rag_tenants',
          payload: expect.objectContaining({ plan_tier: 'starter', is_active: false }),
        }),
      ])
    );
  });
});

describe('H5 subscription lifecycle webhook events', () => {
  it.each(['subscription.cancelled', 'subscription.halted', 'subscription.paused'])(
    '%s never provisions/reactivates the engine and deactivates the tenant + revokes keys',
    async (event) => {
      mocks.reset();
      vi.stubEnv('RETRIEVER_ADMIN_KEY', 'retriever_admin_secret');
      mocks.state.tables.set('rag_subscriptions', {
        tenant_id: 'tenant-h5-saas',
        razorpay_subscription_id: 'sub_h5_lifecycle',
        plan_tier: 'pro',
        is_active: true,
        current_period_end: new Date(Date.now() + 10 * 86400 * 1000).toISOString(),
      });
      mocks.state.tables.set('rag_tenants', {
        tenant_id: 'tenant-h5-saas',
        plan_tier: 'pro',
        is_active: true,
        api_key_ciphertext: 'cipher-old',
        api_key_hash: 'hash-old',
      });
      mocks.state.tables.set('rag_tenant_credentials', {
        tenant_id: 'tenant-h5-saas',
        api_key_ciphertext: 'cipher-old',
        api_key_hash: 'hash-old',
      });

      const req = signedWebhookRequest(event, `evt_h5_${event}`, {
        subscription: {
          entity: {
            id: 'sub_h5_lifecycle',
            current_end: Math.floor(Date.now() / 1000) + 10 * 86400,
            notes: {
              subscription_type: 'rag_saas',
              plan_id: 'pro_inr',
              client_email: 'owner@example.com',
            },
          },
        },
      });

      const res = await webhookPOST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.is_active).toBe(false);
      expect(json.tenant_id).toBe('tenant-h5-saas');

      // Never provision/mint/reactivate on non-active lifecycle events.
      expect(
        mocks.state.fetches.some(
          (call) => call.url.endsWith('/v1/tenants') && call.method === 'POST'
        )
      ).toBe(false);
      expect(
        mocks.state.fetches.some(
          (call) =>
            call.method === 'PATCH' &&
            (call.body as { is_active?: unknown } | null)?.is_active === true
        )
      ).toBe(false);
      expect(
        mocks.state.fetches.some(
          (call) =>
            call.url.endsWith('/v1/admin/tenants/tenant-h5-saas') &&
            call.method === 'PATCH' &&
            (call.body as { is_active?: unknown } | null)?.is_active === false
        )
      ).toBe(true);
      expect(
        mocks.state.fetches.some(
          (call) =>
            call.method === 'DELETE' &&
            call.url.includes('/v1/admin/tenants/tenant-h5-saas/api-keys/key_h5_1')
        )
      ).toBe(true);

      expect(
        mocks.state.upserts.filter(
          (write) => write.table === 'rag_subscriptions' || write.table === 'rag_tenants'
        )
      ).toHaveLength(0);
      expect(mocks.state.updates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            table: 'rag_subscriptions',
            payload: expect.objectContaining({ is_active: false, plan_tier: 'starter' }),
          }),
          expect.objectContaining({
            table: 'rag_tenants',
            payload: expect.objectContaining({ is_active: false, plan_tier: 'starter' }),
          }),
        ])
      );
    }
  );
});

describe('H5 workspace expiry enforcement', () => {
  function seedExpiredWorkspace() {
    const expiredAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    mocks.state.tables.set('rag_tenant_members', {
      tenant_id: 'tenant-h5-expired',
      role: 'owner',
      email: 'owner@example.com',
      user_id: 'user-1',
    });
    mocks.state.tables.set('rag_tenants', {
      tenant_id: 'tenant-h5-expired',
      name: 'Expired Workspace',
      plan_tier: 'pro',
      is_active: true,
      created_at: new Date(Date.now() - 90 * 86400 * 1000).toISOString(),
      api_key_hash: 'hash-old',
      api_key_ciphertext: 'cipher-old',
    });
    mocks.state.tables.set('rag_subscriptions', {
      tenant_id: 'tenant-h5-expired',
      plan_tier: 'pro',
      is_active: true,
      razorpay_subscription_id: 'sub_h5_expired',
      current_period_end: expiredAt,
    });
    mocks.state.tables.set('rag_tenant_credentials', {
      tenant_id: 'tenant-h5-expired',
      api_key_hash: 'hash-old',
      api_key_ciphertext: 'cipher-old',
    });
  }

  it('marks isExpired=true when current_period_end has passed', async () => {
    seedExpiredWorkspace();
    const res = await tenantGET(new Request('http://localhost/api/rag/tenant'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.isExpired).toBe(true);
    expect(json.isActive).toBe(false);
    expect(json.isPaidSubscription).toBe(false);
    expect(json.hasApiKey).toBe(false);
    expect(json.trialDaysRemaining).toBe(0);
  });

  it('withholds raw apiKey on POST and deactivates the engine without reactivation', async () => {
    seedExpiredWorkspace();
    const res = await tenantPOST(
      new Request('http://localhost/api/rag/tenant', { method: 'POST' })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.isExpired).toBe(true);
    expect(json.hasApiKey).toBe(false);
    expect(json.apiKey).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('cipher-old');

    expect(
      mocks.state.fetches.some(
        (call) => call.url.endsWith('/v1/tenants') && call.method === 'POST'
      )
    ).toBe(false);
    expect(
      mocks.state.fetches.some(
        (call) =>
          call.url.endsWith('/v1/admin/tenants/tenant-h5-expired') &&
          call.method === 'PATCH' &&
          (call.body as { is_active?: unknown } | null)?.is_active === false
      )
    ).toBe(true);
    expect(
      mocks.state.updates.some(
        (write) =>
          write.table === 'rag_tenants' &&
          write.payload.api_key_ciphertext === null &&
          write.payload.api_key_hash === ''
      )
    ).toBe(true);
    expect(
      mocks.state.upserts.filter(
        (write) => write.table === 'rag_tenants' || write.table === 'rag_tenant_credentials'
      )
    ).toHaveLength(0);
  });
});

describe('M8: RAG renewal idempotency', () => {
  it('does not re-provision the engine tenant or re-upsert tenant/credential rows on an active renewal', async () => {
    mocks.reset();
    vi.stubEnv('RETRIEVER_ADMIN_KEY', 'retriever_admin_secret');
    mocks.state.tables.set('rag_subscriptions', {
      tenant_id: 'tenant-m8-renew',
      razorpay_subscription_id: 'sub_m8_renew',
      plan_tier: 'pro',
      is_active: true,
      current_period_end: new Date(Date.now() + 5 * 86400 * 1000).toISOString(),
    });
    mocks.state.tables.set('rag_tenants', {
      tenant_id: 'tenant-m8-renew',
      name: 'Owner Workspace',
      plan_tier: 'pro',
      is_active: true,
      api_key: 'ret_live_existing_key',
    });

    const req = signedWebhookRequest('subscription.charged', 'evt_m8_renew_1', {
      subscription: {
        entity: {
          id: 'sub_m8_renew',
          current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
          notes: {
            subscription_type: 'rag_saas',
            plan_id: 'pro_inr',
            client_email: 'owner@example.com',
          },
        },
      },
      payment: { entity: { id: 'pay_m8_renew_1' } },
    });

    const res = await webhookPOST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok', event: 'subscription.charged' });

    // No engine calls (GET/POST/PATCH tenant provisioning) on an unchanged renewal.
    expect(mocks.state.fetches).toHaveLength(0);
    expect(
      mocks.state.upserts.filter(
        (write) =>
          write.table === 'rag_tenants' ||
          write.table === 'rag_tenant_credentials' ||
          write.table === 'rag_tenant_members'
      )
    ).toHaveLength(0);
    expect(
      mocks.state.inserts.filter((write) => write.table === 'rag_tenants')
    ).toHaveLength(0);
    // Renewal period is still recorded on the subscription row.
    expect(
      mocks.state.upserts.some(
        (write) =>
          write.table === 'rag_subscriptions' &&
          write.payload.tenant_id === 'tenant-m8-renew' &&
          write.payload.is_active === true
      )
    ).toBe(true);
  });
});
