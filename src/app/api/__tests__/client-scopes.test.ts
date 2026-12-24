import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const state = {
    existingOrder: false,
    invalidToken: false,
    lockedExistingScope: null as Record<string, unknown> | null,
  };

  const selectFn = vi.fn();
  const eqFn = vi.fn();
  const orderFn = vi.fn();
  const maybeSingleFn = vi.fn();
  const singleFn = vi.fn();
  const updateFn = vi.fn();
  const insertFn = vi.fn();
  const upsertFn = vi.fn();

  const chain = {
    select: selectFn,
    eq: eqFn,
    order: orderFn,
    maybeSingle: maybeSingleFn,
    single: singleFn,
    update: updateFn,
    insert: insertFn,
    upsert: upsertFn,
  };

  selectFn.mockReturnValue(chain);
  eqFn.mockReturnValue(chain);
  orderFn.mockResolvedValue({
    data: [
      {
        id: 'scope-1',
        scope_code: 'SCOPE-10001',
        company_name: 'Acme Test Corp',
        client_email: 'client@example.com',
        base_engine: 'Full-Stack Web Engine',
        features: ['Authentication & RBAC', 'Dark Mode'],
        delivery_stage: 'engineering',
        deposit_paid: true,
      },
    ],
    error: null,
  });
  maybeSingleFn.mockImplementation(async () => {
    if (state.lockedExistingScope) {
      return { data: state.lockedExistingScope, error: null };
    }
    return state.existingOrder
      ? { data: { id: 'client-1', scope_code: 'SCOPE-10001' }, error: null }
      : { data: null, error: null };
  });
  updateFn.mockReturnValue(chain);
  insertFn.mockReturnValue(chain);
  upsertFn.mockResolvedValue({ data: null, error: null });
  singleFn.mockImplementation(async () => ({ data: { id: 'scope-new-1' }, error: null }));

  return { state, selectFn, eqFn, orderFn, maybeSingleFn, singleFn, updateFn, insertFn, upsertFn, chain };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: vi.fn(() => mocks.chain),
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (mocks.state.invalidToken) return null;
    if (token === 'Bearer admin-token') return 'prateeqsharma@gmail.com';
    return 'client@example.com';
  }),
}));

import { GET } from '@/app/api/client/get-scopes/route';
import { POST } from '@/app/api/client/save-scope/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.existingOrder = false;
  mocks.state.invalidToken = false;
  mocks.state.lockedExistingScope = null;
});

const authorizedHeaders = { Authorization: 'Bearer valid-token' };

describe('GET /api/client/get-scopes', () => {
  it('returns 401 without a valid session token', async () => {
    const req = new Request('http://localhost/api/client/get-scopes');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns 401 when the session token is invalid or expired', async () => {
    mocks.state.invalidToken = true;
    const req = new Request('http://localhost/api/client/get-scopes', {
      headers: authorizedHeaders,
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns scopes for the verified session email only', async () => {
    const req = new Request('http://localhost/api/client/get-scopes', {
      headers: authorizedHeaders,
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.scopes).toHaveLength(1);
    expect(json.scopes[0].scope_code).toBe('SCOPE-10001');
    expect(mocks.eqFn).toHaveBeenCalledWith('client_email', 'client@example.com');
  });
});

describe('POST /api/client/save-scope', () => {
  const baseBody = {
    scopeCode: 'SCOPE-10001',
    companyName: 'Acme Test Corp',
    baseEngineTitle: 'Landing Page Core Engine',
    selectedFeatures: ['Authentication'],
  };

  it('returns 401 without a valid session token', async () => {
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 when scopeCode is missing', async () => {
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({ companyName: 'Acme' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('inserts a new order with the verified email and draft defaults', async () => {
    mocks.state.existingOrder = false;
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(baseBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    expect(mocks.insertFn).toHaveBeenCalled();
    const insertedCalls = mocks.insertFn.mock.calls;
    const scopeInsert = insertedCalls.find((call) => call[0]?.scope_code === 'SCOPE-10001')?.[0];
    expect(scopeInsert).toBeDefined();
    expect(scopeInsert.client_email).toBe('client@example.com');
    expect(scopeInsert.company_name).toBe('Acme Test Corp');
    expect(scopeInsert.status).toBe('Draft Proposal');
    expect(scopeInsert.deposit_paid).toBe(false);
  });

  it('updates an existing order without touching server-managed fields', async () => {
    mocks.state.existingOrder = true;
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(baseBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    expect(mocks.updateFn).toHaveBeenCalled();
    const updateCalls = mocks.updateFn.mock.calls;
    const scopeUpdate = updateCalls.find((call) => call[0]?.company_name === 'Acme Test Corp')?.[0];
    expect(scopeUpdate).toBeDefined();
    expect(scopeUpdate).not.toHaveProperty('status');
    expect(scopeUpdate).not.toHaveProperty('deposit_paid');
    expect(scopeUpdate).not.toHaveProperty('delivery_stage');
  });

  it('recalculates canonical cost factoring in metadata.promoCode when saving scope', async () => {
    mocks.state.existingOrder = false;
    const bodyWithPromo = {
      scopeCode: 'SCOPE-PROMO-1',
      companyName: 'Promo Corp',
      baseEngineTitle: 'Landing Page Core Engine',
      selectedFeatures: [],
      metadata: {
        promoCode: {
          code: 'PRATEEQ10',
          discountType: 'percentage',
          discountValue: 10,
          discountAmountINR: 3000,
          discountAmountUSD: 36,
        },
      },
    };

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(bodyWithPromo),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const insertedCalls = mocks.insertFn.mock.calls;
    const scopeInsert = insertedCalls.find((call) => call[0]?.scope_code === 'SCOPE-PROMO-1')?.[0];
    expect(scopeInsert).toBeDefined();
    // Catalog base price is ₹30,000. 10% discount gives ₹27,000.
    expect(scopeInsert.total_cost_inr).toBe(27000);
    expect(scopeInsert.metadata.promoCode.code).toBe('PRATEEQ10');
  });

  it('ignores client-supplied signedAt, signedByEmail, and sowHash on save-scope (H9)', async () => {
    mocks.state.existingOrder = false;
    const signedTimestamp = '2026-10-20T10:30:00.000Z';
    const signerEmail = 'forged-signer@example.com';
    const bodyWithSignature = {
      scopeCode: 'SCOPE-SIGNED-1',
      companyName: 'Signed Corp',
      baseEngineTitle: 'Landing Page Core Engine',
      signedAt: signedTimestamp,
      signedByEmail: signerEmail,
      sowHash: 'client-forged-sow-hash',
      selectedFeatures: [],
    };

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(bodyWithSignature),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const insertedCalls = mocks.insertFn.mock.calls;
    const scopeInsert = insertedCalls.find((call) => call[0]?.scope_code === 'SCOPE-SIGNED-1')?.[0];
    expect(scopeInsert).toBeDefined();
    expect(scopeInsert.signed_at).toBeUndefined();
    expect(scopeInsert.signed_by_email).toBeUndefined();
    expect(scopeInsert.sow_hash).toBeUndefined();
  });

  it('ignores forged client promoCode discountValue and re-validates server-side', async () => {
    mocks.state.existingOrder = false;
    const bodyWithForgedPromo = {
      scopeCode: 'SCOPE-FORGE-1',
      companyName: 'Forge Corp',
      baseEngineTitle: 'Landing Page Core Engine',
      selectedFeatures: [],
      metadata: {
        appliedPromoCode: {
          code: 'FAKE99',
          discountType: 'percentage',
          discountValue: 99,
          discountAmountINR: 29700,
          discountAmountUSD: 396,
        },
      },
    };

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(bodyWithForgedPromo),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const insertedCalls = mocks.insertFn.mock.calls;
    const scopeInsert = insertedCalls.find((call) => call[0]?.scope_code === 'SCOPE-FORGE-1')?.[0];
    expect(scopeInsert).toBeDefined();
    expect(scopeInsert.total_cost_inr).toBe(30000);
    expect(scopeInsert.metadata.promoCode).toBeUndefined();
    expect(scopeInsert.metadata.appliedPromoCode).toBeUndefined();
  });

  it('normalizes appliedPromoCode to canonical promoCode on server', async () => {
    mocks.state.existingOrder = false;
    const bodyWithAppliedPromo = {
      scopeCode: 'SCOPE-APPLIED-1',
      companyName: 'Applied Corp',
      baseEngineTitle: 'Landing Page Core Engine',
      selectedFeatures: [],
      metadata: {
        appliedPromoCode: {
          code: 'PRATEEQ10',
          discountType: 'percentage',
          discountValue: 50, // Forged 50% instead of 10%
        },
      },
    };

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(bodyWithAppliedPromo),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const insertedCalls = mocks.insertFn.mock.calls;
    const scopeInsert = insertedCalls.find((call) => call[0]?.scope_code === 'SCOPE-APPLIED-1')?.[0];
    expect(scopeInsert.total_cost_inr).toBe(27000); // 10% off ₹30,000, not forged 50%
    expect(scopeInsert.metadata.promoCode.code).toBe('PRATEEQ10');
    expect(scopeInsert.metadata.appliedPromoCode).toBeUndefined();
  });

  it('blocks commercial mutation on a signed scope with 409 while allowing checklist updates', async () => {
    mocks.state.lockedExistingScope = {
      id: 'scope-locked-1',
      scope_code: 'SCOPE-LOCKED-1',
      client_email: 'client@example.com',
      company_name: 'Locked Corp',
      base_engine: 'Landing Page Core Engine',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 30000,
      total_cost_usd: 400,
      currency: 'INR',
      payment_structure: '50/50',
      signed_at: '2026-10-20T10:30:00.000Z',
      sow_hash: 'abc123lockedhash',
      deposit_paid: false,
      metadata: {},
    };

    const tamperReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-LOCKED-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: ['User Auth & Client Portal (Google/Magic Link)'],
      }),
    });
    const tamperRes = await POST(tamperReq);
    expect(tamperRes.status).toBe(409);

    const checklistReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-LOCKED-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: [],
        brandAssetOption: 'Standard',
        maintenancePlan: 'Self-Managed (30-Day Warranty)',
        currency: 'INR',
        onboardingChecklist: { domain_dns_ready: true },
      }),
    });
    const checklistRes = await POST(checklistReq);
    expect(checklistRes.status).toBe(200);
    const updateCalls = mocks.updateFn.mock.calls;
    const lastUpdate = updateCalls[updateCalls.length - 1]?.[0];
    expect(lastUpdate.total_cost_inr).toBe(30000);
    expect(lastUpdate.sow_hash).toBe('abc123lockedhash');

    // Explicit draft revision (resetSignature: true) unlocks a signed-but-unpaid scope and clears signature fields
    const reviseReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-LOCKED-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: ['User Auth & Client Portal (Google/Magic Link)'],
        resetSignature: true,
      }),
    });
    const reviseRes = await POST(reviseReq);
    expect(reviseRes.status).toBe(200);
    const reviseBody = await reviseRes.json();
    expect(reviseBody.scope.signed_at).toBeNull();
    expect(reviseBody.scope.sow_hash).toBe('');
    expect(reviseBody.scope.total_cost_inr).toBe(55000);

    // Paid scopes remain permanently locked even with resetSignature: true
    mocks.state.lockedExistingScope.deposit_paid = true;
    const paidTamperReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-LOCKED-1',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: [],
        resetSignature: true,
      }),
    });
    const paidTamperRes = await POST(paidTamperReq);
    expect(paidTamperRes.status).toBe(409);
  });

  it('persists canonical pricing_snapshot and promo discount on Quick Service scopes', async () => {
    mocks.state.existingOrder = false;
    mocks.state.lockedExistingScope = null;
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-QUICK-1',
        companyName: 'Quick Audit Co',
        baseEngineTitle: 'Quick Service: SEO Audit',
        selectedFeatures: ['seo_audit'],
        metadata: {
          promoCode: { code: 'PRATEEQ10' },
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.scope.pricing_snapshot).toBeDefined();
    expect(body.scope.pricing_snapshot.grossTotalINR).toBe(30000);
    expect(body.scope.pricing_snapshot.netTotalINR).toBe(27000);
    expect(body.scope.total_cost_inr).toBe(27000);
  });

  it('returns promoWarning and metadata sync on save-scope when promo code is invalid', async () => {
    mocks.state.existingOrder = false;
    mocks.state.lockedExistingScope = null;
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-WARN-1',
        companyName: 'Warn Corp',
        baseEngineTitle: 'Landing Page Core Engine',
        selectedFeatures: [],
        metadata: {
          promoCode: { code: 'DOES_NOT_EXIST_999' },
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.promoWarning).toBeTruthy();
    expect(body.scope.metadata?.promoCode).toBeUndefined();
    expect(body.scope.total_cost_inr).toBe(30000);
  });

  it('persists ownership fields only for an admin caller', async () => {
    mocks.state.existingOrder = true;
    mocks.state.lockedExistingScope = null;

    const ownershipPayload = {
      scopeCode: 'SCOPE-10001',
      companyName: 'Acme Test Corp',
      baseEngineTitle: 'Landing Page Core Engine',
      architectureDecisions: [
        {
          layer: 'Frontend & Hosting',
          choice: 'Next.js on Vercel',
          rationale: 'Static-first rendering with managed deploys.',
          est_monthly_cost: '$0–$20/mo',
        },
      ],
      serviceRegistry: [
        {
          service: 'Domain',
          provider: 'Cloudflare',
          owner_email: 'ops@acme.com',
          plan_tier: 'Free',
          access_status: 'client_owned',
        },
      ],
      handoverPack: { env_var_names: ['NEXT_PUBLIC_SUPABASE_URL'] },
      validUntil: '2027-01-31T00:00:00.000Z',
      blockerStatus: { state: 'waiting_on_client', reason: 'Awaiting DNS access' },
    };

    const adminReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify(ownershipPayload),
    });
    const adminRes = await POST(adminReq);
    expect(adminRes.status).toBe(200);

    const adminUpdateCalls = mocks.updateFn.mock.calls;
    const adminUpdate = adminUpdateCalls.find((call) => call[0]?.scope_code === 'SCOPE-10001')?.[0];
    expect(adminUpdate).toBeDefined();
    expect(adminUpdate.architecture_decisions).toEqual(ownershipPayload.architectureDecisions);
    expect(adminUpdate.service_registry).toEqual(ownershipPayload.serviceRegistry);
    expect(adminUpdate.handover_pack).toEqual(ownershipPayload.handoverPack);
    expect(adminUpdate.valid_until).toBe(ownershipPayload.validUntil);
    expect(adminUpdate.blocker_status).toMatchObject(ownershipPayload.blockerStatus);
    expect(typeof adminUpdate.blocker_status.since).toBe('string');

    const clearRes = await POST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-10001',
          companyName: 'Acme Test Corp',
          blockerStatus: { state: 'clear', reason: 'should clear', since: '2026-01-01T00:00:00Z' },
        }),
      })
    );
    expect(clearRes.status).toBe(200);
    const clearUpdate = mocks.updateFn.mock.calls.at(-1)?.[0];
    expect(clearUpdate.blocker_status).toEqual({ state: 'clear' });

    const clientReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify(ownershipPayload),
    });
    const clientRes = await POST(clientReq);
    expect(clientRes.status).toBe(200);

    const allUpdateCalls = mocks.updateFn.mock.calls;
    const clientUpdate = allUpdateCalls[allUpdateCalls.length - 1]?.[0];
    expect(clientUpdate).not.toHaveProperty('architecture_decisions');
    expect(clientUpdate).not.toHaveProperty('service_registry');
    expect(clientUpdate).not.toHaveProperty('handover_pack');
    expect(clientUpdate).not.toHaveProperty('valid_until');
    expect(clientUpdate).not.toHaveProperty('blocker_status');
  });
});
describe('POST /api/client/save-scope first-save wiring', () => {
  it('assigns the inserted scope id so first-save deliverables are not skipped', async () => {
    mocks.state.existingOrder = false;
    mocks.state.lockedExistingScope = null;

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-NEW-1',
        companyName: 'New Co',
        deliverables: {
          staging_url: 'https://staging.example.com',
          production_url: '',
          github_repo: '',
          figma_url: '',
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.scope.id).toBe('scope-new-1');
    expect(mocks.selectFn).toHaveBeenCalledWith('id');
    expect(mocks.upsertFn).toHaveBeenCalledWith(
      expect.objectContaining({
        scope_id: 'scope-new-1',
        staging_url: 'https://staging.example.com',
      }),
      { onConflict: 'scope_id' }
    );
  });

  it('allows admin to create a new scope under normalized targetClientEmail, while rejecting invalid emails and ignoring targetClientEmail for non-admins or existing scopes', async () => {
    mocks.state.existingOrder = false;
    mocks.state.lockedExistingScope = null;

    const badReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-ALLOT-BAD',
        companyName: 'Bad Co',
        targetClientEmail: 'invalid-email',
      }),
    });
    const badRes = await POST(badReq);
    expect(badRes.status).toBe(400);

    const adminNewReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-ALLOT-NEW',
        companyName: 'Target Client Co',
        targetClientEmail: '  Founder@Target.io  ',
      }),
    });
    const adminNewRes = await POST(adminNewReq);
    expect(adminNewRes.status).toBe(200);

    const scopeInsert = mocks.insertFn.mock.calls.find(
      (call) => call[0]?.scope_code === 'SCOPE-ALLOT-NEW'
    )?.[0];
    expect(scopeInsert?.client_email).toBe('founder@target.io');

    // Non-admin passing targetClientEmail must stay pinned to verified sessionEmail
    vi.clearAllMocks();
    const clientReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-NONADMIN-NEW',
        companyName: 'Spoof Co',
        baseEngineTitle: 'Landing Page Core Engine',
        targetClientEmail: 'victim@target.io',
      }),
    });
    const clientRes = await POST(clientReq);
    expect(clientRes.status).toBe(200);
    const clientInsert = mocks.insertFn.mock.calls.find(
      (call) => call[0]?.scope_code === 'SCOPE-NONADMIN-NEW'
    )?.[0];
    expect(clientInsert?.client_email).toBe('client@example.com');

    // Existing scope ignores targetClientEmail
    vi.clearAllMocks();
    mocks.state.lockedExistingScope = {
      id: 'scope-existing',
      scope_code: 'SCOPE-EXIST-1',
      client_email: 'owner@existing.io',
      company_name: 'Existing Co',
      base_engine: 'Full-Stack Web Engine',
      features: [],
      deposit_paid: false,
    };
    const existingReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-EXIST-1',
        companyName: 'Existing Co',
        targetClientEmail: 'other@new.io',
      }),
    });
    const existingRes = await POST(existingReq);
    expect(existingRes.status).toBe(200);
    const existingUpdate = mocks.updateFn.mock.calls.find(
      (call) => call[0]?.scope_code === 'SCOPE-EXIST-1'
    )?.[0];
    expect(existingUpdate?.client_email).toBe('owner@existing.io');
  });

  it('persists inspirationLinks and removes stale onboarding_checklist.inspiration_links when explicitly cleared', async () => {
    mocks.state.existingOrder = true;
    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authorizedHeaders },
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        companyName: 'Acme Test Corp',
        baseEngineTitle: 'Landing Page Core Engine',
        inspirationLinks: '',
        onboardingChecklist: {
          inspiration_links: 'https://stale.example.com',
          taste_references_note: '',
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const scopeUpdate = mocks.updateFn.mock.calls.find(
      (call) => call[0]?.scope_code === 'SCOPE-10001'
    )?.[0];
    expect(scopeUpdate?.onboarding_checklist).toEqual({
      taste_references_note: '',
    });
  });

  it('preserves existing bespoke totals when admin updates an unlocked non-canonical scope without sending totals', async () => {
    mocks.state.lockedExistingScope = {
      id: 'scope-bespoke-1',
      scope_code: 'SCOPE-BESPOKE',
      client_email: 'founder@bespoke.io',
      company_name: 'Bespoke Labs',
      base_engine: 'Custom Bespoke Retainer Platform',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 245000,
      total_cost_usd: 3200,
      currency: 'INR',
      deposit_paid: false,
      beta_paid: false,
      balance_paid: false,
    };

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-BESPOKE',
        companyName: 'Bespoke Labs',
        baseEngineTitle: 'Custom Bespoke Retainer Platform',
        deliveryStage: 'architecture',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const scopeUpdate = mocks.updateFn.mock.calls.find(
      (call) => call[0]?.scope_code === 'SCOPE-BESPOKE'
    )?.[0];
    expect(scopeUpdate?.total_cost_inr).toBe(245000);
    expect(scopeUpdate?.total_cost_usd).toBe(3200);
  });
});
