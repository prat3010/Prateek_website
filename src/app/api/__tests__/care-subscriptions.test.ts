import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

const mocks = vi.hoisted(() => {
  const state = {
    invalidToken: false,
    invalidSignature: false,
  };

  const mockScopeRow = {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-10001',
    client_id: 'client-uuid-1',
    client_email: 'client@example.com',
    company_name: 'Acme Test Corp',
    total_cost_inr: 175000,
    total_cost_usd: 2500,
    currency: 'INR',
    maintenance_plan: 'Standard Care Plan',
    maintenance_status: 'inactive',
    maintenance_subscription_id: '',
    maintenance_current_period_end: null,
  };

  const mockInvoiceRow = {
    id: 'invoice-uuid-1',
    scope_id: 'scope-uuid-1',
    customer_email: 'client@example.com',
    payment_status: 'pending',
    razorpay_payment_id: null,
  };

  const makeSelectQuery = (data: unknown) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {
      eq: vi.fn(),
      or: vi.fn(),
      limit: vi.fn(),
      order: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
    };
    query.eq.mockReturnValue(query);
    query.or.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    query.order.mockReturnValue(query);
    return query;
  };

  const makeUpdateQuery = () => {
    const query = {
      eq: vi.fn().mockResolvedValue({ data: [{ id: 'updated-record' }], error: null }),
      select: vi.fn().mockResolvedValue({ data: [{ id: 'updated-record' }], error: null }),
    };
    return query;
  };

  const insertFn = vi.fn().mockResolvedValue({ data: null, error: null });
  const upsertFn = vi.fn().mockResolvedValue({ data: null, error: null });
  const mockUpdateFn = vi.fn(() => makeUpdateQuery());
  const fromFn = vi.fn((table: string) => ({
    select: vi.fn(() => makeSelectQuery(table === 'invoices' ? mockInvoiceRow : mockScopeRow)),
    insert: insertFn,
    update: mockUpdateFn,
    upsert: upsertFn,
  }));

  return { state, fromFn, insertFn, upsertFn, mockUpdateFn, mockScopeRow, mockInvoiceRow };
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
    return 'client@example.com';
  }),
  getVerifiedSessionUser: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (mocks.state.invalidToken) return null;
    return { id: 'user-uuid-1', email: 'client@example.com' };
  }),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPaymentConfirmationNotifications: vi.fn().mockResolvedValue(true),
  sendRetrieverSubscriptionNotifications: vi.fn().mockResolvedValue(true),
  sendFinalBalanceSettlementNotifications: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn().mockResolvedValue({
    tenantId: 'tn_mock_test',
    apiKey: 'ret_live_mock',
    apiKeyHash: 'hash_mock',
  }),
  deactivateRetrieverEngineTenant: vi.fn().mockResolvedValue({
    deactivated: true,
    revokedKeyCount: 0,
  }),
}));

import { resolvePlanSpec, POST as createSubPOST } from '@/app/api/client/create-razorpay-subscription/route';
import { POST as verifySubPOST } from '@/app/api/client/verify-razorpay-subscription/route';
import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';
import { resolveMaintenancePlanKey } from '@/lib/clientOrder';
import { sendPaymentConfirmationNotifications } from '@/lib/emailNotification';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.invalidToken = false;
  mocks.state.invalidSignature = false;
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_mock_key';
  process.env.RAZORPAY_KEY_SECRET = 'test_secret_mock_key';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'test_secret_mock_key';
  process.env.RAG_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 13).toString('base64');
});

const authorizedHeaders = { Authorization: 'Bearer valid-token' };

describe('Milestone 4: Care Plan Recurring Billing & Subscriptions', () => {
  describe('Plan Specification & Resolution', () => {
    it('correctly maps maintenance plan names and currencies via resolveMaintenancePlanKey', () => {
      expect(resolveMaintenancePlanKey('Basic Care Plan', 'INR')).toBe('care_basic_inr');
      expect(resolveMaintenancePlanKey('Basic Care Plan', 'USD')).toBe('care_basic_usd');
      expect(resolveMaintenancePlanKey('Standard Care Plan', 'INR')).toBe('care_standard_inr');
      expect(resolveMaintenancePlanKey('Standard Care Plan', 'USD')).toBe('care_standard_usd');
      expect(resolveMaintenancePlanKey('Premium AI & Dev SLA Care Plan', 'INR')).toBe('care_premium_inr');
      expect(resolveMaintenancePlanKey('Premium AI & Dev SLA Care Plan', 'USD')).toBe('care_premium_usd');
    });

    it('resolves canonical plan specifications for Care Plans', () => {
      const basicInr = resolvePlanSpec('care_basic_inr');
      expect(basicInr.amount).toBe(500000);
      expect(basicInr.currency).toBe('INR');
      expect(basicInr.tier).toBe('basic');
      expect(basicInr.isCarePlan).toBe(true);

      const standardUsd = resolvePlanSpec('care_standard_usd');
      expect(standardUsd.amount).toBe(14000);
      expect(standardUsd.currency).toBe('USD');
      expect(standardUsd.tier).toBe('standard');
      expect(standardUsd.isCarePlan).toBe(true);

      const premiumInr = resolvePlanSpec('care_premium_inr');
      expect(premiumInr.amount).toBe(3500000);
      expect(premiumInr.currency).toBe('INR');
      expect(premiumInr.tier).toBe('premium');
      expect(premiumInr.isCarePlan).toBe(true);
    });

    it('preserves Retriever SaaS resolution without regression', () => {
      const starterInr = resolvePlanSpec('starter_inr');
      expect(starterInr.tier).toBe('starter');
      expect(starterInr.currency).toBe('INR');
      expect(starterInr.isCarePlan).toBeFalsy();

      const proUsd = resolvePlanSpec('pro_usd');
      expect(proUsd.tier).toBe('pro');
      expect(proUsd.currency).toBe('USD');
    });
  });

  describe('POST /api/client/create-razorpay-subscription', () => {
    it('creates a care plan subscription with scopeCode and subscriptionType', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_123');
      vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_123');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.includes('/v1/plans') && (!init?.method || init.method === 'GET')) {
          return new Response(JSON.stringify({ items: [] }), { status: 200 });
        }
        if (url.includes('/v1/plans')) {
          return new Response(JSON.stringify({ id: 'plan_rzp_care_std' }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: 'sub_rzp_care_123', plan_id: 'plan_rzp_care_std', status: 'created' }), { status: 200 });
      });

      const req = new Request('http://localhost/api/client/create-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          planId: 'care_standard_inr',
          scopeCode: 'SCOPE-10001',
        }),
      });

      const res = await createSubPOST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.subscriptionId).toBe('sub_rzp_care_123');
      expect(json.planId).toBe('care_standard_inr');
      expect(json.tier).toBe('standard');
      expect(json.subscriptionType).toBe('care_plan');
      expect(json.scopeCode).toBe('SCOPE-10001');

      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    });

    it('rejects a non-owner passing another client scopeCode (403) without calling Razorpay', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_123');
      vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_123');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
      const originalEmail = mocks.mockScopeRow.client_email;
      mocks.mockScopeRow.client_email = 'victim@example.com';
      try {
        const req = new Request('http://localhost/api/client/create-razorpay-subscription', {
          method: 'POST',
          headers: authorizedHeaders,
          body: JSON.stringify({
            planId: 'care_standard_inr',
            scopeCode: 'SCOPE-10001',
          }),
        });

        const res = await createSubPOST(req);
        expect(res.status).toBe(403);
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        mocks.mockScopeRow.client_email = originalEmail;
        fetchSpy.mockRestore();
        vi.unstubAllEnvs();
      }
    });

    it('rejects a non-care plan with scopeCode and a care plan that mismatches the scope plan/currency', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_123');
      vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_123');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
      try {
        const nonCareReq = new Request('http://localhost/api/client/create-razorpay-subscription', {
          method: 'POST',
          headers: authorizedHeaders,
          body: JSON.stringify({
            planId: 'starter_inr',
            scopeCode: 'SCOPE-10001',
          }),
        });
        const nonCareRes = await createSubPOST(nonCareReq);
        expect(nonCareRes.status).toBe(400);

        const mismatchReq = new Request('http://localhost/api/client/create-razorpay-subscription', {
          method: 'POST',
          headers: authorizedHeaders,
          body: JSON.stringify({
            planId: 'care_basic_inr',
            scopeCode: 'SCOPE-10001',
          }),
        });
        const mismatchRes = await createSubPOST(mismatchReq);
        expect(mismatchRes.status).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
        vi.unstubAllEnvs();
      }
    });

    it('rejects unauthenticated requests in production mode', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      mocks.state.invalidToken = true;

      const req = new Request('http://localhost/api/client/create-razorpay-subscription', {
        method: 'POST',
        headers: { Authorization: 'Bearer invalid' },
        body: JSON.stringify({ planId: 'care_basic_inr' }),
      });

      const res = await createSubPOST(req);
      expect(res.status).toBe(401);

      vi.unstubAllEnvs();
    });
  });

  describe('POST /api/client/verify-razorpay-subscription', () => {
    const stubRazorpaySubscriptionFetch = (overrideNotes?: Record<string, string>) => {
      const futureEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
      return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/v1/plans/')) {
          return new Response(
            JSON.stringify({
              id: 'plan_RzpCareStd123',
              item: { amount: 1000000, currency: 'INR' },
              notes: { plan_key: 'care_standard_inr' },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            id: 'sub_care_123',
            plan_id: 'plan_RzpCareStd123',
            status: 'active',
            paid_count: 1,
            current_end: futureEnd,
            notes: {
              scope_code: 'SCOPE-10001',
              subscription_type: 'care_plan',
              plan_id: 'care_standard_inr',
              client_email: 'client@example.com',
              ...overrideNotes,
            },
          }),
          { status: 200 }
        );
      });
    };

    it('verifies care plan subscription, updates client_scopes preserving canonical maintenance_plan, and skips Retriever engine provisioning', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = stubRazorpaySubscriptionFetch();
      const validSig = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_care_456|sub_care_123')
        .digest('hex');

      const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          razorpaySubscriptionId: 'sub_care_123',
          razorpayPaymentId: 'pay_care_456',
          razorpaySignature: validSig,
          planId: 'care_standard_inr',
          scopeCode: 'SCOPE-10001',
          subscriptionType: 'care_plan',
        }),
      });

      const res = await verifySubPOST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.subscriptionType).toBe('care_plan');
      expect(json.planTier).toBe('standard');
      expect(json.scopeCode).toBe('SCOPE-10001');

      expect(mocks.mockUpdateFn).toHaveBeenCalledWith(
        expect.objectContaining({
          maintenance_plan: 'Standard Care Plan',
          maintenance_status: 'active',
          maintenance_subscription_id: 'sub_care_123',
        })
      );

      // Verify Retriever engine tenant was NOT provisioned
      expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();

      // Verify invoice upsert was called
      expect(mocks.upsertFn).toHaveBeenCalled();

      // Verify payment confirmation email was triggered
      expect(sendPaymentConfirmationNotifications).toHaveBeenCalledWith(
        expect.objectContaining({
          clientEmail: 'client@example.com',
          scopeCode: 'SCOPE-10001',
          amount: 10000,
          currency: 'INR',
        })
      );
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    });

    it('binds planTier to verified Razorpay subscription notes instead of tampered client payload.planId', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = stubRazorpaySubscriptionFetch({ plan_id: 'care_standard_inr' });
      const validSig = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_care_456|sub_care_123')
        .digest('hex');

      const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          razorpaySubscriptionId: 'sub_care_123',
          razorpayPaymentId: 'pay_care_456',
          razorpaySignature: validSig,
          planId: 'care_premium_inr',
          scopeCode: 'SCOPE-10001',
          subscriptionType: 'care_plan',
        }),
      });

      const res = await verifySubPOST(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.planTier).toBe('standard');
      expect(mocks.mockUpdateFn).toHaveBeenCalledWith(
        expect.objectContaining({
          maintenance_plan: 'Standard Care Plan',
        })
      );

      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    });

    it('rejects care-plan verification when verified notes name a non-care plan or a mismatched care plan', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const validSig = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_care_456|sub_care_123')
        .digest('hex');

      const attempt = async (planId: string) => {
        const fetchSpy = stubRazorpaySubscriptionFetch({ plan_id: planId });
        try {
          mocks.mockUpdateFn.mockClear();
          mocks.upsertFn.mockClear();
          const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
            method: 'POST',
            headers: authorizedHeaders,
            body: JSON.stringify({
              razorpaySubscriptionId: 'sub_care_123',
              razorpayPaymentId: 'pay_care_456',
              razorpaySignature: validSig,
              scopeCode: 'SCOPE-10001',
              subscriptionType: 'care_plan',
            }),
          });
          const res = await verifySubPOST(req);
          expect(res.status).toBe(400);
          expect(mocks.mockUpdateFn).not.toHaveBeenCalled();
          expect(mocks.upsertFn).not.toHaveBeenCalled();
        } finally {
          fetchSpy.mockRestore();
        }
      };

      await attempt('starter_inr');
      await attempt('care_basic_inr');
      vi.unstubAllEnvs();
    });

    it('rejects care-plan verification when the subscription is not bound to a scope', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const futureEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/v1/plans/')) {
          return new Response(
            JSON.stringify({
              id: 'plan_RzpCareStd123',
              item: { amount: 1000000, currency: 'INR' },
              notes: { plan_key: 'care_standard_inr' },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            id: 'sub_care_unbound',
            plan_id: 'plan_RzpCareStd123',
            status: 'active',
            paid_count: 1,
            current_end: futureEnd,
            notes: {
              subscription_type: 'care_plan',
              plan_id: 'care_standard_inr',
              client_email: 'client@example.com',
            },
          }),
          { status: 200 }
        );
      });
      try {
        mocks.mockUpdateFn.mockClear();
        mocks.upsertFn.mockClear();
        const validSig = crypto
          .createHmac('sha256', 'test_secret_mock_key')
          .update('pay_care_unbound|sub_care_unbound')
          .digest('hex');
        const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
          method: 'POST',
          headers: authorizedHeaders,
          body: JSON.stringify({
            razorpaySubscriptionId: 'sub_care_unbound',
            razorpayPaymentId: 'pay_care_unbound',
            razorpaySignature: validSig,
            scopeCode: 'SCOPE-10001',
            subscriptionType: 'care_plan',
          }),
        });
        const res = await verifySubPOST(req);
        expect(res.status).toBe(400);
        expect(mocks.mockUpdateFn).not.toHaveBeenCalled();
        expect(mocks.upsertFn).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
        vi.unstubAllEnvs();
      }
    });

    it('rejects verification when Razorpay GET /v1/subscriptions fails', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ error: { description: 'Not found' } }), { status: 404 })
      );
      const validSig = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_care_456|sub_care_123')
        .digest('hex');

      const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          razorpaySubscriptionId: 'sub_care_123',
          razorpayPaymentId: 'pay_care_456',
          razorpaySignature: validSig,
          planId: 'care_standard_inr',
          scopeCode: 'SCOPE-10001',
          subscriptionType: 'care_plan',
        }),
      });

      const res = await verifySubPOST(req);
      expect(res.status).toBe(400);

      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    });

    it('resolves plan via Razorpay /v1/plans/{id} when notes.plan_id is absent even if notes.tier is set, and by verified care amount', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const futureEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/v1/subscriptions/')) {
          return new Response(
            JSON.stringify({
              id: 'sub_usd_tier_only',
              plan_id: 'plan_RzpProUsd123',
              status: 'active',
              paid_count: 1,
              current_end: futureEnd,
              notes: {
                tier: 'pro',
                subscription_type: 'rag_saas',
                client_email: 'client@example.com',
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('/v1/plans/plan_RzpProUsd123')) {
          return new Response(
            JSON.stringify({
              id: 'plan_RzpProUsd123',
              item: { amount: 7900, currency: 'USD' },
              notes: { plan_key: 'pro_usd' },
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      });

      const validSigUsd = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_usd_1|sub_usd_tier_only')
        .digest('hex');

      const usdReq = new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          razorpaySubscriptionId: 'sub_usd_tier_only',
          razorpayPaymentId: 'pay_usd_1',
          razorpaySignature: validSigUsd,
        }),
      });
      const usdRes = await verifySubPOST(usdReq);
      expect(usdRes.status).toBe(200);
      expect(mocks.upsertFn).toHaveBeenCalledWith(
        expect.objectContaining({
          currency: 'USD',
          amount: 79,
        }),
        expect.anything()
      );
      fetchSpy.mockRestore();

      mocks.upsertFn.mockClear();
      const careFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/v1/subscriptions/')) {
          return new Response(
            JSON.stringify({
              id: 'sub_care_no_plan',
              plan_id: 'plan_Unknown123456',
              status: 'active',
              paid_count: 1,
              current_end: futureEnd,
              notes: {
                scope_code: 'SCOPE-10001',
                subscription_type: 'care_plan',
                client_email: 'client@example.com',
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes('/v1/plans/plan_Unknown123456')) {
          return new Response(
            JSON.stringify({
              id: 'plan_Unknown123456',
              item: { amount: 1000000, currency: 'INR' },
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      });

      const validSigCare = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_care_fb|sub_care_no_plan')
        .digest('hex');

      const careReq = new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          razorpaySubscriptionId: 'sub_care_no_plan',
          razorpayPaymentId: 'pay_care_fb',
          razorpaySignature: validSigCare,
          scopeCode: 'SCOPE-10001',
          subscriptionType: 'care_plan',
        }),
      });
      const careRes = await verifySubPOST(careReq);
      const careJson = await careRes.json();
      expect(careRes.status).toBe(200);
      expect(careJson.planTier).toBe('standard');
      expect(mocks.upsertFn).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 10000,
          currency: 'INR',
        }),
        expect.anything()
      );
      careFetchSpy.mockRestore();
      vi.unstubAllEnvs();
    });

    it('fails closed with 503 when supabase is unavailable in production on care-plan verify', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = stubRazorpaySubscriptionFetch();
      vi.doMock('@/data/supabase', () => ({ supabase: null }));
      vi.resetModules();
      const { POST: verifyWithNullDb } = await import('../client/verify-razorpay-subscription/route');

      const validSig = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_mock_care_456|sub_care_123')
        .digest('hex');

      const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
        method: 'POST',
        headers: authorizedHeaders,
        body: JSON.stringify({
          razorpaySubscriptionId: 'sub_care_123',
          razorpayPaymentId: 'pay_mock_care_456',
          razorpaySignature: validSig,
          planId: 'care_standard_inr',
          scopeCode: 'SCOPE-10001',
          subscriptionType: 'care_plan',
        }),
      });

      const res = await verifyWithNullDb(req);
      expect(res.status).toBe(503);

      fetchSpy.mockRestore();
      vi.doUnmock('@/data/supabase');
      vi.unstubAllEnvs();
    });

    it('rejects attaching a care plan subscription to an unclaimed scope without client_email', async () => {
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_mock_key');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
      const fetchSpy = stubRazorpaySubscriptionFetch();
      const validSig = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update('pay_care_456|sub_care_123')
        .digest('hex');

      const originalEmail = mocks.mockScopeRow.client_email;
      (mocks.mockScopeRow as { client_email: string | null }).client_email = null;
      try {
        const req = new Request('http://localhost/api/client/verify-razorpay-subscription', {
          method: 'POST',
          headers: authorizedHeaders,
          body: JSON.stringify({
            razorpaySubscriptionId: 'sub_care_123',
            razorpayPaymentId: 'pay_care_456',
            razorpaySignature: validSig,
            planId: 'care_standard_inr',
            scopeCode: 'SCOPE-10001',
            subscriptionType: 'care_plan',
          }),
        });
        const res = await verifySubPOST(req);
        expect(res.status).toBe(403);
      } finally {
        fetchSpy.mockRestore();
        mocks.mockScopeRow.client_email = originalEmail;
        vi.unstubAllEnvs();
      }
    });
  });

  describe('POST /api/webhooks/razorpay (Care Plan Lifecycle)', () => {
    const generateWebhookRequest = (event: string, payload: unknown) => {
      const rawBody = JSON.stringify(payload);
      const signature = crypto
        .createHmac('sha256', 'test_secret_mock_key')
        .update(rawBody)
        .digest('hex');

      return new Request('http://localhost/api/webhooks/razorpay', {
        method: 'POST',
        headers: {
          'x-razorpay-signature': signature,
          'Content-Type': 'application/json',
        },
        body: rawBody,
      });
    };

    it('handles subscription.charged for a care plan without triggering Retriever engine', async () => {
      const webhookPayload = {
        event: 'subscription.charged',
        event_id: 'evt_care_charged_1',
        payload: {
          subscription: {
            entity: {
              id: 'sub_care_test_999',
              current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
              notes: {
                subscription_type: 'care_plan',
                scope_code: 'SCOPE-10001',
                client_email: 'client@example.com',
                plan_id: 'care_standard_inr',
              },
            },
          },
          payment: {
            entity: {
              id: 'pay_care_test_888',
            },
          },
        },
      };

      const req = generateWebhookRequest('subscription.charged', webhookPayload);
      const res = await webhookPOST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.subscription_type).toBe('care_plan');
      expect(json.maintenance_status).toBe('active');
      expect(json.scope_code).toBe('SCOPE-10001');

      // Ensure Retriever engine tenant provisioning was bypassed
      expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    });

    it('handles subscription.cancelled for a care plan by marking status cancelled', async () => {
      const webhookPayload = {
        event: 'subscription.cancelled',
        event_id: 'evt_care_cancelled_1',
        payload: {
          subscription: {
            entity: {
              id: 'sub_care_test_999',
              notes: {
                subscription_type: 'care_plan',
                scope_code: 'SCOPE-10001',
                client_email: 'client@example.com',
                plan_id: 'care_standard_inr',
              },
            },
          },
        },
      };

      const req = generateWebhookRequest('subscription.cancelled', webhookPayload);
      const res = await webhookPOST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.subscription_type).toBe('care_plan');
      expect(json.maintenance_status).toBe('cancelled');
    });

    it('handles subscription.paused for a care plan by marking status paused', async () => {
      const webhookPayload = {
        event: 'subscription.paused',
        event_id: 'evt_care_paused_1',
        payload: {
          subscription: {
            entity: {
              id: 'sub_care_test_999',
              notes: {
                subscription_type: 'care_plan',
                scope_code: 'SCOPE-10001',
                client_email: 'client@example.com',
                plan_id: 'care_standard_inr',
              },
            },
          },
        },
      };

      const req = generateWebhookRequest('subscription.paused', webhookPayload);
      const res = await webhookPOST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.subscription_type).toBe('care_plan');
      expect(json.maintenance_status).toBe('paused');
    });

    it('ignores care-plan mutation when notes.client_email does not match the scope owner', async () => {
      const originalEmail = mocks.mockScopeRow.client_email;
      mocks.mockScopeRow.client_email = 'victim@example.com';
      mocks.mockUpdateFn.mockClear();
      mocks.upsertFn.mockClear();
      try {
        const webhookPayload = {
          event: 'subscription.charged',
          event_id: 'evt_care_email_mismatch_1',
          payload: {
            subscription: {
              entity: {
                id: 'sub_attacker_999',
                current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
                notes: {
                  subscription_type: 'care_plan',
                  scope_code: 'SCOPE-10001',
                  client_email: 'client@example.com',
                  plan_id: 'care_standard_inr',
                },
              },
            },
            payment: {
              entity: { id: 'pay_attacker_mismatch', amount: 1000000, currency: 'INR' },
            },
          },
        };

        const res = await webhookPOST(generateWebhookRequest('subscription.charged', webhookPayload));
        const json = await res.json();

        expect(res.status).toBe(200);
        expect(json.ignored).toBe('care_plan_scope_email_mismatch');
        expect(mocks.mockUpdateFn).not.toHaveBeenCalled();
        expect(mocks.upsertFn).not.toHaveBeenCalled();
        expect(sendPaymentConfirmationNotifications).not.toHaveBeenCalled();
      } finally {
        mocks.mockScopeRow.client_email = originalEmail;
      }
    });

    it('ignores a non-care plan carrying scopeCode instead of inflating to the scope care plan', async () => {
      mocks.mockUpdateFn.mockClear();
      mocks.upsertFn.mockClear();
      const webhookPayload = {
        event: 'subscription.charged',
        event_id: 'evt_care_noncare_inflation_1',
        payload: {
          subscription: {
            entity: {
              id: 'sub_cheap_999',
              current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
              notes: {
                subscription_type: 'care_plan',
                scope_code: 'SCOPE-10001',
                client_email: 'client@example.com',
                plan_id: 'starter_inr',
              },
            },
          },
          payment: {
            entity: { id: 'pay_cheap_starter', amount: 99900, currency: 'INR' },
          },
        },
      };

      const res = await webhookPOST(generateWebhookRequest('subscription.charged', webhookPayload));
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.ignored).toBe('care_plan_plan_mismatch');
      expect(mocks.mockUpdateFn).not.toHaveBeenCalled();
      expect(mocks.upsertFn).not.toHaveBeenCalled();
    });

    it('records the charge amount and currency from the verified Razorpay payment entity', async () => {
      mocks.upsertFn.mockClear();
      const webhookPayload = {
        event: 'subscription.charged',
        event_id: 'evt_care_verified_amount_1',
        payload: {
          subscription: {
            entity: {
              id: 'sub_care_amount_999',
              current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
              notes: {
                subscription_type: 'care_plan',
                scope_code: 'SCOPE-10001',
                client_email: 'client@example.com',
                plan_id: 'care_standard_inr',
              },
            },
          },
          payment: {
            entity: { id: 'pay_care_amount_888', amount: 1200000, currency: 'INR' },
          },
        },
      };

      const res = await webhookPOST(generateWebhookRequest('subscription.charged', webhookPayload));
      expect(res.status).toBe(200);
      expect(mocks.upsertFn).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 12000,
          currency: 'INR',
          payment_status: 'paid',
          scope_id: 'scope-uuid-1',
        }),
        expect.anything()
      );
      expect(sendPaymentConfirmationNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 12000, currency: 'INR' })
      );
    });

    it('falls back cleanly to existing scope maintenance_plan when webhook notes.plan_id is absent', async () => {
      const webhookPayload = {
        event: 'subscription.charged',
        event_id: 'evt_care_charged_no_plan_id',
        payload: {
          subscription: {
            entity: {
              id: 'sub_care_test_999',
              current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
              notes: {
                subscription_type: 'care_plan',
                scope_code: 'SCOPE-10001',
                client_email: 'client@example.com',
              },
            },
          },
          payment: {
            entity: {
              id: 'pay_care_test_no_plan_888',
            },
          },
        },
      };

      const req = generateWebhookRequest('subscription.charged', webhookPayload);
      const res = await webhookPOST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.subscription_type).toBe('care_plan');
      expect(json.maintenance_status).toBe('active');
      expect(mocks.mockUpdateFn).toHaveBeenCalledWith(
        expect.objectContaining({
          maintenance_plan: 'Standard Care Plan',
          maintenance_status: 'active',
        })
      );
    });
  });
});
