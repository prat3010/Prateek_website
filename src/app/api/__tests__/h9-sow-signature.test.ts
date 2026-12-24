import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  sessionEmail: 'owner@client.io',
  existingScope: null as Record<string, unknown> | null,
  inserts: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  updates: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  fetchMock: vi.fn(),
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mocks.sessionEmail),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn(() => false),
}));

vi.mock('@/lib/notificationPreferences', () => ({
  shouldSendClientEmail: vi.fn(async () => false),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendAdminScopeSavedNotification: vi.fn(async () => true),
  sendAdminOnboardingCompletedNotification: vi.fn(async () => true),
  sendClientMilestoneStageAdvancedNotification: vi.fn(async () => true),
  sendAdminDiscoveryBriefConfirmedNotification: vi.fn(async () => true),
  sendClientDiagnosisReadyNotification: vi.fn(async () => true),
  sendClientFdePhaseAdvancedNotification: vi.fn(async () => true),
}));

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn(async () => ({
    version: 1,
    checksum: 'h9-test-checksum',
    engines: [
      { id: 'landing', title: 'Landing Page Core Engine', priceINR: 30000, priceUSD: 400 },
      { id: 'saas', title: 'Full-Stack SaaS MVP Core Engine', priceINR: 175000, priceUSD: 2400 },
    ],
    features: [],
    brandAssets: [],
    maintenancePlans: [],
  })),
}));

const makeSelectChain = (data: unknown) => {
  const chain: Record<string, unknown> = {};
  chain.eq = vi.fn(() => chain);
  chain.ilike = vi.fn(() => chain);
  chain.order = vi.fn(() => chain);
  chain.limit = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => ({ data, error: null }));
  chain.single = vi.fn(async () => ({ data, error: null }));
  return chain;
};

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'client_scopes') {
        return {
          select: () => makeSelectChain(mocks.existingScope),
          update: (payload: Record<string, unknown>) => {
            mocks.updates.push({ table, payload });
            return { eq: async () => ({ error: null }) };
          },
          insert: (payload: Record<string, unknown>) => {
            mocks.inserts.push({ table, payload });
            return {
              select: () => ({ single: async () => ({ data: { id: 'h9-new-id' }, error: null }) }),
            };
          },
        };
      }
      if (table === 'clients') {
        return {
          select: () => makeSelectChain({ id: 'h9-client-1' }),
          update: () => ({ eq: async () => ({ error: null }) }),
          insert: () => ({
            select: () => ({ maybeSingle: async () => ({ data: { id: 'h9-client-1' }, error: null }) }),
          }),
        };
      }
      if (table === 'intake_leads') {
        return {
          select: () => makeSelectChain(null),
          update: () => ({ eq: async () => ({ in: async () => ({ error: null }) }) }),
        };
      }
      if (table === 'invoices') {
        return {
          select: () => makeSelectChain(null),
          update: (payload: Record<string, unknown>) => {
            mocks.updates.push({ table, payload });
            return { eq: async () => ({ error: null }) };
          },
          insert: async (payload: Record<string, unknown>) => {
            mocks.inserts.push({ table, payload });
            return { error: null };
          },
        };
      }
      return {
        select: () => makeSelectChain(null),
        insert: async (payload: Record<string, unknown>) => {
          mocks.inserts.push({ table, payload });
          return { error: null };
        },
        update: (payload: Record<string, unknown>) => {
          mocks.updates.push({ table, payload });
          return { eq: async () => ({ error: null }) };
        },
      };
    },
    rpc: vi.fn(async () => ({ data: [{ redeemed: true }], error: null })),
  },
}));

import { POST as saveScopePOST } from '@/app/api/client/save-scope/route';
import { POST as createOrderPOST } from '@/app/api/client/create-razorpay-order/route';

const unsignedScope = (overrides: Record<string, unknown> = {}) => ({
  id: 'scope-h9-1',
  scope_code: 'SCOPE-H9-1',
  client_id: 'h9-client-1',
  client_email: 'owner@client.io',
  company_name: 'H9 Corp',
  client_phone: '',
  base_engine: 'Landing Page Core Engine',
  features: [],
  brand_asset: 'All Brand Assets Ready (Figma, Adobe XD, Logo & Copy)',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
  total_cost_inr: 30000,
  total_cost_usd: 400,
  currency: 'INR',
  payment_structure: '50/50',
  timeline: 'Standard Turnaround',
  business_kpi: '',
  signed_at: null,
  signed_by_email: '',
  sow_hash: '',
  deposit_paid: false,
  beta_paid: false,
  balance_paid: false,
  catalog_version: 1,
  pricing_snapshot: null,
  onboarding_checklist: { sow_accepted: false },
  delivery_stage: 'architecture',
  metadata: {},
  ...overrides,
});

const saveReq = (body: Record<string, unknown>) =>
  new Request('http://localhost/api/client/save-scope', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const orderReq = (body: Record<string, unknown>) =>
  new Request('http://localhost/api/client/create-razorpay-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sessionEmail = 'owner@client.io';
  mocks.existingScope = unsignedScope();
  mocks.inserts.length = 0;
  mocks.updates.length = 0;
  mocks.fetchMock.mockReset();
  mocks.fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ id: 'order_h9', amount: 1500000, currency: 'INR' }),
  });
  vi.stubGlobal('fetch', mocks.fetchMock);
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_h9';
  process.env.RAZORPAY_KEY_SECRET = 'secret_h9';
});

describe('H9 server-derived SOW signature gate', () => {
  it('ignores client-supplied sowHash/signedAt/signedByEmail on save-scope without a sign-off action', async () => {
    const res = await saveScopePOST(
      saveReq({
        scopeCode: 'SCOPE-H9-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: [],
        signedAt: '2020-01-01T00:00:00.000Z',
        signedByEmail: 'attacker@evil.io',
        sowHash: 'forged-client-sow-hash',
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.scope.signed_at).toBeNull();
    expect(body.scope.signed_by_email).not.toBe('attacker@evil.io');
    expect(body.scope.sow_hash).not.toBe('forged-client-sow-hash');
    const saved = mocks.updates.find((u) => u.table === 'client_scopes')?.payload;
    expect(saved).toBeDefined();
    expect(saved?.signed_at).not.toBe('2020-01-01T00:00:00.000Z');
    expect(saved?.signed_by_email).not.toBe('attacker@evil.io');
    expect(saved?.sow_hash).not.toBe('forged-client-sow-hash');
    expect(saved?.onboarding_checklist).not.toEqual(
      expect.objectContaining({ sow_accepted: true })
    );
  });

  it('derives signed_at, signed_by_email and sow_hash server-side on verified sign-off', async () => {
    const before = Date.now();
    const res = await saveScopePOST(
      saveReq({
        scopeCode: 'SCOPE-H9-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: [],
        signSow: true,
        signedAt: '1999-01-01T00:00:00.000Z',
        signedByEmail: 'attacker@evil.io',
        sowHash: 'forged-client-sow-hash',
      })
    );
    expect(res.status).toBe(200);
    const saved = mocks.updates.find((u) => u.table === 'client_scopes')?.payload;
    expect(saved).toBeDefined();
    expect(typeof saved?.signed_at).toBe('string');
    expect(saved?.signed_at).not.toBe('1999-01-01T00:00:00.000Z');
    expect(Date.parse(String(saved?.signed_at))).toBeGreaterThanOrEqual(before - 1000);
    expect(saved?.signed_by_email).toBe('owner@client.io');
    expect(String(saved?.sow_hash)).toMatch(/^[a-f0-9]{64}$/);
    expect(saved?.sow_hash).not.toBe('forged-client-sow-hash');
    expect(saved?.onboarding_checklist).toEqual(
      expect.objectContaining({
        sow_accepted: true,
        signed_at: saved?.signed_at,
        signed_by_email: 'owner@client.io',
      })
    );
  });

  it('accepts explicit checklist SOW acceptance as sign-off and still computes signature server-side', async () => {
    const res = await saveScopePOST(
      saveReq({
        scopeCode: 'SCOPE-H9-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: [],
        onboardingChecklist: { sow_accepted: true },
      })
    );
    expect(res.status).toBe(200);
    const saved = mocks.updates.find((u) => u.table === 'client_scopes')?.payload;
    expect(saved?.signed_by_email).toBe('owner@client.io');
    expect(String(saved?.sow_hash)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('blocks unsigned scopes from creating deposit or zero-cost orders', async () => {
    const res = await createOrderPOST(
      orderReq({
        scopeCode: 'SCOPE-H9-1',
        milestoneType: 'deposit',
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('SOW_SIGNATURE_REQUIRED');
    expect(mocks.fetchMock).not.toHaveBeenCalled();

    // Even a legacy client-settable checklist flag cannot satisfy the gate.
    mocks.existingScope = unsignedScope({
      total_cost_inr: 0,
      total_cost_usd: 0,
      onboarding_checklist: { sow_accepted: true },
      metadata: {
        promoCode: {
          code: 'FREE100',
          discountType: 'percentage',
          discountValue: 100,
          discountAmountINR: 30000,
          discountAmountUSD: 400,
          promoCurrency: 'ALL',
        },
      },
    });
    const zeroRes = await createOrderPOST(orderReq({ scopeCode: 'SCOPE-H9-1' }));
    expect(zeroRes.status).toBe(400);
    expect((await zeroRes.json()).code).toBe('SOW_SIGNATURE_REQUIRED');
    expect(mocks.inserts.filter((i) => i.table === 'invoices')).toHaveLength(0);
  });

  it('allows a server-signed scope to create a deposit order', async () => {
    mocks.existingScope = unsignedScope({
      signed_at: '2026-12-01T10:00:00.000Z',
      signed_by_email: 'owner@client.io',
      sow_hash: 'a'.repeat(64),
    });
    const res = await createOrderPOST(orderReq({ scopeCode: 'SCOPE-H9-1' }));
    expect(res.status).toBe(200);
    expect(mocks.fetchMock).toHaveBeenCalled();
  });
});
