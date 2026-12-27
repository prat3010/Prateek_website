import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { decryptSecret, hashSecret } from '@/lib/secretBox';

const mocks = vi.hoisted(() => {
  const state = {
    invalidToken: false,
    invalidSignature: false,
    catalogRow: null as Record<string, unknown> | null,
    promoRow: null as Record<string, unknown> | null,
    promoError: null as { message: string } | null,
    clientBillingState: '',
  };

  const mockScopeRow: Record<string, unknown> = {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-10001',
    client_id: 'client-uuid-1',
    client_email: 'client@example.com',
    company_name: 'Acme Test Corp',
    base_engine: 'Full-Stack SaaS MVP Core Engine',
    features: [],
    total_cost_inr: 175000,
    total_cost_usd: 2500,
    currency: 'INR',
    payment_structure: '50/50',
    signed_at: '2026-12-01T10:00:00.000Z',
    sow_hash: 'server-sow-hash-v1',
    deposit_paid: false,
    beta_paid: false,
    balance_paid: false,
  };

  const mockInvoiceRow: Record<string, unknown> = {
    id: 'invoice-uuid-1',
    scope_id: 'scope-uuid-1',
    customer_email: 'client@example.com',
    payment_status: 'pending',
    razorpay_payment_id: null,
    amount: 52500,
    currency: 'INR',
    milestone_name: '50% Scope Deposit & Development Lock',
    milestone_type: 'deposit',
    amount_paid: 0,
  };

  const makeSelectQuery = (data: unknown, error: unknown = null) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {
      eq: vi.fn(),
      ilike: vi.fn(),
      or: vi.fn(),
      order: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data, error }),
    };
    query.eq.mockReturnValue(query);
    query.ilike.mockReturnValue(query);
    query.or.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    return query;
  };

  const makeUpdateQuery = () => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {
      eq: vi.fn(),
      in: vi.fn(),
      select: vi.fn().mockResolvedValue({ data: [{ id: 'updated-record' }], error: null }),
    };
    query.eq.mockReturnValue(query);
    query.in.mockReturnValue(query);
    return query;
  };

  const insertFn = vi.fn().mockResolvedValue({ data: null, error: null });
  const upsertFn = vi.fn().mockResolvedValue({ data: null, error: null });
  const rpcFn = vi.fn().mockResolvedValue({
    data: [{ redeemed: true, already_redeemed: false, reason: 'ok', used_count: 1 }],
    error: null,
  });
  const updateFn = vi.fn((..._args: unknown[]) => {
    void _args;
    return makeUpdateQuery();
  });
  const fromFn = vi.fn((table: string) => {
    let rowData: unknown = null;
    let queryError: unknown = null;
    if (table === 'invoices') rowData = mockInvoiceRow;
    else if (table === 'client_scopes') rowData = mockScopeRow;
    else if (table === 'clients') rowData = { billing_state: state.clientBillingState };
    else if (table === 'pricing_catalog_versions') rowData = state.catalogRow;
    else if (table === 'promo_codes') {
      rowData = state.promoRow;
      queryError = state.promoError;
    }
    return {
      select: vi.fn(() => makeSelectQuery(rowData, queryError)),
      insert: insertFn,
      update: updateFn,
      upsert: upsertFn,
    };
  });

  return { state, mockScopeRow, mockInvoiceRow, fromFn, insertFn, upsertFn, updateFn, rpcFn };
});

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn().mockResolvedValue({
    tenantId: 'ret_tenant_auto_prov_123',
    apiKey: 'ret_api_key_secret_456',
    provisionedOnEngine: true,
  }),
  deactivateRetrieverEngineTenant: vi.fn().mockResolvedValue({
    deactivated: true,
    revokedKeyCount: 0,
  }),
}));

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: mocks.fromFn,
      rpc: mocks.rpcFn,
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (mocks.state.invalidToken) return null;
    return 'client@example.com';
  }),
  getVerifiedSessionUser: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (mocks.state.invalidToken) return null;
    return { id: 'user-uuid-1', email: 'client@example.com' };
  }),
}));

import { POST as createOrderPOST } from '@/app/api/client/create-razorpay-order/route';
import { SELLER_CONFIG } from '@/lib/invoicing';
import { POST as verifyPaymentPOST } from '@/app/api/client/verify-razorpay-payment/route';
import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.invalidToken = false;
  mocks.state.invalidSignature = false;
  mocks.state.promoRow = null;
  mocks.state.promoError = null;
  mocks.state.clientBillingState = '';
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_TNlzrkOYoHQLxv';
  process.env.RAZORPAY_KEY_SECRET = 'ocJs7m0Gr5GxIm4cMnyNT0pK';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'ocJs7m0Gr5GxIm4cMnyNT0pK';
  process.env.RAG_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 11).toString('base64');
});

const authorizedHeaders = { Authorization: 'Bearer valid-token' };

describe('POST /api/client/create-razorpay-order', () => {
  it('returns 401 without valid session', async () => {
    const req = new Request('http://localhost/api/client/create-razorpay-order', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
    });
    const res = await createOrderPOST(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 if scopeCode is missing', async () => {
    const req = new Request('http://localhost/api/client/create-razorpay-order', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({}),
    });
    const res = await createOrderPOST(req);
    expect(res.status).toBe(400);
  });

  it('creates Razorpay order and returns keyId with order details', async () => {
    // Mock global fetch for Razorpay API call
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'order_test_123456789',
          amount: 8750000,
          currency: 'INR',
        }),
      })
    );

    const req = new Request('http://localhost/api/client/create-razorpay-order', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
    });

    const res = await createOrderPOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.orderId).toBe('order_test_123456789');
    expect(json.amount).toBe(8750000);
    expect(json.keyId).toBe('rzp_test_TNlzrkOYoHQLxv');

    vi.unstubAllGlobals();
  });

  it('rejects unsigned 0-feature draft orders before Razorpay order creation (H9)', async () => {
    const fetchSpy = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          id: 'order_zero_feat_123',
          amount: payload.amount,
          currency: payload.currency,
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const originalFeatures = mocks.mockScopeRow.features;
    const originalEngine = mocks.mockScopeRow.base_engine;
    const originalTotalInr = mocks.mockScopeRow.total_cost_inr;
    const originalSignedAt = mocks.mockScopeRow.signed_at;
    const originalSowHash = mocks.mockScopeRow.sow_hash;
    mocks.mockScopeRow.features = [];
    mocks.mockScopeRow.base_engine = 'Landing Page Core Engine';
    mocks.mockScopeRow.total_cost_inr = 12345; // Tampered / stale non-canonical total
    mocks.mockScopeRow.signed_at = null;
    mocks.mockScopeRow.sow_hash = null;

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });

      const res = await createOrderPOST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('SOW_SIGNATURE_REQUIRED');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      mocks.mockScopeRow.features = originalFeatures;
      mocks.mockScopeRow.base_engine = originalEngine;
      mocks.mockScopeRow.total_cost_inr = originalTotalInr;
      mocks.mockScopeRow.signed_at = originalSignedAt;
      mocks.mockScopeRow.sow_hash = originalSowHash;
      vi.unstubAllGlobals();
    }
  });
});

describe('POST /api/client/verify-razorpay-payment', () => {
  const keySecret = 'ocJs7m0Gr5GxIm4cMnyNT0pK';
  const orderId = 'order_test_123456789';
  const paymentId = 'pay_test_987654321';
  const validSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  it('returns 400 when signature mismatches', async () => {
    const req = new Request('http://localhost/api/client/verify-razorpay-payment', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: 'invalid_signature_hash',
      }),
    });

    const res = await verifyPaymentPOST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('verification failed');
  });

  it('verifies a valid signature but leaves ledger updates to the webhook', async () => {
    const req = new Request('http://localhost/api/client/verify-razorpay-payment', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        scopeCode: 'SCOPE-10001',
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSignature,
      }),
    });

    const res = await verifyPaymentPOST(req);
    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.message).toContain('webhook');
  });
});

describe('POST /api/webhooks/razorpay', () => {
  const secret = 'ocJs7m0Gr5GxIm4cMnyNT0pK';

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '{"status":"indexed"}',
      json: async () => ({ status: 'indexed' }),
    }));
  });

  it('returns 400 when signature is missing', async () => {
    const req = new Request('http://localhost/api/webhooks/razorpay', {
      method: 'POST',
      body: JSON.stringify({ event: 'payment.captured' }),
    });
    const res = await webhookPOST(req);
    expect(res.status).toBe(400);
  });

  it('verifies valid webhook signature and updates invoice', async () => {
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_99999',
            order_id: 'order_test_123456789',
            amount: 5250000,
            currency: 'INR',
            notes: { scope_code: 'SCOPE-10001' },
          },
        },
      },
    });

    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    const req = new Request('http://localhost/api/webhooks/razorpay', {
      method: 'POST',
      headers: {
        'x-razorpay-signature': signature,
        'content-type': 'application/json',
      },
      body: payload,
    });

    const res = await webhookPOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe('ok');
  });

  it('provisions dedicated Retriever tenant and records retriever_tenant_id on 50% deposit capture', async () => {
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_deposit_50',
            order_id: 'order_test_123456789',
            amount: 5250000,
            currency: 'INR',
            notes: { scope_code: 'SCOPE-10001' },
          },
        },
      },
    });

    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    const req = new Request('http://localhost/api/webhooks/razorpay', {
      method: 'POST',
      headers: {
        'x-razorpay-signature': signature,
        'content-type': 'application/json',
      },
      body: payload,
    });

    const res = await webhookPOST(req);
    expect(res.status).toBe(200);
    expect(ensureRetrieverEngineTenant).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceName: expect.stringContaining('Acme Test Corp'),
      })
    );

    interface ScopeUpdateRecord {
      retriever_tenant_id?: string;
      deposit_paid?: boolean;
      metadata?: Record<string, unknown>;
    }
    const updateCalls = mocks.updateFn.mock.calls as Array<[ScopeUpdateRecord]>;
    // M8: the deposit CAS update must land before the engine-tenant binding update.
    const depositUpdate = updateCalls.find((call) => call[0]?.deposit_paid === true)?.[0];
    expect(depositUpdate).toBeDefined();
    expect(depositUpdate?.metadata?.retriever_api_key).toBeUndefined();
    const tenantBindUpdate = updateCalls.find(
      (call) => call[0]?.retriever_tenant_id === 'ret_tenant_auto_prov_123'
    )?.[0];
    expect(tenantBindUpdate).toBeDefined();
    expect(tenantBindUpdate?.deposit_paid).toBeUndefined();

    const tenantWrites = (mocks.upsertFn.mock.calls as Array<[Record<string, unknown>]>)
      .map((call) => call[0])
      .filter((row) => row.tenant_id === 'ret_tenant_auto_prov_123');
    expect(tenantWrites.length).toBeGreaterThan(0);
    for (const row of tenantWrites) {
      expect(row.api_key).toBe('');
      expect(row.api_key_hash === hashSecret('ret_api_key_secret_456') || row.api_key_hash === undefined).toBe(true);
      if (row.api_key_ciphertext) {
        expect(decryptSecret(String(row.api_key_ciphertext))).toBe('ret_api_key_secret_456');
      }
    }

    // Regression: the raw workspace key must never be persisted anywhere.
    const allWrites = [
      ...(mocks.insertFn.mock.calls as Array<[Record<string, unknown>]>),
      ...(mocks.upsertFn.mock.calls as Array<[Record<string, unknown>]>),
    ].map((call) => call[0]);
    expect(allWrites.some((row) => row.retriever_api_key === 'ret_api_key_secret_456')).toBe(false);
    expect(allWrites.some((row) => row.api_key === 'ret_api_key_secret_456')).toBe(false);
  });

  it('creates 30% staging beta order and handles beta capture without marking scope fully paid', async () => {
    mocks.mockScopeRow.payment_structure = '40/30/30';
    mocks.mockScopeRow.deposit_paid = true;
    mocks.mockScopeRow.beta_paid = false;
    mocks.mockScopeRow.balance_paid = false;
    mocks.mockInvoiceRow.milestone_name = '30% Staging Beta Milestone';
    mocks.mockInvoiceRow.milestone_type = 'beta';

    try {
      process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_TNlzrkOYoHQLxv';
      process.env.RAZORPAY_KEY_SECRET = secret;

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'order_beta_30_123',
          amount: 5250000,
          currency: 'INR',
        }),
      }));

      const orderReq = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          scopeCode: 'SCOPE-10001',
          milestoneType: 'beta',
        }),
      });

      const orderRes = await createOrderPOST(orderReq);
      expect(orderRes.status).toBe(200);
      const orderJson = await orderRes.json();
      expect(orderJson.orderId).toBe('order_beta_30_123');
      expect(orderJson.amount).toBe(5250000);

      mocks.updateFn.mockClear();

      const webhookPayload = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_beta_30_999',
              order_id: 'order_beta_30_123',
              amount: 5250000,
              currency: 'INR',
              notes: { scope_code: 'SCOPE-10001', milestone_type: 'beta' },
            },
          },
        },
      });
      const sig = crypto.createHmac('sha256', secret).update(webhookPayload).digest('hex');

      const webhookReq = new Request('http://localhost/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': sig,
          'content-type': 'application/json',
        },
        body: webhookPayload,
      });

      const webhookRes = await webhookPOST(webhookReq);
      expect(webhookRes.status).toBe(200);

      const updateCalls = mocks.updateFn.mock.calls as Array<[Record<string, unknown>]>;
      const betaScopeUpdate = updateCalls.find((c) => c[0]?.beta_paid === true)?.[0];
      expect(betaScopeUpdate).toBeDefined();
      expect(betaScopeUpdate?.delivery_stage).toBe('staging');
      expect(betaScopeUpdate?.balance_paid).toBeUndefined();
      expect(betaScopeUpdate?.is_fully_paid).toBeUndefined();
    } finally {
      mocks.mockScopeRow.payment_structure = '50/50';
      mocks.mockScopeRow.deposit_paid = false;
      mocks.mockScopeRow.beta_paid = false;
      mocks.mockScopeRow.balance_paid = false;
      mocks.mockInvoiceRow.milestone_name = '50% Scope Deposit & Development Lock';
      mocks.mockInvoiceRow.milestone_type = 'deposit';
      vi.unstubAllGlobals();
    }
  });

  it('charges the signed snapshot total and logs pricing_drift_events when live catalog changes after sign-off', async () => {
    const questionnaireDefaults = (await import('@/data/intakeQuestionnaireDefaults.json')).default;
    const inflatedCatalog = structuredClone(questionnaireDefaults);
    // Double the Landing Page price from ₹30,000 -> ₹60,000 in live catalog v2
    inflatedCatalog.engines[0].priceINR = 60000;
    inflatedCatalog.engines[0].priceUSD = 800;

    mocks.state.catalogRow = {
      version: 2,
      catalog_json: inflatedCatalog,
      checksum_sha256: 'v2-checksum',
    };
    mocks.mockScopeRow.base_engine = 'Landing Page Core Engine';
    mocks.mockScopeRow.features = ['User Auth & Client Portal (Google/Magic Link)'];
    mocks.mockScopeRow.brand_asset = 'Standard';
    mocks.mockScopeRow.maintenance_plan = 'Self-Managed (30-Day Warranty)';
    mocks.mockScopeRow.total_cost_inr = 55000; // Signed at ₹30k + ₹25k
    mocks.mockScopeRow.total_cost_usd = 750;
    mocks.mockScopeRow.payment_structure = '50/50';
    mocks.mockScopeRow.deposit_paid = false;
    const prevSignedAt = mocks.mockScopeRow.signed_at;
    const prevSowHash = mocks.mockScopeRow.sow_hash;
    mocks.mockScopeRow.signed_at = '2026-10-20T10:30:00.000Z';
    mocks.mockScopeRow.sow_hash = 'signed-hash-v1';

    try {
      process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_TNlzrkOYoHQLxv';
      process.env.RAZORPAY_KEY_SECRET = 'test_secret';

      const fetchStub = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'order_locked_snapshot_1',
          amount: 2750000, // 50% of ₹55,000 in paise
          currency: 'INR',
        }),
      });
      vi.stubGlobal('fetch', fetchStub);

      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: {
          authorization: 'Bearer valid-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });

      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);
      const rzpCallBody = JSON.parse(String(fetchStub.mock.calls[0]?.[1]?.body));
      expect(rzpCallBody.amount).toBe(2750000); // Locked ₹27,500 deposit, NOT inflated ₹42,500
      expect(mocks.insertFn).toHaveBeenCalledWith(
        expect.objectContaining({
          scope_code: 'SCOPE-10001',
          signed_total_inr: 55000,
          catalog_total_inr: 85000,
          catalog_version: 2,
        })
      );
    } finally {
      mocks.state.catalogRow = null;
      mocks.mockScopeRow.signed_at = prevSignedAt;
      mocks.mockScopeRow.sow_hash = prevSowHash;
      mocks.mockScopeRow.base_engine = 'Full-Stack SaaS MVP Core Engine';
      mocks.mockScopeRow.features = [];
      mocks.mockScopeRow.total_cost_inr = 175000;
      mocks.mockScopeRow.total_cost_usd = 2500;
      vi.unstubAllGlobals();
    }
  });
});

import { POST as createSubPOST } from '@/app/api/client/create-razorpay-subscription/route';
import { POST as verifySubPOST } from '@/app/api/client/verify-razorpay-subscription/route';

describe('POST /api/client/create-razorpay-subscription', () => {
  it('returns 500 when Razorpay credentials are missing', async () => {
    delete process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    const req = new Request('http://localhost/api/client/create-razorpay-subscription', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ planId: 'plan_starter_inr' }),
    });

    const res = await createSubPOST(req);
    expect(res.status).toBe(500);
  });
});

describe('POST /api/client/verify-razorpay-subscription', () => {
  const stubVerifiedSubscriptionFetch = (
    subscription: Record<string, unknown>,
    plan?: Record<string, unknown>
  ) =>
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/v1/plans/')) {
          return new Response(
            JSON.stringify(
              plan ?? {
                id: 'plan_default',
                item: { amount: 599900, currency: 'INR' },
              }
            ),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify(subscription), { status: 200 });
      })
    );

  const futureEndSeconds = () => Math.floor(Date.now() / 1000) + 12 * 24 * 60 * 60;

  it('returns 400 when subscription ID is missing', async () => {
    const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    const res = await verifySubPOST(req);
    expect(res.status).toBe(400);
  });

  it('verifies valid subscription signature, status, charged amount, and upgrades tier', async () => {
    const subId = 'sub_live_123456';
    const payId = 'pay_live_654321';
    const secret = process.env.RAZORPAY_KEY_SECRET || 'ocJs7m0Gr5GxIm4cMnyNT0pK';
    const sig = crypto.createHmac('sha256', secret).update(`${payId}|${subId}`).digest('hex');

    const fetchSpy = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/v1/plans/')) {
        return new Response(
          JSON.stringify({
            id: 'plan_RzpProInr123',
            item: { amount: 599900, currency: 'INR' },
            notes: { plan_key: 'pro_inr' },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: subId,
          plan_id: 'plan_RzpProInr123',
          status: 'active',
          paid_count: 1,
          current_end: futureEndSeconds(),
          notes: {
            plan_id: 'pro_inr',
            client_email: 'client@example.com',
            subscription_type: 'rag_saas',
          },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        razorpaySubscriptionId: subId,
        razorpayPaymentId: payId,
        razorpaySignature: sig,
        planId: 'plan_pro_inr',
      }),
    });

    const res = await verifySubPOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.planTier).toBe('pro');

    const tenantInsert = (mocks.insertFn.mock.calls as Array<[Record<string, unknown>]>)
      .map((call) => call[0])
      .find((row) => row.tenant_id === 'ret_tenant_auto_prov_123');
    expect(tenantInsert?.api_key).toBe('');
    expect(decryptSecret(String(tenantInsert?.api_key_ciphertext))).toBe('ret_api_key_secret_456');

    const credentialWrite = (mocks.upsertFn.mock.calls as Array<[Record<string, unknown>]>)
      .map((call) => call[0])
      .find((row) => row.tenant_id === 'ret_tenant_auto_prov_123');
    expect(credentialWrite?.api_key).toBe('');
    expect(decryptSecret(String(credentialWrite?.api_key_ciphertext))).toBe('ret_api_key_secret_456');
    vi.unstubAllGlobals();
  });

  it('binds subscription tier to Razorpay verified notes.plan_id instead of tampered client payload.planId', async () => {
    const subId = 'sub_live_tamper_1';
    const payId = 'pay_live_tamper_1';
    const secret = process.env.RAZORPAY_KEY_SECRET || 'ocJs7m0Gr5GxIm4cMnyNT0pK';
    const sig = crypto.createHmac('sha256', secret).update(`${payId}|${subId}`).digest('hex');

    stubVerifiedSubscriptionFetch(
      {
        id: subId,
        plan_id: 'plan_RzpStarterInr1',
        status: 'active',
        paid_count: 1,
        current_end: futureEndSeconds(),
        notes: {
          plan_id: 'starter_inr',
          client_email: 'client@example.com',
          subscription_type: 'rag_saas',
        },
      },
      {
        id: 'plan_RzpStarterInr1',
        item: { amount: 199900, currency: 'INR' },
        notes: { plan_key: 'starter_inr' },
      }
    );

    const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        razorpaySubscriptionId: subId,
        razorpayPaymentId: payId,
        razorpaySignature: sig,
        planId: 'business_inr', // Tampered higher tier
      }),
    });

    const res = await verifySubPOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.planTier).toBe('starter');
    vi.unstubAllGlobals();
  });

  it('uses verified Razorpay current_end and rejects an expired subscription period', async () => {
    const subId = 'sub_live_expiry_1';
    const payId = 'pay_live_expiry_1';
    const secret = process.env.RAZORPAY_KEY_SECRET || 'ocJs7m0Gr5GxIm4cMnyNT0pK';
    const sig = crypto.createHmac('sha256', secret).update(`${payId}|${subId}`).digest('hex');
    const futureEnd = futureEndSeconds();

    stubVerifiedSubscriptionFetch(
      {
        id: subId,
        plan_id: 'plan_RzpProInr123',
        status: 'active',
        paid_count: 1,
        current_end: futureEnd,
        notes: {
          plan_id: 'pro_inr',
          client_email: 'client@example.com',
          subscription_type: 'rag_saas',
        },
      },
      {
        id: 'plan_RzpProInr123',
        item: { amount: 599900, currency: 'INR' },
        notes: { plan_key: 'pro_inr' },
      }
    );

    const makeReq = () =>
      new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: {
          authorization: 'Bearer valid-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          razorpaySubscriptionId: subId,
          razorpayPaymentId: payId,
          razorpaySignature: sig,
        }),
      });

    const req = makeReq();
    const res = await verifySubPOST(req);
    expect(res.status).toBe(200);
    const expectedPeriodEnd = new Date(futureEnd * 1000).toISOString();
    expect(mocks.upsertFn).toHaveBeenCalledWith(
      expect.objectContaining({ current_period_end: expectedPeriodEnd }),
      expect.anything()
    );
    vi.unstubAllGlobals();

    mocks.upsertFn.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            id: subId,
            plan_id: 'plan_RzpProInr123',
            status: 'active',
            paid_count: 1,
            current_end: Math.floor(Date.now() / 1000) - 60,
            notes: {
              plan_id: 'pro_inr',
              client_email: 'client@example.com',
              subscription_type: 'rag_saas',
            },
          }),
          { status: 200 }
        )
      )
    );
    const expiredRes = await verifySubPOST(makeReq());
    expect(expiredRes.status).toBe(400);
    expect(mocks.upsertFn).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('POST /api/client/create-razorpay-order promo & zero-cost hardening', () => {
  it('computes 300-paise deposit order for INR fixed_price = 5 promo (50/50 split)', async () => {
    const fetchSpy = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          id: 'order_fixed_five_123',
          amount: payload.amount,
          currency: payload.currency,
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const prevFeatures = mocks.mockScopeRow.features;
    const prevEngine = mocks.mockScopeRow.base_engine;
    const prevBrand = mocks.mockScopeRow.brand_asset;
    const prevMaint = mocks.mockScopeRow.maintenance_plan;
    const prevTotalInr = mocks.mockScopeRow.total_cost_inr;
    const prevMetadata = mocks.mockScopeRow.metadata;

    mocks.mockScopeRow.features = [];
    mocks.mockScopeRow.base_engine = 'Landing Page Core Engine';
    mocks.mockScopeRow.brand_asset = 'I Have Everything Ready';
    mocks.mockScopeRow.maintenance_plan = 'Self-Managed (Complimentary 30-Day Warranty)';
    mocks.mockScopeRow.total_cost_inr = 5;
    mocks.mockScopeRow.metadata = {
      promoCode: {
        code: 'TESTFIVE',
        discountType: 'fixed_price',
        discountValue: 5,
        discountAmountINR: 29995,
        discountAmountUSD: 0,
        promoCurrency: 'INR',
      },
    };
    mocks.state.promoRow = {
      code: 'TESTFIVE',
      discount_type: 'fixed_price',
      discount_value: 5,
      currency: 'INR',
      max_uses: 10,
      used_count: 0,
      is_active: true,
      expires_at: null,
      min_order_amount: 0,
    };

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });

      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.orderId).toBe('order_fixed_five_123');
      // 50/50 milestone breakdown of INR 5 yields INR 3 upfront deposit = 300 paise
      expect(json.amount).toBe(300);
      expect(json.currency).toBe('INR');
    } finally {
      mocks.mockScopeRow.features = prevFeatures;
      mocks.mockScopeRow.base_engine = prevEngine;
      mocks.mockScopeRow.brand_asset = prevBrand;
      mocks.mockScopeRow.maintenance_plan = prevMaint;
      mocks.mockScopeRow.total_cost_inr = prevTotalInr;
      mocks.mockScopeRow.metadata = prevMetadata;
      vi.unstubAllGlobals();
    }
  });

  it('returns 409 PROMO_NO_LONGER_VALID when a stored promo was deactivated before checkout', async () => {
    const prevFeatures = mocks.mockScopeRow.features;
    const prevEngine = mocks.mockScopeRow.base_engine;
    const prevMetadata = mocks.mockScopeRow.metadata;

    mocks.mockScopeRow.features = [];
    mocks.mockScopeRow.base_engine = 'Landing Page Core Engine';
    mocks.mockScopeRow.metadata = {
      promoCode: {
        code: 'NINETYNINE',
        discountType: 'percentage',
        discountValue: 99,
        discountAmountINR: 29700,
        discountAmountUSD: 396,
        promoCurrency: 'ALL',
      },
    };
    mocks.state.promoRow = {
      code: 'NINETYNINE',
      discount_type: 'percentage',
      discount_value: 99,
      currency: 'ALL',
      max_uses: null,
      used_count: 0,
      is_active: false,
      expires_at: null,
    };

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('PROMO_NO_LONGER_VALID');
      expect(json.promoCode).toBe('NINETYNINE');
    } finally {
      mocks.mockScopeRow.features = prevFeatures;
      mocks.mockScopeRow.base_engine = prevEngine;
      mocks.mockScopeRow.metadata = prevMetadata;
    }
  });

  it('requires SOW sign-off and executes atomic zero-cost settlement for 100% promos', async () => {
    const prevFeatures = mocks.mockScopeRow.features;
    const prevEngine = mocks.mockScopeRow.base_engine;
    const prevBrand = mocks.mockScopeRow.brand_asset;
    const prevMaint = mocks.mockScopeRow.maintenance_plan;
    const prevTotalInr = mocks.mockScopeRow.total_cost_inr;
    const prevMetadata = mocks.mockScopeRow.metadata;
    const prevSignedAt = mocks.mockScopeRow.signed_at;
    const prevSowHash = mocks.mockScopeRow.sow_hash;

    mocks.mockScopeRow.features = [];
    mocks.mockScopeRow.base_engine = 'Landing Page Core Engine';
    mocks.mockScopeRow.brand_asset = 'I Have Everything Ready';
    mocks.mockScopeRow.maintenance_plan = 'Self-Managed (Complimentary 30-Day Warranty)';
    mocks.mockScopeRow.total_cost_inr = 0;
    mocks.mockScopeRow.signed_at = null;
    mocks.mockScopeRow.sow_hash = null;
    mocks.mockScopeRow.metadata = {
      promoCode: {
        code: 'FREE100',
        discountType: 'percentage',
        discountValue: 100,
        discountAmountINR: 30000,
        discountAmountUSD: 400,
        promoCurrency: 'ALL',
      },
    };
    mocks.state.promoRow = {
      code: 'FREE100',
      discount_type: 'percentage',
      discount_value: 100,
      currency: 'ALL',
      max_uses: 5,
      used_count: 0,
      is_active: true,
      expires_at: null,
    };

    try {
      // Unsigned SOW must be rejected with 400
      const unsignedReq = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const unsignedRes = await createOrderPOST(unsignedReq);
      expect(unsignedRes.status).toBe(400);

      // Signed SOW settles cleanly at ₹0 without opening Razorpay checkout
      mocks.mockScopeRow.signed_at = '2026-12-08T12:00:00.000Z';
      mocks.mockScopeRow.sow_hash = 'signed-sow-hash-v1';
      const signedReq = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const signedRes = await createOrderPOST(signedReq);
      expect(signedRes.status).toBe(200);
      const json = await signedRes.json();
      expect(json.zeroCostSettled).toBe(true);
      expect(json.amount).toBe(0);
      expect(mocks.insertFn).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 0,
          payment_status: 'paid',
          razorpay_payment_id: 'PROMO_ZERO_COST',
        })
      );
      expect(mocks.rpcFn).toHaveBeenCalledWith(
        'redeem_promo_code',
        expect.objectContaining({
          p_code: 'FREE100',
          p_source: 'zero_cost',
          p_scope_code: 'SCOPE-10001',
        })
      );
    } finally {
      mocks.mockScopeRow.features = prevFeatures;
      mocks.mockScopeRow.base_engine = prevEngine;
      mocks.mockScopeRow.brand_asset = prevBrand;
      mocks.mockScopeRow.maintenance_plan = prevMaint;
      mocks.mockScopeRow.total_cost_inr = prevTotalInr;
      mocks.mockScopeRow.metadata = prevMetadata;
      mocks.mockScopeRow.signed_at = prevSignedAt;
      mocks.mockScopeRow.sow_hash = prevSowHash;
    }
  });

  it('rejects expired unsigned deposit orders with 410 QUOTE_EXPIRED while allowing signed-but-unpaid scopes', async () => {
    const prevSignedAt = mocks.mockScopeRow.signed_at;
    const prevSowHash = mocks.mockScopeRow.sow_hash;
    const prevValidUntil = (mocks.mockScopeRow as Record<string, unknown>).valid_until;
    const prevDepositPaid = mocks.mockScopeRow.deposit_paid;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          id: 'order_signed_past_expiry',
          amount: 8750000,
          currency: 'INR',
        }),
      })
    );

    (mocks.mockScopeRow as Record<string, unknown>).valid_until = '2020-01-01T00:00:00.000Z';
    mocks.mockScopeRow.signed_at = null;
    mocks.mockScopeRow.sow_hash = null;
    mocks.mockScopeRow.deposit_paid = false;

    try {
      const expiredReq = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const expiredRes = await createOrderPOST(expiredReq);
      expect(expiredRes.status).toBe(410);
      const expiredJson = await expiredRes.json();
      expect(expiredJson.code).toBe('QUOTE_EXPIRED');

      // Signed scope ignores expiry and proceeds to Razorpay order creation
      mocks.mockScopeRow.signed_at = '2026-12-08T12:00:00.000Z';
      mocks.mockScopeRow.sow_hash = 'signed-sow-hash-v1';
      const signedReq = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const signedRes = await createOrderPOST(signedReq);
      expect(signedRes.status).toBe(200);
    } finally {
      mocks.mockScopeRow.signed_at = prevSignedAt;
      mocks.mockScopeRow.sow_hash = prevSowHash;
      mocks.mockScopeRow.deposit_paid = prevDepositPaid;
      if (prevValidUntil === undefined) {
        delete (mocks.mockScopeRow as Record<string, unknown>).valid_until;
      } else {
        (mocks.mockScopeRow as Record<string, unknown>).valid_until = prevValidUntil;
      }
      vi.unstubAllGlobals();
    }
  });

  it('bills 100% upfront for FDE diagnostic scopes and rejects beta/balance milestones', async () => {
    const prevEngine = mocks.mockScopeRow.base_engine;
    const prevInr = mocks.mockScopeRow.total_cost_inr;
    const prevUsd = mocks.mockScopeRow.total_cost_usd;
    const prevFeatures = mocks.mockScopeRow.features;
    const prevDepositPaid = mocks.mockScopeRow.deposit_paid;
    const prevDiscovery = (mocks.mockScopeRow as Record<string, unknown>).discovery;

    mocks.mockScopeRow.base_engine = '48-Hour Problem Diagnosis';
    mocks.mockScopeRow.total_cost_inr = 20000;
    mocks.mockScopeRow.total_cost_usd = 300;
    mocks.mockScopeRow.features = [];
    mocks.mockScopeRow.deposit_paid = false;
    (mocks.mockScopeRow as Record<string, unknown>).discovery = {
      mode: 'fde',
      phase: 'diagnosis',
      status: 'intake',
      problem_statement: 'Manual quoting slows sales deals down significantly.',
      current_workflow: 'Copy-pasting requirements from email to spreadsheets.',
      systems: [],
      stakeholders: [],
      success_metrics: [],
      unknowns: [],
      assumptions: [],
      out_of_scope: [],
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'order_fde_100', amount: 2000000, currency: 'INR' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_TNlzrkOYoHQLxv';
    process.env.RAZORPAY_KEY_SECRET = 'ocJs7m0Gr5GxIm4cMnyNT0pK';

    try {
      const betaReq = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001', milestoneType: 'balance' }),
      });
      const betaRes = await createOrderPOST(betaReq);
      expect(betaRes.status).toBe(400);

      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.amount).toBe(2000000);
      const rzpCallBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
      expect(rzpCallBody.amount).toBe(2000000);
      expect(rzpCallBody.notes.original_amount).toBe(20000);
      const invoiceWrite = [
        ...(mocks.insertFn.mock.calls as Array<[Record<string, unknown>]>),
        ...(mocks.updateFn.mock.calls as Array<[Record<string, unknown>]>),
      ]
        .map((c) => c[0])
        .find((row) => typeof row.milestone_name === 'string' && row.milestone_name.includes('Problem Diagnosis'));
      expect(String(invoiceWrite?.milestone_name || '')).toContain('100%');
    } finally {
      mocks.mockScopeRow.base_engine = prevEngine;
      mocks.mockScopeRow.total_cost_inr = prevInr;
      mocks.mockScopeRow.total_cost_usd = prevUsd;
      mocks.mockScopeRow.features = prevFeatures;
      mocks.mockScopeRow.deposit_paid = prevDepositPaid;
      if (prevDiscovery === undefined) {
        delete (mocks.mockScopeRow as Record<string, unknown>).discovery;
      } else {
        (mocks.mockScopeRow as Record<string, unknown>).discovery = prevDiscovery;
      }
      vi.unstubAllGlobals();
    }
  });

  it('charges credited stored total (not catalog price) for signed linked pilot scopes with parent_scope_id', async () => {
    const prevEngine = mocks.mockScopeRow.base_engine;
    const prevInr = mocks.mockScopeRow.total_cost_inr;
    const prevUsd = mocks.mockScopeRow.total_cost_usd;
    const prevFeatures = mocks.mockScopeRow.features;
    const prevDepositPaid = mocks.mockScopeRow.deposit_paid;
    const prevSignedAt = mocks.mockScopeRow.signed_at;
    const prevSowHash = (mocks.mockScopeRow as Record<string, unknown>).sow_hash;
    const prevPaymentStructure = mocks.mockScopeRow.payment_structure;
    const prevParentScopeId = (mocks.mockScopeRow as Record<string, unknown>).parent_scope_id;
    const prevDiscovery = (mocks.mockScopeRow as Record<string, unknown>).discovery;

    mocks.mockScopeRow.base_engine = 'Full-Stack SaaS MVP Core Engine';
    mocks.mockScopeRow.total_cost_inr = 155000;
    mocks.mockScopeRow.total_cost_usd = 2100;
    mocks.mockScopeRow.features = [];
    mocks.mockScopeRow.deposit_paid = false;
    mocks.mockScopeRow.signed_at = '2026-12-01T10:00:00.000Z';
    mocks.mockScopeRow.payment_structure = '50/50';
    (mocks.mockScopeRow as Record<string, unknown>).sow_hash = 'server-sow-hash-linked-pilot';
    (mocks.mockScopeRow as Record<string, unknown>).parent_scope_id = 'parent-audit-uuid';
    (mocks.mockScopeRow as Record<string, unknown>).discovery = {
      mode: 'fde',
      phase: 'pilot',
      status: 'confirmed',
      problem_statement: 'Manual quoting slows sales deals down significantly.',
      current_workflow: 'Copy-pasting requirements from email to spreadsheets.',
      systems: [],
      stakeholders: [],
      success_metrics: [{ metric: 'Turnaround', baseline: '2d', target: '<2h' }],
      unknowns: [],
      assumptions: [],
      out_of_scope: [],
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'order_pilot_credited', amount: 7750000, currency: 'INR' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_TNlzrkOYoHQLxv';
    process.env.RAZORPAY_KEY_SECRET = 'ocJs7m0Gr5GxIm4cMnyNT0pK';

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);
      const rzpCallBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
      // 50% of credited 155,000 INR = 77,500 INR = 7,750,000 paise (NOT 8,750,000 from catalog 175,000)
      expect(rzpCallBody.amount).toBe(7750000);
      expect(rzpCallBody.notes.original_amount).toBe(77500);
    } finally {
      mocks.mockScopeRow.base_engine = prevEngine;
      mocks.mockScopeRow.total_cost_inr = prevInr;
      mocks.mockScopeRow.total_cost_usd = prevUsd;
      mocks.mockScopeRow.features = prevFeatures;
      mocks.mockScopeRow.deposit_paid = prevDepositPaid;
      mocks.mockScopeRow.signed_at = prevSignedAt;
      mocks.mockScopeRow.payment_structure = prevPaymentStructure;
      if (prevSowHash === undefined) {
        delete (mocks.mockScopeRow as Record<string, unknown>).sow_hash;
      } else {
        (mocks.mockScopeRow as Record<string, unknown>).sow_hash = prevSowHash;
      }
      if (prevParentScopeId === undefined) {
        delete (mocks.mockScopeRow as Record<string, unknown>).parent_scope_id;
      } else {
        (mocks.mockScopeRow as Record<string, unknown>).parent_scope_id = prevParentScopeId;
      }
      if (prevDiscovery === undefined) {
        delete (mocks.mockScopeRow as Record<string, unknown>).discovery;
      } else {
        (mocks.mockScopeRow as Record<string, unknown>).discovery = prevDiscovery;
      }
      vi.unstubAllGlobals();
    }
  });
});

describe('POST /api/client/create-razorpay-order M11 GST place of supply', () => {
  const findInsertedInvoice = () => {
    const inserted = (mocks.insertFn.mock.calls as Array<[Record<string, unknown>]>)
      .map((call) => call[0])
      .filter((row) => row && 'tax_breakup' in row);
    const updated = (mocks.updateFn.mock.calls as Array<[Record<string, unknown>]>)
      .map((call) => call[0])
      .filter((row) => row && 'tax_breakup' in row);
    return [...inserted, ...updated].pop();
  };
  const findClientBillingUpserts = () =>
    (mocks.upsertFn.mock.calls as Array<[Record<string, unknown>]>)
      .map((call) => call[0])
      .filter((row) => row.email === 'client@example.com' && 'billing_state' in row);

  it('persists a validated non-Delhi billing state and computes IGST-only tax breakup', async () => {
    const prevGstin = SELLER_CONFIG.gstin;
    SELLER_CONFIG.gstin = '07AAAAA0000A1Z5';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: 'order_m11_ka', amount: 8750000, currency: 'INR' }), {
          status: 200,
        })
      )
    );

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001', billingState: 'karnataka' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);

      expect(findClientBillingUpserts()).toContainEqual(
        expect.objectContaining({ email: 'client@example.com', billing_state: 'Karnataka' })
      );
      const invoiceRow = findInsertedInvoice();
      expect(invoiceRow).toMatchObject({
        place_of_supply: 'Karnataka',
        is_gst: true,
      });
      expect((invoiceRow?.tax_breakup as Record<string, number>).igst_amount).toBeGreaterThan(0);
      expect(invoiceRow?.tax_breakup).toMatchObject({
        is_interstate: true,
        cgst_amount: 0,
        sgst_amount: 0,
      });
    } finally {
      SELLER_CONFIG.gstin = prevGstin;
      vi.unstubAllGlobals();
    }
  });

  it('normalizes Delhi aliases and computes CGST + SGST for intra-state supply', async () => {
    const prevGstin = SELLER_CONFIG.gstin;
    SELLER_CONFIG.gstin = '07AAAAA0000A1Z5';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: 'order_m11_dl', amount: 8750000, currency: 'INR' }), {
          status: 200,
        })
      )
    );

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001', billingState: 'New Delhi' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);

      expect(findClientBillingUpserts()).toContainEqual(
        expect.objectContaining({ email: 'client@example.com', billing_state: 'Delhi' })
      );
      const invoiceRow = findInsertedInvoice();
      expect(invoiceRow?.place_of_supply).toBe('Delhi');
      const breakup = invoiceRow?.tax_breakup as Record<string, number>;
      expect(breakup.cgst_amount).toBeGreaterThan(0);
      expect(breakup.sgst_amount).toBeGreaterThan(0);
      expect(breakup.igst_amount).toBe(0);
      expect(breakup.is_interstate).toBe(false);
    } finally {
      SELLER_CONFIG.gstin = prevGstin;
      vi.unstubAllGlobals();
    }
  });

  it('falls back to the stored client billing_state when checkout omits billingState', async () => {
    const prevGstin = SELLER_CONFIG.gstin;
    SELLER_CONFIG.gstin = '07AAAAA0000A1Z5';
    mocks.state.clientBillingState = 'Maharashtra';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: 'order_m11_mh', amount: 8750000, currency: 'INR' }), {
          status: 200,
        })
      )
    );

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(200);

      expect(findClientBillingUpserts()).toHaveLength(0);
      const invoiceRow = findInsertedInvoice();
      expect(invoiceRow?.place_of_supply).toBe('Maharashtra');
      expect(invoiceRow?.tax_breakup).toMatchObject({
        is_interstate: true,
        cgst_amount: 0,
        sgst_amount: 0,
      });
      expect((invoiceRow?.tax_breakup as Record<string, number>).igst_amount).toBeGreaterThan(0);
    } finally {
      mocks.state.clientBillingState = '';
      SELLER_CONFIG.gstin = prevGstin;
      vi.unstubAllGlobals();
    }
  });

  it('rejects an invalid billing state before creating a Razorpay order or ledger row', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    try {
      const req = new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({ scopeCode: 'SCOPE-10001', billingState: 'Atlantis' }),
      });
      const res = await createOrderPOST(req);
      expect(res.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(findInsertedInvoice()).toBeUndefined();
      expect(findClientBillingUpserts()).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
