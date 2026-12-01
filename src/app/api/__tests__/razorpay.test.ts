import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

const mocks = vi.hoisted(() => {
  const state = {
    invalidToken: false,
    invalidSignature: false,
  };

  const mockScopeRow: Record<string, unknown> = {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-10001',
    client_id: 'client-uuid-1',
    client_email: 'client@example.com',
    company_name: 'Acme Test Corp',
    total_cost_inr: 175000,
    total_cost_usd: 2500,
    currency: 'INR',
    payment_structure: '50/50',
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
  };

  const makeSelectQuery = (data: unknown) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {
      eq: vi.fn(),
      ilike: vi.fn(),
      or: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
    };
    query.eq.mockReturnValue(query);
    query.ilike.mockReturnValue(query);
    query.or.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    return query;
  };

  const makeUpdateQuery = () => {
    const query = {
      eq: vi.fn(),
      select: vi.fn().mockResolvedValue({ data: [{ id: 'updated-record' }], error: null }),
    };
    query.eq.mockReturnValue(query);
    return query;
  };

  const insertFn = vi.fn().mockResolvedValue({ data: null, error: null });
  const upsertFn = vi.fn().mockResolvedValue({ data: null, error: null });
  const updateFn = vi.fn((..._args: unknown[]) => {
    void _args;
    return makeUpdateQuery();
  });
  const fromFn = vi.fn((table: string) => {
    let rowData: unknown = null;
    if (table === 'invoices') rowData = mockInvoiceRow;
    else if (table === 'client_scopes') rowData = mockScopeRow;
    return {
      select: vi.fn(() => makeSelectQuery(rowData)),
      insert: insertFn,
      update: updateFn,
      upsert: upsertFn,
    };
  });

  return { state, mockScopeRow, mockInvoiceRow, fromFn, insertFn, upsertFn, updateFn };
});

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn().mockResolvedValue({
    tenantId: 'ret_tenant_auto_prov_123',
    apiKey: 'ret_api_key_secret_456',
    provisionedOnEngine: true,
  }),
}));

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
import { POST as verifyPaymentPOST } from '@/app/api/client/verify-razorpay-payment/route';
import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.invalidToken = false;
  mocks.state.invalidSignature = false;
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_TNlzrkOYoHQLxv';
  process.env.RAZORPAY_KEY_SECRET = 'ocJs7m0Gr5GxIm4cMnyNT0pK';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'ocJs7m0Gr5GxIm4cMnyNT0pK';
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
    const scopeUpdate = updateCalls.find((call) => call[0]?.retriever_tenant_id === 'ret_tenant_auto_prov_123')?.[0];
    expect(scopeUpdate).toBeDefined();
    expect(scopeUpdate?.deposit_paid).toBe(true);
    expect(scopeUpdate?.metadata?.retriever_api_key).toBe('ret_api_key_secret_456');
  });

  it('creates 30% staging beta order and handles beta capture without marking scope fully paid', async () => {
    mocks.mockScopeRow.payment_structure = '40/30/30';
    mocks.mockScopeRow.deposit_paid = true;
    mocks.mockScopeRow.beta_paid = false;
    mocks.mockScopeRow.balance_paid = false;
    mocks.mockInvoiceRow.milestone_name = '30% Staging Beta Milestone';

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

  it('verifies valid subscription signature and upgrades tier', async () => {
    const subId = 'sub_live_123456';
    const payId = 'pay_live_654321';
    const secret = process.env.RAZORPAY_KEY_SECRET || 'ocJs7m0Gr5GxIm4cMnyNT0pK';
    const sig = crypto.createHmac('sha256', secret).update(`${payId}|${subId}`).digest('hex');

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
  });
});
