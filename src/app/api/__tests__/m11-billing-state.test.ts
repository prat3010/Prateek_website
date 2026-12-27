import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({
  sessionEmail: 'client@example.com',
  existingScope: null as Record<string, unknown> | null,
  clientBillingState: 'Karnataka' as string,
  clientUpdates: [] as Array<Record<string, unknown>>,
  scopeUpdates: [] as Array<Record<string, unknown>>,
}));

const existingScopeFixture = {
  id: 'scope-m11-1',
  scope_code: 'SCOPE-M11-1',
  client_id: 'client-m11',
  client_email: 'client@example.com',
  company_name: 'M11 Corp',
  client_phone: '+91 98765 43210',
  base_engine: 'Landing Page Core Engine',
  features: [],
  brand_asset: 'Standard',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
  total_cost_inr: 120000,
  total_cost_usd: 1500,
  currency: 'INR',
  payment_structure: '50/50',
  timeline: 'Standard Turnaround',
  signed_at: '2026-12-01T10:00:00.000Z',
  signed_by_email: 'client@example.com',
  sow_hash: 'server-sow-hash-m11',
  deposit_paid: false,
  beta_paid: false,
  balance_paid: false,
  onboarding_checklist: {},
  metadata: {},
};

vi.mock('@/data/supabase', () => {
  const from = (table: string) => {
    if (table === 'client_scopes') {
      const selectChain: Record<string, unknown> = {};
      selectChain.eq = vi.fn(() => selectChain);
      selectChain.ilike = vi.fn(() => selectChain);
      selectChain.in = vi.fn(async () => ({ data: [existingScopeFixture], error: null }));
      selectChain.order = vi.fn(async () => ({
        data: [existingScopeFixture],
        error: null,
      }));
      selectChain.maybeSingle = vi.fn(async () => ({
        data: state.existingScope,
        error: null,
      }));
      selectChain.select = vi.fn(() => selectChain);
      return {
        select: () => selectChain,
        update: (payload: Record<string, unknown>) => {
          state.scopeUpdates.push(payload);
          return { eq: async () => ({ error: null }) };
        },
      };
    }
    if (table === 'clients') {
      return {
        select: () => {
          const chain: Record<string, unknown> = {};
          chain.eq = vi.fn(() => chain);
          chain.maybeSingle = vi.fn(async () => ({
            data: { id: 'client-m11', billing_state: state.clientBillingState },
            error: null,
          }));
          return chain;
        },
        update: (payload: Record<string, unknown>) => {
          state.clientUpdates.push(payload);
          return { eq: async () => ({ error: null }) };
        },
        insert: () => ({
          select: () => ({
            maybeSingle: async () => ({ data: { id: 'client-new' }, error: null }),
          }),
        }),
      };
    }
    if (table === 'intake_leads') {
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.in = vi.fn(async () => ({ error: null }));
      chain.update = vi.fn(() => chain);
      return {
        select: () => chain,
        update: () => chain,
      };
    }
    return {
      select: () => {
        const chain: Record<string, unknown> = {};
        chain.eq = vi.fn(() => chain);
        chain.order = vi.fn(async () => ({ data: [], error: null }));
        chain.maybeSingle = vi.fn(async () => ({ data: null, error: null }));
        return chain;
      },
      insert: async () => ({ error: null }),
      update: () => ({ eq: async () => ({ error: null }) }),
    };
  };
  return { get supabase() { return { from }; } };
});

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => state.sessionEmail),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn(() => false),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendAdminScopeSavedNotification: vi.fn(async () => true),
  sendAdminOnboardingCompletedNotification: vi.fn(async () => true),
  sendClientMilestoneStageAdvancedNotification: vi.fn(async () => true),
  sendAdminDiscoveryBriefConfirmedNotification: vi.fn(async () => true),
  sendClientDiagnosisReadyNotification: vi.fn(async () => true),
  sendClientFdePhaseAdvancedNotification: vi.fn(async () => true),
}));

vi.mock('@/lib/notificationPreferences', () => ({
  shouldSendClientEmail: vi.fn(async () => false),
}));

import { POST as saveScopePOST } from '@/app/api/client/save-scope/route';
import { GET as getScopesGET } from '@/app/api/client/get-scopes/route';

beforeEach(() => {
  vi.clearAllMocks();
  state.sessionEmail = 'client@example.com';
  state.existingScope = existingScopeFixture;
  state.clientBillingState = 'Karnataka';
  state.clientUpdates.length = 0;
  state.scopeUpdates.length = 0;
});

describe('M11 client billing state storage and retrieval', () => {
  it('persists a validated Indian billing state from save-scope on the clients profile', async () => {
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-M11-1',
        companyName: 'M11 Corp',
        billingState: 'karnataka',
      }),
    });
    const res = await saveScopePOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.scope.billing_state).toBe('Karnataka');
    expect(state.clientUpdates).toContainEqual(
      expect.objectContaining({ billing_state: 'Karnataka' })
    );
  });

  it('rejects an invalid billing state on save-scope with 400', async () => {
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-M11-1',
        companyName: 'M11 Corp',
        billingState: 'Atlantis',
      }),
    });
    const res = await saveScopePOST(req);
    expect(res.status).toBe(400);
    expect(state.clientUpdates).toHaveLength(0);
    expect(state.scopeUpdates).toHaveLength(0);
  });

  it('attaches the stored client billing_state to scopes returned by get-scopes', async () => {
    const req = new Request('http://localhost/api/client/get-scopes', {
      headers: { Authorization: 'Bearer valid-token' },
    });
    const res = await getScopesGET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.scopes[0]).toMatchObject({
      scope_code: 'SCOPE-M11-1',
      billing_state: 'Karnataka',
    });
  });
});
