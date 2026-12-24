import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Row = Record<string, unknown>;

const mocks = vi.hoisted(() => {
  const state = {
    scope: null as Row | null,
    promo: null as Row | null,
    clientRow: { id: 'client-uuid-1' } as Row | null,
    sessionEmail: 'client@example.com',
    rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
    rpcResponder: null as
      | ((
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ data: unknown; error: unknown }>)
      | null,
    writes: [] as Array<{ table: string; op: string; payload: unknown }>,
    prefixWrites: [] as string[],
    orderUpdates: [] as Row[],
    licenseInserts: [] as Row[],
    insertedOrders: [] as Row[],
    orderSequence: 0,
    fetchCalls: [] as unknown[],
    emailCalls: [] as unknown[],
  };

  const resetState = () => {
    state.scope = null;
    state.promo = null;
    state.clientRow = { id: 'client-uuid-1' };
    state.sessionEmail = 'client@example.com';
    state.rpcCalls = [];
    state.rpcResponder = null;
    state.writes = [];
    state.prefixWrites = [];
    state.orderUpdates = [];
    state.licenseInserts = [];
    state.insertedOrders = [];
    state.orderSequence = 0;
    state.fetchCalls = [];
    state.emailCalls = [];
  };

  const makeBuilder = (table: string) => {
    let action: 'select' | 'insert' | 'update' | 'upsert' = 'select';
    let payload: unknown = null;
    const filters: Array<[string, unknown]> = [];
    let executed = false;
    let cached: { data: unknown; error: unknown } = { data: null, error: null };

    const run = async (): Promise<{ data: unknown; error: unknown }> => {
      if (executed) return cached;
      executed = true;
      if (action === 'select') {
        if (table === 'client_scopes') {
          cached = { data: state.scope ? { ...state.scope } : null, error: null };
        } else if (table === 'promo_codes') {
          cached = { data: state.promo ? { ...state.promo } : null, error: null };
        } else if (table === 'clients') {
          cached = { data: state.clientRow ? { ...state.clientRow } : null, error: null };
        } else {
          cached = { data: null, error: null };
        }
        return cached;
      }
      if (action === 'insert') {
        state.writes.push({ table, op: 'insert', payload });
        if (table === 'playground_orders') {
          state.orderSequence += 1;
          const row = { id: `pg-order-${state.orderSequence}`, ...(payload as Row) };
          state.insertedOrders.push(row);
          cached = { data: { id: row.id }, error: null };
        } else if (table === 'playground_licenses') {
          state.licenseInserts.push(payload as Row);
          cached = { data: null, error: null };
        } else if (table === 'clients') {
          cached = { data: { id: 'client-uuid-new' }, error: null };
        } else {
          cached = { data: null, error: null };
        }
        return cached;
      }
      if (action === 'upsert') {
        state.writes.push({ table, op: 'upsert', payload });
        cached = { data: null, error: null };
        return cached;
      }
      state.writes.push({ table, op: 'update', payload });
      if (table === 'playground_orders') {
        state.orderUpdates.push(payload as Row);
        cached = { data: [{ id: 'updated-order' }], error: null };
        return cached;
      }
      cached = { data: [{ id: state.scope?.id ?? 'updated-row' }], error: null };
      return cached;
    };

    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => builder);
    builder.eq = vi.fn((col: string, val: unknown) => {
      filters.push([col, val]);
      return builder;
    });
    builder.in = vi.fn(() => builder);
    builder.ilike = vi.fn(() => builder);
    builder.order = vi.fn(() => builder);
    builder.limit = vi.fn(() => builder);
    builder.maybeSingle = vi.fn(async () => await run());
    builder.single = vi.fn(async () => await run());
    builder.insert = vi.fn((p: unknown) => {
      action = 'insert';
      payload = p;
      return builder;
    });
    builder.update = vi.fn((p: unknown) => {
      action = 'update';
      payload = p;
      return builder;
    });
    builder.upsert = vi.fn((p: unknown) => {
      action = 'upsert';
      payload = p;
      return builder;
    });
    builder.then = (
      resolve: (v: unknown) => unknown,
      reject: (e: unknown) => unknown
    ) => Promise.resolve(run()).then(resolve, reject);
    return builder;
  };

  const supabase = {
    from: vi.fn((table: string) => makeBuilder(table)),
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      if (state.rpcResponder) return await state.rpcResponder(fn, args);
      return { data: { redeemed: true, already_recorded: false, reason: 'ok' }, error: null };
    }),
  };

  return { state, resetState, supabase };
});

vi.mock('@/data/supabase', () => ({ supabase: mocks.supabase }));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mocks.state.sessionEmail),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn((email: string) => email === 'admin@prateeq.in'),
}));

vi.mock('@/lib/notificationPreferences', () => ({
  shouldSendClientEmail: vi.fn(async () => false),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPlaygroundFulfillmentEmail: vi.fn(async (...args: unknown[]) => {
    mocks.state.emailCalls.push(args);
    return true;
  }),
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
    checksum: 'h10-test-checksum',
    engines: [
      { id: 'landing', title: 'Landing Page Core Engine', priceINR: 30000, priceUSD: 400 },
      { id: 'saas', title: 'Full-Stack SaaS MVP Core Engine', priceINR: 175000, priceUSD: 2400 },
    ],
    features: [],
    brandAssets: [],
    maintenancePlans: [],
  })),
}));

import { POST as createOrderPOST } from '@/app/api/client/create-razorpay-order/route';
import { POST as playgroundCreateOrderPOST } from '@/app/api/playground/checkout/create-order/route';
import { POST as saveScopePOST } from '@/app/api/client/save-scope/route';

const baseScope = (overrides: Row = {}): Row => ({
  id: 'scope-h10-1',
  scope_code: 'SCOPE-H10-1',
  client_id: 'client-uuid-1',
  client_email: 'client@example.com',
  company_name: 'H10 Corp',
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
  signed_at: '2026-12-01T10:00:00.000Z',
  signed_by_email: 'client@example.com',
  sow_hash: 'a'.repeat(64),
  deposit_paid: false,
  beta_paid: false,
  balance_paid: false,
  is_fully_paid: false,
  catalog_version: 1,
  pricing_snapshot: null,
  onboarding_checklist: {},
  delivery_stage: 'architecture',
  status: 'Draft Proposal',
  metadata: {},
  ...overrides,
});

const freePromoInfo = {
  code: 'FREE100',
  discountType: 'percentage',
  discountValue: 100,
  discountAmountINR: 30000,
  discountAmountUSD: 400,
  promoCurrency: 'ALL',
};

const freePromoRow = {
  code: 'FREE100',
  discount_type: 'percentage',
  discount_value: 100,
  currency: 'ALL',
  max_uses: 1,
  used_count: 0,
  is_active: true,
  expires_at: null,
};

const tenPctPromoInfo = {
  code: 'PRATEEQ10',
  discountType: 'percentage',
  discountValue: 10,
  discountAmountINR: 3000,
  discountAmountUSD: 40,
  promoCurrency: 'ALL',
};

const tenPctPromoRow = {
  code: 'PRATEEQ10',
  discount_type: 'percentage',
  discount_value: 10,
  currency: 'ALL',
  max_uses: 1,
  used_count: 0,
  is_active: true,
  expires_at: null,
};

const serviceRequest = (body: Row) =>
  new Request('http://localhost/api/client/create-razorpay-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token' },
    body: JSON.stringify(body),
  });

const playgroundRequest = (body: Row) =>
  new Request('http://localhost/api/playground/checkout/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resetState();
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_h10';
  process.env.RAZORPAY_KEY_SECRET = 'secret_h10';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret_h10';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      mocks.state.fetchCalls.push({ url, init });
      const body = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ id: 'order_h10_rzp', amount: body.amount, currency: body.currency }),
        { status: 200 }
      );
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('H10 atomic promo redemption at order creation', () => {
  it('aborts zero-cost service checkout with 409 and no settlement writes when redeem_promo_code returns redeemed:false', async () => {
    mocks.state.scope = baseScope({
      total_cost_inr: 0,
      total_cost_usd: 0,
      metadata: { promoCode: freePromoInfo },
    });
    mocks.state.promo = freePromoRow;
    mocks.state.rpcResponder = async () => ({
      data: { redeemed: false, already_recorded: false, reason: 'unavailable_or_exhausted' },
      error: null,
    });

    const res = await createOrderPOST(serviceRequest({ scopeCode: 'SCOPE-H10-1' }));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('PROMO_NO_LONGER_VALID');

    expect(mocks.state.rpcCalls).toHaveLength(1);
    expect(mocks.state.rpcCalls[0].fn).toBe('redeem_promo_code');
    expect(mocks.state.rpcCalls[0].args).toEqual(
      expect.objectContaining({
        p_code: 'FREE100',
        p_scope_id: 'scope-h10-1',
        p_source: 'zero_cost',
      })
    );
    expect(mocks.state.writes).toHaveLength(0);
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('claims the zero-cost service promo before scope/invoice settlement writes', async () => {
    mocks.state.scope = baseScope({
      total_cost_inr: 0,
      total_cost_usd: 0,
      metadata: { promoCode: freePromoInfo },
    });
    mocks.state.promo = freePromoRow;
    mocks.state.rpcResponder = async () => ({
      data: [{ redeemed: true, already_recorded: false, reason: 'ok' }],
      error: null,
    });

    const res = await createOrderPOST(serviceRequest({ scopeCode: 'SCOPE-H10-1' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.zeroCostSettled).toBe(true);
    expect(json.amount).toBe(0);

    expect(mocks.state.rpcCalls).toHaveLength(1);
    expect(mocks.state.rpcCalls[0].args).toEqual(
      expect.objectContaining({ p_source: 'zero_cost', p_scope_id: 'scope-h10-1' })
    );
    expect(mocks.state.writes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table: 'client_scopes', op: 'update' }),
        expect.objectContaining({ table: 'invoices', op: 'insert' }),
      ])
    );
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('aborts a discounted non-zero service order with 409 before Razorpay when redemption is unavailable', async () => {
    mocks.state.scope = baseScope({
      total_cost_inr: 30000,
      metadata: { promoCode: tenPctPromoInfo },
    });
    mocks.state.promo = tenPctPromoRow;
    mocks.state.rpcResponder = async () => ({
      data: { redeemed: false, already_recorded: false, reason: 'unavailable_or_exhausted' },
      error: null,
    });

    const res = await createOrderPOST(serviceRequest({ scopeCode: 'SCOPE-H10-1' }));
    expect(res.status).toBe(409);
    expect(mocks.state.rpcCalls).toHaveLength(1);
    expect(mocks.state.rpcCalls[0].args).toEqual(
      expect.objectContaining({ p_code: 'PRATEEQ10', p_source: 'webhook' })
    );
    expect(mocks.state.writes).toHaveLength(0);
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('aborts zero-cost playground checkout with 409 and no paid order/license/email when redemption fails', async () => {
    mocks.state.promo = freePromoRow;
    mocks.state.rpcResponder = async () => ({
      data: [{ redeemed: false, already_recorded: false, reason: 'unavailable_or_exhausted' }],
      error: null,
    });

    const res = await playgroundCreateOrderPOST(
      playgroundRequest({
        productSlug: 'retriever',
        tierId: 'pro-starter',
        customerName: 'Buyer Free',
        customerEmail: 'free@example.com',
        currency: 'INR',
        referralCode: 'FREE100',
      })
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('PROMO_NO_LONGER_VALID');

    expect(mocks.state.insertedOrders).toHaveLength(1);
    expect(mocks.state.insertedOrders[0]).toEqual(
      expect.objectContaining({ amount: 0, status: 'pending' })
    );
    expect(mocks.state.orderUpdates).toEqual([
      expect.objectContaining({ status: 'failed' }),
    ]);
    expect(mocks.state.orderUpdates.some((u) => u.status === 'paid')).toBe(false);
    expect(mocks.state.licenseInserts).toHaveLength(0);
    expect(mocks.state.emailCalls).toHaveLength(0);
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('aborts discounted playground checkout with 409 before Razorpay when redemption fails', async () => {
    mocks.state.promo = {
      code: 'TESTFIVE',
      discount_type: 'fixed_price',
      discount_value: 5,
      currency: 'INR',
      max_uses: 1,
      used_count: 0,
      is_active: true,
      expires_at: null,
    };
    mocks.state.rpcResponder = async () => ({
      data: { redeemed: false, already_recorded: false, reason: 'unavailable_or_exhausted' },
      error: null,
    });

    const res = await playgroundCreateOrderPOST(
      playgroundRequest({
        productSlug: 'retriever',
        tierId: 'pro-starter',
        customerName: 'Buyer Five',
        customerEmail: 'five@example.com',
        currency: 'INR',
        referralCode: 'TESTFIVE',
      })
    );
    expect(res.status).toBe(409);
    expect(mocks.state.rpcCalls).toHaveLength(1);
    expect(mocks.state.rpcCalls[0].args).toEqual(
      expect.objectContaining({
        p_code: 'TESTFIVE',
        p_playground_order_id: 'pg-order-1',
        p_source: 'playground',
      })
    );
    expect(mocks.state.orderUpdates).toEqual([
      expect.objectContaining({ status: 'failed' }),
    ]);
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('settles exactly one of two concurrent last-use playground checkouts', async () => {
    mocks.state.promo = freePromoRow;
    let claimed = 0;
    mocks.state.rpcResponder = async () => {
      if (claimed >= 1) {
        return {
          data: { redeemed: false, already_recorded: false, reason: 'unavailable_or_exhausted' },
          error: null,
        };
      }
      claimed += 1;
      return { data: { redeemed: true, already_recorded: false, reason: 'ok' }, error: null };
    };

    const body = {
      productSlug: 'retriever',
      tierId: 'pro-starter',
      customerName: 'Concurrent Buyer',
      customerEmail: 'race@example.com',
      currency: 'INR',
      referralCode: 'FREE100',
    };
    const [resA, resB] = await Promise.all([
      playgroundCreateOrderPOST(playgroundRequest(body)),
      playgroundCreateOrderPOST(playgroundRequest(body)),
    ]);
    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const successRes = resA.status === 200 ? resA : resB;
    const successJson = await successRes.json();
    expect(successJson.zeroCostSettled).toBe(true);

    expect(mocks.state.rpcCalls).toHaveLength(2);
    expect(claimed).toBe(1);
    expect(mocks.state.orderUpdates.filter((u) => u.status === 'paid')).toHaveLength(1);
    expect(mocks.state.orderUpdates.filter((u) => u.status === 'failed')).toHaveLength(1);
    expect(mocks.state.licenseInserts).toHaveLength(1);
    expect(mocks.state.emailCalls).toHaveLength(1);
  });

  it('aborts admin depositPaid save-scope with 409 and no scope update when redemption fails', async () => {
    mocks.state.sessionEmail = 'admin@prateeq.in';
    mocks.state.scope = baseScope({
      id: 'scope-h10-admin',
      scope_code: 'ADMIN-SCOPE-H10',
      client_email: 'client@example.com',
      total_cost_inr: 30000,
      metadata: { promoCode: tenPctPromoInfo },
    });
    mocks.state.promo = tenPctPromoRow;
    mocks.state.rpcResponder = async () => ({
      data: { redeemed: false, already_recorded: false, reason: 'unavailable_or_exhausted' },
      error: null,
    });

    const res = await saveScopePOST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({
          scopeCode: 'ADMIN-SCOPE-H10',
          companyName: 'H10 Corp',
          baseEngineTitle: 'Landing Page Core Engine',
          selectedFeatures: [],
          depositPaid: true,
        }),
      })
    );
    expect(res.status).toBe(409);
    expect(mocks.state.rpcCalls).toHaveLength(1);
    expect(mocks.state.rpcCalls[0].args).toEqual(
      expect.objectContaining({
        p_code: 'PRATEEQ10',
        p_scope_id: 'scope-h10-admin',
        p_source: 'admin',
      })
    );
    expect(
      mocks.state.writes.filter((w) => w.table === 'client_scopes')
    ).toHaveLength(0);
  });
});
