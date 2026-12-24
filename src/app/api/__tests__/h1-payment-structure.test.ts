import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  sessionEmail: 'client@example.com',
  isAdmin: false,
  existingScope: null as Record<string, unknown> | null,
  inserts: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  updates: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  fetchMock: vi.fn(),
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mocks.sessionEmail),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn(() => mocks.isAdmin),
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
              select: () => ({ single: async () => ({ data: { id: 'new-scope-id' }, error: null }) }),
            };
          },
        };
      }
      if (table === 'clients') {
        return {
          select: () => makeSelectChain({ id: 'client-1' }),
          update: () => ({ eq: async () => ({ error: null }) }),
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

const signedScopeFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'scope-h1-1',
  scope_code: 'SCOPE-H1-1',
  client_id: 'client-1',
  client_email: 'client@example.com',
  company_name: 'H1 Corp',
  base_engine: 'Landing Page Core Engine',
  features: [],
  brand_asset: 'All Brand Assets Ready (Figma, Adobe XD, Logo & Copy)',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
  total_cost_inr: 100000,
  total_cost_usd: 1200,
  currency: 'INR',
  payment_structure: '50/50',
  timeline: 'Standard Turnaround',
  business_kpi: '',
  signed_at: '2026-12-01T10:00:00.000Z',
  signed_by_email: 'client@example.com',
  sow_hash: 'server-hash-h1',
  deposit_paid: false,
  beta_paid: false,
  balance_paid: false,
  metadata: {},
  ...overrides,
});

const orderRequest = (body: Record<string, unknown>) =>
  new Request('http://localhost/api/client/create-razorpay-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-token',
    },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sessionEmail = 'client@example.com';
  mocks.isAdmin = false;
  mocks.existingScope = null;
  mocks.inserts.length = 0;
  mocks.updates.length = 0;
  mocks.fetchMock.mockReset();
  mocks.fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ id: 'order_h1', amount: 5000000, currency: 'INR' }),
  });
  vi.stubGlobal('fetch', mocks.fetchMock);
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_h1';
  process.env.RAZORPAY_KEY_SECRET = 'secret_h1';
});

describe('H1 payment structure tampering on signed scopes', () => {
  it('rejects non-admin save-scope changing payment_structure on a signed scope with 409', async () => {
    mocks.existingScope = signedScopeFixture();
    const res = await saveScopePOST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-H1-1',
          companyName: 'H1 Corp',
          baseEngineTitle: 'Landing Page Core Engine',
          selectedFeatures: [],
          paymentStructure: '40/30/30',
        }),
      })
    );
    expect(res.status).toBe(409);
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.inserts).toHaveLength(0);
  });

  it('ignores overriding paymentStructure in create-razorpay-order for a signed 50/50 scope', async () => {
    mocks.existingScope = signedScopeFixture({ payment_structure: '50/50' });
    const res = await createOrderPOST(
      orderRequest({
        scopeCode: 'SCOPE-H1-1',
        paymentStructure: '40/30/30',
        milestoneType: 'deposit',
      })
    );
    expect(res.status).toBe(200);
    const body = JSON.parse(String(mocks.fetchMock.mock.calls[0]?.[1]?.body));
    // Stored 50/50 split: 50% of ₹100,000 = 5,000,000 paise (not 40% = 4,000,000)
    expect(body.amount).toBe(5000000);
    expect(
      mocks.updates.filter((u) => u.table === 'client_scopes' && 'payment_structure' in u.payload)
    ).toHaveLength(0);
  });

  it('enforces the stored 40/30/30 beta gate even when the balance order overrides paymentStructure to 50/50', async () => {
    mocks.existingScope = signedScopeFixture({
      payment_structure: '40/30/30',
      deposit_paid: true,
      beta_paid: false,
      balance_paid: false,
      signed_at: '2026-12-01T10:00:00.000Z',
      sow_hash: 'server-hash-h1',
    });
    const res = await createOrderPOST(
      orderRequest({
        scopeCode: 'SCOPE-H1-1',
        paymentStructure: '50/50',
        milestoneType: 'balance',
      })
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/beta/i);
    expect(mocks.fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a beta order when stored payment_structure is 50/50 even if request supplies 40/30/30', async () => {
    mocks.existingScope = signedScopeFixture({
      payment_structure: '50/50',
      deposit_paid: true,
      beta_paid: false,
      balance_paid: false,
    });
    const res = await createOrderPOST(
      orderRequest({
        scopeCode: 'SCOPE-H1-1',
        paymentStructure: '40/30/30',
        milestoneType: 'beta',
      })
    );
    expect(res.status).toBe(400);
    expect(mocks.fetchMock).not.toHaveBeenCalled();
  });
});
