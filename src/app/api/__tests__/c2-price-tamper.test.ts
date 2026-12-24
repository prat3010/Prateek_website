import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  sessionEmail: 'client@example.com',
  isAdmin: false,
  existingScope: null as Record<string, unknown> | null,
  inserts: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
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

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn(async () => ({
    version: 1,
    checksum: 'test-checksum',
    engines: [
      { id: 'landing', title: 'Landing Page Core Engine', priceINR: 30000, priceUSD: 400 },
      { id: 'saas', title: 'Full-Stack SaaS MVP Core Engine', priceINR: 175000, priceUSD: 2400 },
    ],
    features: [],
    brandAssets: [],
    maintenancePlans: [],
    quickServices: [],
    goals: [],
  })),
}));

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'client_scopes') {
        return {
          select: () => {
            const query = {
              eq: () => query,
              maybeSingle: async () => ({ data: mocks.existingScope, error: null }),
            };
            return query;
          },
          update: (payload: Record<string, unknown>) => {
            mocks.updates.push(payload);
            return { eq: async () => ({ error: null }) };
          },
          insert: (payload: Record<string, unknown>) => {
            mocks.inserts.push(payload);
            return {
              select: () => ({
                single: async () => ({ data: { id: 'new-scope-id' }, error: null }),
              }),
            };
          },
        };
      }
      if (table === 'clients') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'client-1' }, error: null }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
          insert: () => ({
            select: () => ({
              maybeSingle: async () => ({ data: { id: 'client-1' }, error: null }),
            }),
          }),
        };
      }
      if (table === 'intake_leads') {
        const query: Record<string, unknown> = {
          maybeSingle: async () => ({ data: null, error: null }),
        };
        query.eq = () => query;
        query.in = async () => ({ error: null });
        query.order = () => query;
        query.limit = () => query;
        return {
          select: () => query,
          update: () => query,
        };
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      };
    },
  },
}));

import { POST as saveScopePOST } from '@/app/api/client/save-scope/route';
import { POST as createOrderPOST } from '@/app/api/client/create-razorpay-order/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sessionEmail = 'client@example.com';
  mocks.isAdmin = false;
  mocks.existingScope = null;
  mocks.inserts.length = 0;
  mocks.updates.length = 0;
  mocks.fetchMock.mockReset();
  vi.stubGlobal('fetch', mocks.fetchMock);
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_c2';
  process.env.RAZORPAY_KEY_SECRET = 'secret_c2';
});

describe('C2 price tampering hardening', () => {
  it('rejects non-admin save-scope with unknown engine and 1 INR total without writing', async () => {
    const res = await saveScopePOST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-C2-TAMPER',
          companyName: 'Tamper Co',
          baseEngineTitle: 'Unknown Engine 9000',
          selectedFeatures: [],
          totalCostINR: 1,
          totalCostUSD: 1,
        }),
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('PRICING_CATALOG_MISMATCH');
    expect(mocks.inserts).toHaveLength(0);
    expect(mocks.updates).toHaveLength(0);
  });

  it('ignores client totalCostINR on non-admin save-scope when the engine matches catalog', async () => {
    const res = await saveScopePOST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-C2-VALID',
          companyName: 'Valid Co',
          baseEngineTitle: 'Landing Page Core Engine',
          selectedFeatures: [],
          totalCostINR: 1,
          totalCostUSD: 1,
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.inserts[0].total_cost_inr).toBe(30000);
    expect(mocks.inserts[0].total_cost_usd).toBe(400);
  });

  it('rejects create-razorpay-order for an unmatched stored scope instead of charging stored total', async () => {
    mocks.existingScope = {
      id: 'scope-unmatched-1',
      scope_code: 'SCOPE-C2-ORDER',
      client_email: 'client@example.com',
      company_name: 'Tamper Co',
      base_engine: 'Unknown Engine 9000',
      features: [],
      total_cost_inr: 1,
      total_cost_usd: 1,
      currency: 'INR',
      payment_structure: '50/50',
      deposit_paid: false,
      beta_paid: false,
      balance_paid: false,
      signed_at: '2026-12-01T00:00:00.000Z',
      sow_hash: 'forged-sow-hash',
    };

    const res = await createOrderPOST(
      new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({ scopeCode: 'SCOPE-C2-ORDER' }),
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('PRICING_CATALOG_MISMATCH');
    expect(mocks.fetchMock).not.toHaveBeenCalled();
  });
});
