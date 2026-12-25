import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import {
  buildSubscriptionVerifyPayload,
  verifyRazorpaySubscriptionCallback,
} from '@/lib/razorpaySubscriptionVerifyClient';

type Row = Record<string, unknown>;
type Filter = { col: string; val: unknown };

const mocks = vi.hoisted(() => {
  const state = {
    tables: new Map<string, Row[]>(),
    writes: [] as Array<{ table: string; action: 'insert' | 'update' | 'upsert'; payload: Row }>,
  };

  const reset = () => {
    state.tables.clear();
    state.writes = [];
  };

  const tableRows = (table: string) => {
    let rows = state.tables.get(table);
    if (!rows) {
      rows = [];
      state.tables.set(table, rows);
    }
    return rows;
  };

  const matches = (row: Row, filters: Filter[]) =>
    filters.every((filter) => row[filter.col] === filter.val);

  const fromFn = vi.fn((table: string) => {
    type Action = 'select' | 'insert' | 'update' | 'upsert';
    let action: Action = 'select';
    let payload: Row | null = null;
    let conflictCol = 'id';
    const filters: Filter[] = [];

    const applyWrite = () => {
      if (action === 'select') return;
      if (!payload) return;
      if (action === 'insert') {
        tableRows(table).push({ ...payload });
        state.writes.push({ table, action: 'insert', payload: { ...payload } });
        return;
      }
      if (action === 'update') {
        for (const row of tableRows(table)) {
          if (matches(row, filters)) Object.assign(row, payload);
        }
        state.writes.push({ table, action: 'update', payload: { ...payload } });
        return;
      }
      // upsert
      const rows = tableRows(table);
      const key = payload[conflictCol];
      const existing = key !== undefined ? rows.find((row) => row[conflictCol] === key) : undefined;
      if (existing) {
        Object.assign(existing, payload);
      } else {
        rows.push({ ...payload });
      }
      state.writes.push({ table, action: 'upsert', payload: { ...payload } });
    };

    const query: Record<string, unknown> = {};
    query.select = vi.fn(() => query);
    query.eq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, val });
      if (action === 'update') {
        applyWrite();
        return Promise.resolve({ data: null, error: null });
      }
      return query;
    });
    query.or = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.limit = vi.fn(() => query);
    query.maybeSingle = vi.fn(async () => {
      if (action !== 'select') {
        applyWrite();
        if (table === 'clients') {
          const row = tableRows(table).find((r) => r.email === payload?.email);
          return { data: row ?? payload, error: null };
        }
        return { data: null, error: null };
      }
      const row = tableRows(table).find((candidate) => matches(candidate, filters)) ?? null;
      return { data: row, error: null };
    });
    query.insert = vi.fn((row: Row) => {
      action = 'insert';
      payload = row;
      return query;
    });
    query.update = vi.fn((row: Row) => {
      action = 'update';
      payload = row;
      return query;
    });
    query.upsert = vi.fn((row: Row, options?: { onConflict?: string }) => {
      action = 'upsert';
      payload = row;
      conflictCol = options?.onConflict?.split(',')[0] || 'id';
      return query;
    });
    query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
      if (action === 'select') {
        return Promise.resolve({
          data: tableRows(table).filter((row) => matches(row, filters)),
          error: null,
        }).then(resolve, reject);
      }
      applyWrite();
      return Promise.resolve({ data: null, error: null }).then(resolve, reject);
    };
    return query;
  });

  const supabase = { from: fromFn };
  return { state, reset, tableRows, fromFn, supabase };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return mocks.supabase;
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionUser: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    return { id: 'user-h6', email: 'client@example.com' };
  }),
}));

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn(async () => ({
    tenantId: 'ret_tenant_h6',
    apiKey: 'ret_live_h6_key',
    apiKeyHash: 'ret_live_h6_hash',
  })),
  deactivateRetrieverEngineTenant: vi.fn(async () => ({
    deactivated: true,
    revokedKeyCount: 0,
  })),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPaymentConfirmationNotifications: vi.fn(async () => true),
  sendRetrieverSubscriptionNotifications: vi.fn(async () => true),
}));

import { POST as verifyPOST } from '@/app/api/client/verify-razorpay-subscription/route';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';
import {
  sendPaymentConfirmationNotifications,
  sendRetrieverSubscriptionNotifications,
} from '@/lib/emailNotification';

const KEY_ID = 'rzp_h6_test_key';
const KEY_SECRET = 'h6_secret_key_value';
const SUB_ID = 'sub_h6_1';
const PAY_ID = 'pay_h6_1';

function validSignature(subId = SUB_ID, payId = PAY_ID, secret = KEY_SECRET) {
  return crypto.createHmac('sha256', secret).update(`${payId}|${subId}`).digest('hex');
}

function verifyRequest(overrides: Record<string, unknown> = {}) {
  return new Request('http://localhost/api/client/verify-razorpay-subscription', {
    method: 'POST',
    headers: {
      authorization: 'Bearer valid-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      razorpaySubscriptionId: SUB_ID,
      razorpayPaymentId: PAY_ID,
      razorpaySignature: validSignature(),
      planId: 'business_inr',
      ...overrides,
    }),
  });
}

function stubRazorpay({
  subId = SUB_ID,
  status = 'active',
  paidCount = 1,
  currentEnd = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
  notes = {
    plan_id: 'pro_inr',
    client_email: 'client@example.com',
    subscription_type: 'retriever_saas',
  } as Record<string, unknown>,
  planId = 'plan_h6_pro',
  planAmount = 599900,
  planCurrency = 'INR',
  planNotes = { plan_key: 'pro_inr' } as Record<string, unknown>,
} = {}) {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/v1/plans/')) {
      return new Response(
        JSON.stringify({
          id: planId,
          item: { amount: planAmount, currency: planCurrency },
          notes: planNotes,
        }),
        { status: 200 }
      );
    }
    if (url.includes('/v1/subscriptions/')) {
      return new Response(
        JSON.stringify({
          id: subId,
          plan_id: planId,
          status,
          paid_count: paidCount,
          current_end: currentEnd,
          notes,
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchSpy);
  return fetchSpy;
}

const writeTables = () => mocks.state.writes.map((write) => write.table);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset();
  vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', KEY_ID);
  vi.stubEnv('RAZORPAY_KEY_SECRET', KEY_SECRET);
  vi.stubEnv('RAG_KEY_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('H6 verify-razorpay-subscription client helper', () => {
  it('builds payloads only from complete callback fields and never substitutes sentinels', () => {
    expect(
      buildSubscriptionVerifyPayload(
        { razorpay_subscription_id: 'sub_helper_1', razorpay_payment_id: 'pay_helper_1', razorpay_signature: 'sig_helper_1' },
        'pro_inr'
      )
    ).toEqual({
      razorpaySubscriptionId: 'sub_helper_1',
      razorpayPaymentId: 'pay_helper_1',
      razorpaySignature: 'sig_helper_1',
      planId: 'pro_inr',
    });

    for (const response of [
      { razorpay_subscription_id: 'sub_helper_1' },
      { razorpay_subscription_id: 'sub_helper_1', razorpay_payment_id: 'pay_helper_1' },
      { razorpay_subscription_id: 'sub_helper_1', razorpay_signature: 'sig_helper_1' },
    ]) {
      const payload = buildSubscriptionVerifyPayload(response, 'pro_inr');
      expect(payload).toBeNull();
      expect(JSON.stringify(payload)).not.toContain('pay_verified');
      expect(JSON.stringify(payload)).not.toContain('sig_verified');
    }
  });

  it('fails closed without fetch or success when callback fields are missing', async () => {
    const fetchImpl = vi.fn();
    const outcome = await verifyRazorpaySubscriptionCallback({
      response: { razorpay_subscription_id: 'sub_helper_1', razorpay_payment_id: 'pay_helper_1' },
      planId: 'pro_inr',
      getAccessToken: async () => 'token-1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason).toBe('missing_callback_fields');
      expect(JSON.stringify(outcome)).not.toContain('pay_verified');
      expect(JSON.stringify(outcome)).not.toContain('sig_verified');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails closed without fetch when there is no access token', async () => {
    const fetchImpl = vi.fn();
    const outcome = await verifyRazorpaySubscriptionCallback({
      response: {
        razorpay_subscription_id: 'sub_helper_1',
        razorpay_payment_id: 'pay_helper_1',
        razorpay_signature: 'sig_helper_1',
      },
      planId: 'pro_inr',
      getAccessToken: async () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason).toBe('missing_auth');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends the complete verified payload with bearer auth on success', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, planTier: 'pro' }), { status: 200 })
    );
    const outcome = await verifyRazorpaySubscriptionCallback({
      response: {
        razorpay_subscription_id: 'sub_helper_1',
        razorpay_payment_id: 'pay_helper_1',
        razorpay_signature: 'sig_helper_1',
      },
      planId: 'pro_inr',
      getAccessToken: async () => 'fresh-token',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(outcome.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/client/verify-razorpay-subscription',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer fresh-token' }),
      })
    );
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const sent = JSON.parse(String(call[1].body));
    expect(sent).toEqual({
      razorpaySubscriptionId: 'sub_helper_1',
      razorpayPaymentId: 'pay_helper_1',
      razorpaySignature: 'sig_helper_1',
      planId: 'pro_inr',
    });
  });
});

describe('H6 verify-razorpay-subscription route hardening', () => {
  it('never logs expected or provided HMAC signatures on signature mismatch', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const providedSignature = 'provided_signature_value_should_never_be_logged';
    const expectedSignature = validSignature();
    const fetchSpy = stubRazorpay();

    const res = await verifyPOST(
      verifyRequest({
        razorpayPaymentId: 'pay_h6_mismatch',
        razorpaySignature: providedSignature,
      })
    );
    expect(res.status).toBe(400);

    const logged = warnSpy.mock.calls.map((args) => JSON.stringify(args)).join('\n');
    expect(logged).toContain('signature mismatch');
    expect(logged).not.toContain(providedSignature);
    expect(logged).not.toContain(expectedSignature);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.state.writes).toHaveLength(0);
  });

  it('rejects guest@prateeq.in subscriptions for a mismatched session user', async () => {
    stubRazorpay({
      notes: {
        plan_id: 'pro_inr',
        client_email: 'guest@prateeq.in',
        subscription_type: 'retriever_saas',
      },
    });

    const res = await verifyPOST(verifyRequest());
    expect(res.status).toBe(403);
    expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    expect(mocks.state.writes).toHaveLength(0);
  });

  it('rejects subscriptions with missing notes email (unbound)', async () => {
    stubRazorpay({
      notes: {
        plan_id: 'pro_inr',
        subscription_type: 'retriever_saas',
      },
    });

    const res = await verifyPOST(verifyRequest());
    expect(res.status).toBe(403);
    expect(mocks.state.writes).toHaveLength(0);
  });

  it.each([
    { label: 'authenticated but unpaid', status: 'authenticated', paidCount: 0 },
    { label: 'active but never charged', status: 'active', paidCount: 0 },
    { label: 'halted', status: 'halted', paidCount: 1 },
    { label: 'cancelled', status: 'cancelled', paidCount: 1 },
    { label: 'paused', status: 'paused', paidCount: 1 },
  ])(
    'rejects uncharged or mismatched-status subscription ($label) without activating workspace',
    async ({ status, paidCount }) => {
      stubRazorpay({ status, paidCount });

      const res = await verifyPOST(verifyRequest());
      expect(res.status).toBe(400);
      expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
      expect(mocks.state.writes).toHaveLength(0);
      expect(sendRetrieverSubscriptionNotifications).not.toHaveBeenCalled();
    }
  );

  it('rejects a subscription when the Razorpay plan amount does not match the claimed plan', async () => {
    stubRazorpay({
      notes: {
        plan_id: 'pro_inr',
        client_email: 'client@example.com',
        subscription_type: 'retriever_saas',
      },
      planAmount: 199900, // starter_inr amount while notes claim pro_inr
      planNotes: { plan_key: 'starter_inr' },
    });

    const res = await verifyPOST(verifyRequest());
    expect(res.status).toBe(400);
    expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    expect(mocks.state.writes).toHaveLength(0);
  });

  it('rejects a subscription already bound to another workspace (unique binding)', async () => {
    mocks.tableRows('rag_tenant_members').push({
      tenant_id: 'tenant-h6-a',
      user_id: 'user-h6',
      email: 'client@example.com',
      role: 'owner',
    });
    mocks.tableRows('rag_subscriptions').push({
      tenant_id: 'tenant-h6-other',
      razorpay_subscription_id: SUB_ID,
      plan_tier: 'pro',
      is_active: true,
      current_period_end: new Date(Date.now() + 20 * 86400 * 1000).toISOString(),
    });
    stubRazorpay();

    const res = await verifyPOST(verifyRequest());
    expect(res.status).toBe(403);
    expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    expect(writeTables()).not.toContain('rag_tenants');
    expect(writeTables()).not.toContain('rag_subscriptions');
  });

  it('is idempotent: repeat verification skips re-provisioning, key rotation, invoice upsert, and emails', async () => {
    stubRazorpay();
    const reqBody = verifyRequest();

    const first = await verifyPOST(reqBody);
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.success).toBe(true);
    expect(firstJson.planTier).toBe('pro');
    expect(firstJson.apiKey).toBeUndefined();
    expect(ensureRetrieverEngineTenant).toHaveBeenCalledTimes(1);
    expect(sendRetrieverSubscriptionNotifications).toHaveBeenCalledTimes(1);
    expect(writeTables()).toEqual(
      expect.arrayContaining([
        'rag_tenants',
        'rag_tenant_members',
        'rag_tenant_credentials',
        'rag_subscriptions',
        'invoices',
      ])
    );
    const writesAfterFirst = mocks.state.writes.length;
    expect(
      mocks.tableRows('rag_subscriptions').some(
        (row) =>
          row.razorpay_subscription_id === SUB_ID &&
          row.tenant_id === 'ret_tenant_h6' &&
          row.is_active === true
      )
    ).toBe(true);
    expect(
      mocks.tableRows('invoices').some(
        (row) => row.invoice_number === 'RET-PAYH61' && row.payment_status === 'paid'
      )
    ).toBe(true);

    const second = await verifyPOST(
      verifyRequest({
        razorpaySubscriptionId: SUB_ID,
        razorpayPaymentId: PAY_ID,
        razorpaySignature: validSignature(),
      })
    );
    expect(second.status).toBe(200);
    const secondJson = await second.json();
    expect(secondJson.success).toBe(true);
    expect(secondJson.alreadyVerified).toBe(true);
    expect(secondJson.apiKey).toBeUndefined();
    expect(ensureRetrieverEngineTenant).toHaveBeenCalledTimes(1);
    expect(sendRetrieverSubscriptionNotifications).toHaveBeenCalledTimes(1);
    expect(mocks.state.writes).toHaveLength(writesAfterFirst);
  });

  it('keeps care-plan verification idempotent and skips repeat emails', async () => {
    mocks.tableRows('client_scopes').push({
      id: 'scope-h6-1',
      scope_code: 'SCOPE-H6',
      client_id: 'client-h6',
      client_email: 'client@example.com',
      company_name: 'H6 Client',
      maintenance_plan: 'Standard Care Plan',
      currency: 'INR',
      maintenance_subscription_id: '',
      maintenance_status: 'inactive',
      maintenance_current_period_end: null,
    });
    stubRazorpay({
      subId: 'sub_h6_care',
      notes: {
        scope_code: 'SCOPE-H6',
        subscription_type: 'care_plan',
        plan_id: 'care_standard_inr',
        client_email: 'client@example.com',
      },
      planId: 'plan_h6_care',
      planAmount: 1000000,
      planCurrency: 'INR',
      planNotes: { plan_key: 'care_standard_inr' },
    });
    const makeCareReq = () =>
      verifyRequest({
        razorpaySubscriptionId: 'sub_h6_care',
        razorpayPaymentId: 'pay_h6_care',
        razorpaySignature: validSignature('sub_h6_care', 'pay_h6_care'),
      });

    const first = await verifyPOST(makeCareReq());
    expect(first.status).toBe(200);
    expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    expect(sendPaymentConfirmationNotifications).toHaveBeenCalledTimes(1);
    const writesAfterFirst = mocks.state.writes.length;
    const scopeRow = mocks.tableRows('client_scopes')[0];
    expect(scopeRow.maintenance_status).toBe('active');
    expect(scopeRow.maintenance_subscription_id).toBe('sub_h6_care');
    expect(
      mocks.tableRows('invoices').some(
        (row) => row.invoice_number === 'CARE-AYH6CARE' && row.payment_status === 'paid'
      )
    ).toBe(true);

    const second = await verifyPOST(makeCareReq());
    expect(second.status).toBe(200);
    const secondJson = await second.json();
    expect(secondJson.alreadyVerified).toBe(true);
    expect(sendPaymentConfirmationNotifications).toHaveBeenCalledTimes(1);
    expect(mocks.state.writes).toHaveLength(writesAfterFirst);
  });
});
