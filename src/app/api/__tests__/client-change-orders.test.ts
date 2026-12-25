import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const state = {
    invalidToken: false,
    existingScope: true,
    isPaid: true,
    isAdmin: false,
    changeOrderNotFound: false,
  };

  let mode: 'select' | 'update' = 'select';
  let lastSelected: Record<string, unknown> | null = null;
  let updatePayload: Record<string, unknown> = {};

  const selectFn = vi.fn();
  const eqFn = vi.fn();
  const neqFn = vi.fn();
  const inFn = vi.fn();
  const orderFn = vi.fn();
  const maybeSingleFn = vi.fn();
  const singleFn = vi.fn();
  const updateFn = vi.fn();
  const insertFn = vi.fn();

  const chain = {
    select: selectFn,
    eq: eqFn,
    neq: neqFn,
    in: inFn,
    order: orderFn,
    maybeSingle: maybeSingleFn,
    single: singleFn,
    update: updateFn,
    insert: insertFn,
  };

  selectFn.mockReturnValue(chain);
  eqFn.mockReturnValue(chain);
  neqFn.mockReturnValue(chain);
  inFn.mockReturnValue(chain);
  orderFn.mockResolvedValue({
    data: [
      {
        id: 'co-1',
        scope_id: 'scope-101',
        change_order_number: 'CO-SCOPE-10001-01',
        requested_by_email: 'client@example.com',
        added_features: ['Automated Email Workflows (Resend Transactional)'],
        removed_features: [],
        price_delta_inr: 25000,
        price_delta_usd: 350,
        timeline_impact: '+1 Week',
        status: 'invoiced',
        invoice_id: 'inv-co-1',
        created_at: new Date().toISOString(),
      },
    ],
    error: null,
  });

  maybeSingleFn.mockImplementation(async () => {
    if (mode === 'update') {
      return {
        data: { ...(lastSelected || { id: 'co-1', scope_id: 'scope-101' }), ...updatePayload },
        error: null,
      };
    }
    if (state.changeOrderNotFound) return { data: null, error: null };
    if (!state.existingScope) return { data: null, error: null };
    const row = {
        id: 'scope-101',
        scope_id: 'scope-101',
        scope_code: 'SCOPE-10001',
        client_email: 'client@example.com',
        company_name: 'Acme Test Labs',
        deposit_paid: state.isPaid,
        base_engine: 'Landing Page Core Engine',
        total_cost_inr: 100000,
        total_cost_usd: 1500,
        currency: 'INR',
        features: ['Automated Email Workflows (Resend Transactional)'],
        added_features: ['Automated Email Workflows (Resend Transactional)'],
        removed_features: [],
        price_delta_inr: 10000,
        price_delta_usd: 120,
        invoice_id: 'inv-co-1',
        status: 'invoiced',
      };
    lastSelected = row;
    return { data: row, error: null };
  });

  singleFn.mockResolvedValue({
    data: {
      id: 'co-1',
      change_order_number: 'CO-SCOPE-10001-01',
      price_delta_inr: 25000,
      price_delta_usd: 350,
      status: 'approved',
    },
    error: null,
  });

  updateFn.mockImplementation((payload: Record<string, unknown>) => {
    mode = 'update';
    updatePayload = payload || {};
    return chain;
  });
  insertFn.mockReturnValue(chain);

  const fromFn = vi.fn((_table: string) => {
    mode = 'select';
    updatePayload = {};
    return chain;
  });

  return { state, selectFn, eqFn, neqFn, inFn, orderFn, maybeSingleFn, singleFn, updateFn, insertFn, chain, fromFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: mocks.fromFn,
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (mocks.state.invalidToken) return null;
    return mocks.state.isAdmin ? 'prateeqsharma@gmail.com' : 'client@example.com';
  }),
}));

import { GET, POST, PATCH } from '@/app/api/client/change-orders/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.invalidToken = false;
  mocks.state.existingScope = true;
  mocks.state.isPaid = true;
});

const authorizedHeaders = {
  Authorization: 'Bearer valid-token',
  'Content-Type': 'application/json',
};

describe('GET /api/client/change-orders', () => {
  it('returns 401 without a valid session token', async () => {
    const req = new Request('http://localhost/api/client/change-orders?scopeCode=SCOPE-10001');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 when scopeCode is missing', async () => {
    const req = new Request('http://localhost/api/client/change-orders', {
      headers: authorizedHeaders,
    });
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Missing scopeCode parameter');
  });

  it('returns change orders for the authorized scope', async () => {
    const req = new Request('http://localhost/api/client/change-orders?scopeCode=SCOPE-10001', {
      headers: authorizedHeaders,
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.changeOrders).toHaveLength(1);
    expect(body.changeOrders[0].change_order_number).toBe('CO-SCOPE-10001-01');
  });
});

describe('POST /api/client/change-orders', () => {
  it('returns 401 without authorization', async () => {
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 if scopeCode is missing', async () => {
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({ addedFeatures: ['AI Assistant'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 404 if scope does not exist or client does not own it', async () => {
    mocks.state.existingScope = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({ scopeCode: 'SCOPE-UNKNOWN' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it('returns 400 if scope deposit has not been paid', async () => {
    mocks.state.isPaid = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        addedFeatures: ['AI Assistant'],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Deposit has not been paid');
  });

  it('creates change order and generates invoice on valid catalog request', async () => {
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        addedFeatures: ['Headless Blog & CMS Content Management'],
        removedFeatures: [],
        priceDeltaINR: 999, // Tampered client delta ignored in favor of catalog pricing
        priceDeltaUSD: 1,
        timelineImpact: '+1 Week',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.changeOrder).toBeDefined();
    expect(body.changeOrder.change_order_number).toBe('CO-SCOPE-10001-01');
  });

  it('rejects unrecognized non-catalog features from non-admin clients with 400', async () => {
    mocks.state.isAdmin = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        addedFeatures: ['Arbitrary Unrecognized Feature'],
        removedFeatures: [],
        priceDeltaINR: 1,
        priceDeltaUSD: 1,
        timelineImpact: '+1 Week',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('canonical catalog modules');
  });

  it('allows admin custom line-item override for non-catalog features', async () => {
    mocks.state.isAdmin = true;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        addedFeatures: ['Custom Enterprise Integration'],
        removedFeatures: [],
        priceDeltaINR: 25000,
        priceDeltaUSD: 350,
        timelineImpact: '+1 Week',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it('expands transitive dependsOn features when creating a change order', async () => {
    mocks.state.isAdmin = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        addedFeatures: ['Booking & Appointments Module'],
        removedFeatures: [],
        timelineImpact: '+2 Weeks',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const insertArg = mocks.insertFn.mock.calls.find(
      (c) => Array.isArray(c[0]?.added_features)
    )?.[0];
    expect(insertArg?.added_features).toEqual(
      expect.arrayContaining([
        'Booking & Appointments Module',
        'Payment Gateway Integration (Razorpay)',
        'User Auth & Client Portal (Google/Magic Link)',
      ])
    );
  });
});

describe('PATCH /api/client/change-orders', () => {
  it('returns 403 when session is not an admin', async () => {
    mocks.state.isAdmin = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-1', action: 'approve' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(403);
  });

  it('returns 400 when changeOrderId or action is missing/invalid', async () => {
    mocks.state.isAdmin = true;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-1', action: 'invalid_action' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(400);
  });

  it('returns 404 when change order is not found in database', async () => {
    mocks.state.isAdmin = true;
    mocks.state.changeOrderNotFound = true;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-unknown', action: 'approve' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(404);
  });

  it('approves a change order when action is approve', async () => {
    mocks.state.isAdmin = true;
    mocks.state.changeOrderNotFound = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-1', action: 'approve' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.changeOrder.status).toBe('approved');
  });

  it('rejects a change order and cancels linked invoice when action is reject', async () => {
    mocks.state.isAdmin = true;
    mocks.state.changeOrderNotFound = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-1', action: 'reject' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.changeOrder.status).toBe('rejected');
  });

  it('settles and merges a change order when action is mark_paid', async () => {
    mocks.state.isAdmin = true;
    mocks.state.changeOrderNotFound = false;
    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-1', action: 'mark_paid' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.changeOrder.status).toBe('paid');
    const scopeUpdatePayload = mocks.updateFn.mock.calls.find(
      (c) => Array.isArray(c[0]?.features)
    )?.[0];
    expect(scopeUpdatePayload?.features).toEqual(
      expect.arrayContaining(['Automated Email Workflows (Resend Transactional)'])
    );
    expect(scopeUpdatePayload?.pricing_snapshot).toBeDefined();
  });

  it('resolves transitive dependsOn features during mark_paid merge even if added_features only lists booking', async () => {
    mocks.state.isAdmin = true;
    mocks.state.changeOrderNotFound = false;
    // 1st maybeSingle -> CO row; 2nd -> linkedScope (notification); 3rd -> full scope row (merge)
    const scopeRow = {
      id: 'scope-101',
      scope_code: 'SCOPE-10001',
      client_email: 'client@example.com',
      company_name: 'Acme Test Labs',
      base_engine: 'Landing Page Core Engine',
      features: ['Automated Email Workflows (Resend Transactional)'],
      brand_asset: 'All Brand Assets Ready (Figma, Adobe XD, Logo & Copy)',
      maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
      total_cost_inr: 45000,
      total_cost_usd: 550,
      currency: 'INR',
    };
    mocks.maybeSingleFn
      .mockResolvedValueOnce({
        data: {
          id: 'co-deps-1',
          scope_id: 'scope-101',
          change_order_number: 'CO-SCOPE-10001-02',
          requested_by_email: 'client@example.com',
          added_features: ['Booking & Appointments Module'],
          removed_features: [],
          price_delta_inr: 105000,
          price_delta_usd: 1320,
          invoice_id: 'inv-co-2',
          status: 'invoiced',
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: scopeRow, error: null })
      .mockResolvedValueOnce({
        data: {
          id: 'co-deps-1',
          scope_id: 'scope-101',
          change_order_number: 'CO-SCOPE-10001-02',
          requested_by_email: 'client@example.com',
          added_features: ['Booking & Appointments Module'],
          removed_features: [],
          price_delta_inr: 105000,
          price_delta_usd: 1320,
          invoice_id: 'inv-co-2',
          status: 'paid',
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: scopeRow, error: null });

    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'PATCH',
      headers: authorizedHeaders,
      body: JSON.stringify({ changeOrderId: 'co-deps-1', action: 'mark_paid' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const scopeUpdatePayload = mocks.updateFn.mock.calls.find(
      (c) => Array.isArray(c[0]?.features)
    )?.[0];
    expect(scopeUpdatePayload?.features).toEqual(
      expect.arrayContaining([
        'Automated Email Workflows (Resend Transactional)',
        'Booking & Appointments Module',
        'Payment Gateway Integration (Razorpay)',
        'User Auth & Client Portal (Google/Magic Link)',
      ])
    );
    expect(scopeUpdatePayload?.total_cost_inr).toBe(150000);
    expect(scopeUpdatePayload?.pricing_snapshot?.features?.length).toBeGreaterThanOrEqual(4);
  });

  it('supports creating and settling Change Orders on Quick Service scopes', async () => {
    mocks.state.isAdmin = false;
    mocks.state.changeOrderNotFound = false;
    mocks.maybeSingleFn
      .mockResolvedValueOnce({
        data: {
          id: 'scope-qs-1',
          scope_code: 'SCOPE-QS-01',
          client_id: 'client-qs-1',
          client_email: 'client@example.com',
          company_name: 'Quick Sprint Co',
          deposit_paid: true,
          base_engine: 'Quick Service: AI Chatbot Widget',
          features: ['AI Chatbot Widget'],
          brand_asset: 'Not Applicable (Existing Site)',
          maintenance_plan: 'Self-Managed (30-Day Warranty)',
          currency: 'INR',
          total_cost_inr: 20000,
          total_cost_usd: 250,
          metadata: { engineId: 'quick_service', quickServiceIds: ['chatbot'], featureIds: ['chatbot'] },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { id: 'inv-qs-co-1' },
        error: null,
      });
    mocks.singleFn.mockResolvedValueOnce({
      data: {
        id: 'co-qs-1',
        change_order_number: 'CO-SCOPE-QS-01-01',
        added_features: ['Core Web Vitals & Speed Optimization'],
        removed_features: [],
        price_delta_inr: 25000,
        price_delta_usd: 350,
        status: 'invoiced',
        invoice_id: 'inv-qs-co-1',
      },
      error: null,
    });

    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-QS-01',
        addedFeatures: ['Core Web Vitals & Speed Optimization'],
        removedFeatures: [],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.changeOrder.price_delta_inr).toBe(25000);
    expect(body.changeOrder.added_features).toEqual(['Core Web Vitals & Speed Optimization']);
  });

  it('rejects non-admin Quick Service Change Order that removes all remaining modules', async () => {
    mocks.state.isAdmin = false;
    mocks.maybeSingleFn.mockResolvedValueOnce({
      data: {
        id: 'scope-qs-only',
        scope_code: 'SCOPE-QS-ONLY',
        client_id: 'client-qs-1',
        client_email: 'client@example.com',
        company_name: 'Quick Sprint Co',
        deposit_paid: true,
        base_engine: 'Quick Service: AI Chatbot Widget',
        features: ['AI Chatbot Widget'],
        brand_asset: 'Not Applicable (Existing Site)',
        maintenance_plan: 'Self-Managed (30-Day Warranty)',
        currency: 'INR',
        total_cost_inr: 20000,
        total_cost_usd: 250,
        metadata: { engineId: 'quick_service', quickServiceIds: ['chatbot'] },
      },
      error: null,
    });

    const req = new Request('http://localhost/api/client/change-orders', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-QS-ONLY',
        addedFeatures: [],
        removedFeatures: ['AI Chatbot Widget'],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('retain at least one active module');
  });
});

