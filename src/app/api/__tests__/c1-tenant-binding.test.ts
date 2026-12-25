import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

const mocks = vi.hoisted(() => {
  const state = {
    memberRowsForTenant: [] as Array<{ email: string }>,
    calls: [] as Array<{ table: string; op: string; payload?: unknown }>,
  };

  const insertFn = vi.fn(async (payload: Record<string, unknown>) => {
    state.calls.push({ table: 'insert', op: 'insert', payload });
    return { data: null, error: null };
  });
  const upsertFn = vi.fn((payload: Record<string, unknown>) => {
    state.calls.push({ table: 'upsert', op: 'upsert', payload });
    const query = {
      select: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve({ data: null, error: null }).then(resolve, reject),
    };
    return query;
  });

  const fromFn = vi.fn((table: string) => {
    type QueryMock = {
      select: ReturnType<typeof vi.fn>;
      eq: ReturnType<typeof vi.fn>;
      limit: ReturnType<typeof vi.fn>;
      order: ReturnType<typeof vi.fn>;
      maybeSingle: ReturnType<typeof vi.fn>;
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise<unknown>;
    };
    const query = {} as QueryMock;
    query.select = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.limit = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.maybeSingle = vi.fn(async () => {
      state.calls.push({ table, op: 'select' });
      if (table === 'rag_tenant_members') {
        return { data: state.memberRowsForTenant, error: null };
      }
      return { data: null, error: null };
    });
    // Array-returning select (used for tenant membership checks)
    query.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      state.calls.push({ table, op: 'select-array' });
      if (table === 'rag_tenant_members') {
        return Promise.resolve({ data: state.memberRowsForTenant, error: null }).then(resolve, reject);
      }
      return Promise.resolve({ data: [], error: null }).then(resolve, reject);
    };
    return {
      select: vi.fn(() => query),
      insert: insertFn,
      upsert: upsertFn,
      update: vi.fn(() => ({ eq: vi.fn(async () => ({ data: null, error: null })) })),
      delete: vi.fn(() => ({ eq: vi.fn(async () => ({ data: null, error: null })) })),
    };
  });

  return { state, fromFn, insertFn, upsertFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return { from: mocks.fromFn, rpc: vi.fn(async () => ({ data: null, error: null })) };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionUser: vi.fn(async () => ({ id: 'user-attacker', email: 'attacker@example.com' })),
  getVerifiedSessionEmail: vi.fn(async () => 'attacker@example.com'),
}));

vi.mock('@/lib/subscriptionPlans', () => ({
  resolvePlanSpec: vi.fn(() => ({
    planKey: 'care_standard_inr',
    tier: 'standard',
    name: 'Standard Care Plan',
    canonicalName: 'Standard Care Plan',
    amount: 1000000,
    currency: 'INR',
    formattedPrice: '₹10,000',
    isCarePlan: true,
  })),
  resolvePlanSpecAsync: vi.fn(async () => ({
    planKey: 'starter_inr',
    tier: 'starter',
    name: 'Starter',
    canonicalName: 'Starter',
    amount: 99900,
    currency: 'INR',
    formattedPrice: '₹999',
    isCarePlan: false,
  })),
  resolveOrCreateRazorpayPlanId: vi.fn(async () => 'plan_mock_1'),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPaymentConfirmationNotifications: vi.fn().mockResolvedValue(true),
  sendRetrieverSubscriptionNotifications: vi.fn().mockResolvedValue(true),
  sendFinalBalanceSettlementNotifications: vi.fn().mockResolvedValue(true),
  sendPlaygroundFulfillmentEmail: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn(async () => ({
    tenantId: 'tenant-should-not-happen',
    apiKey: 'ret_live_should_not_happen',
    apiKeyHash: 'hash',
    provisionedOnEngine: true,
  })),
  deactivateRetrieverEngineTenant: vi.fn(async () => ({
    deactivated: true,
    revokedKeyCount: 0,
  })),
}));

vi.mock('@/lib/playgroundCommerce', () => ({
  claimAndSettlePlaygroundOrder: vi.fn(),
  generatePlaygroundLicenseKey: vi.fn(() => 'license-key'),
  inviteCustomerToGitHubRepo: vi.fn(),
  recordPlaygroundAffiliateCommission: vi.fn(),
  resolvePlaygroundTierPackage: vi.fn(() => ({ packageKey: 'package.zip', licenseType: 'commercial_single' })),
}));

vi.mock('@/lib/pricing', () => ({
  getSettlementFxRate: () => 85,
  mergeChangeOrderIntoScope: vi.fn(),
}));

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn(async () => null),
}));

vi.mock('@/lib/clientOrder', () => ({
  resolveMaintenancePlanKey: vi.fn(() => 'care_standard_inr'),
}));

vi.mock('@/data/playgroundItems', () => ({
  getPlaygroundItemBySlug: vi.fn(() => null),
}));

import { POST as createSubPOST } from '@/app/api/client/create-razorpay-subscription/route';
import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';

const WEBHOOK_SECRET = 'c1_webhook_secret';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.memberRowsForTenant = [];
  mocks.state.calls = [];
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_mock_key';
  process.env.RAZORPAY_KEY_SECRET = 'test_secret_mock_key';
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.RAG_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 17).toString('base64');
});

describe('C1: client-controlled subscription tenantId', () => {
  it('does not forward a client-supplied tenantId into Razorpay subscription notes when the user has no membership', async () => {
    mocks.state.memberRowsForTenant = [];
    let capturedBody: Record<string, unknown> | null = null;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/subscriptions')) {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ id: 'sub_new_1', plan_id: 'plan_mock_1', status: 'created' }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-subscription', {
        method: 'POST',
        headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
        body: JSON.stringify({ planId: 'starter_inr', tenantId: 'victim-tenant-uuid' }),
      });
      const res = await createSubPOST(req);
      expect(res.status).toBe(200);
      expect(capturedBody).not.toBeNull();
      expect((capturedBody as unknown as { notes: Record<string, string> }).notes.tenant_id).toBe('');
      expect((capturedBody as unknown as { notes: Record<string, string> }).notes.client_email).toBe(
        'attacker@example.com'
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('refuses to mutate a victim tenant when webhook notes.client_email is not an existing member', async () => {
    mocks.state.memberRowsForTenant = [{ email: 'victim@example.com' }];
    const payload = {
      event: 'subscription.charged',
      event_id: 'evt_c1_attack_1',
      payload: {
        subscription: {
          entity: {
            id: 'sub_attacker_1',
            current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
            notes: {
              client_email: 'attacker@example.com',
              tenant_id: 'victim-tenant-uuid',
              subscription_type: 'rag_saas',
              plan_id: 'starter_inr',
            },
          },
        },
        payment: { entity: { id: 'pay_attacker_1' } },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
    const req = new Request('http://localhost/api/webhooks/razorpay', {
      method: 'POST',
      headers: { 'x-razorpay-signature': signature, 'content-type': 'application/json' },
      body: rawBody,
    });

    const res = await webhookPOST(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ignored).toBe('tenant_membership_mismatch');
    expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    const membershipWrites = mocks.state.calls.filter(
      (c) =>
        (c.op === 'insert' || c.op === 'upsert') &&
        c.payload &&
        (c.payload as Record<string, unknown>).tenant_id === 'victim-tenant-uuid'
    );
    expect(membershipWrites).toHaveLength(0);
    expect(mocks.upsertFn).not.toHaveBeenCalled();
  });

  it('still allows an existing member to upgrade their own tenant', async () => {
    mocks.state.memberRowsForTenant = [{ email: 'attacker@example.com' }];
    const payload = {
      event: 'subscription.charged',
      event_id: 'evt_c1_member_1',
      payload: {
        subscription: {
          entity: {
            id: 'sub_member_1',
            current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
            notes: {
              client_email: 'attacker@example.com',
              tenant_id: 'own-tenant-uuid',
              subscription_type: 'rag_saas',
              plan_id: 'starter_inr',
            },
          },
        },
        payment: { entity: { id: 'pay_member_1' } },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
    const req = new Request('http://localhost/api/webhooks/razorpay', {
      method: 'POST',
      headers: { 'x-razorpay-signature': signature, 'content-type': 'application/json' },
      body: rawBody,
    });

    const res = await webhookPOST(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ignored).toBeUndefined();
    expect(ensureRetrieverEngineTenant).toHaveBeenCalled();
  });
});
