import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

const mocks = vi.hoisted(() => {
  const state = {
    failScopeUpdate: false,
    scopeCasData: null as Array<Record<string, unknown>> | null,
    scopeMetadata: {} as Record<string, unknown>,
    rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
    ledgerDeletes: [] as string[],
    ledgerInserts: [] as Array<Record<string, unknown>>,
    invoiceUpdates: [] as Array<Record<string, unknown>>,
    scopeUpdates: [] as Array<Record<string, unknown>>,
  };

  const invoiceRow = {
    id: 'invoice-uuid-1',
    invoice_number: 'INV-1001',
    scope_id: 'scope-uuid-1',
    payment_status: 'pending',
    razorpay_payment_id: null,
    amount: 45000,
    currency: 'INR',
    customer_email: 'client@example.com',
    customer_name: 'Acme Test Corp',
    milestone_name: 'Deposit (50%)',
    milestone_type: 'deposit',
    amount_paid: 0,
  };

  const scopeRow = {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-10001',
    company_name: 'Acme Test Corp',
    client_email: 'client@example.com',
    base_engine: 'saas',
    features: ['auth'],
    brand_asset: 'none',
    maintenance_plan: 'Standard Care Plan',
    total_cost_inr: 45000,
    total_cost_usd: 0,
    currency: 'INR',
    timeline: '4 weeks',
    deposit_paid: false,
    beta_paid: false,
    balance_paid: false,
    payment_structure: '50/50',
    sow_hash: null,
    pricing_snapshot: null,
    retriever_tenant_id: null,
    metadata: {},
  };

  const selectResultFor = (table: string) => {
    if (table === 'playground_orders') return { data: null, error: null };
    if (table === 'scope_change_orders') return { data: null, error: null };
    if (table === 'project_deliverables') return { data: null, error: null };
    if (table === 'invoices') return { data: invoiceRow, error: null };
    if (table === 'client_scopes') {
      return { data: { ...scopeRow, metadata: state.scopeMetadata }, error: null };
    }
    return { data: null, error: null };
  };

  const makeSelectQuery = (table: string) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    query.eq = vi.fn(() => query);
    query.limit = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.maybeSingle = vi.fn().mockResolvedValue(selectResultFor(table));
    return query;
  };

  const rpcFn = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    state.rpcCalls.push({ fn, args });
    return { data: [{ redeemed: true, already_redeemed: false, reason: 'ok', used_count: 1 }], error: null };
  });

  const fromFn = vi.fn((table: string) => ({
    select: vi.fn(() => makeSelectQuery(table)),
    insert: vi.fn(async (row: Record<string, unknown>) => {
      if (table === 'processed_webhooks') state.ledgerInserts.push(row);
      return { data: null, error: null };
    }),
    update: vi.fn((values: Record<string, unknown>) => {
      if (table === 'invoices') state.invoiceUpdates.push(values);
      if (table === 'client_scopes') state.scopeUpdates.push(values);
      const makeResult = async () => {
        if (table === 'client_scopes' && state.failScopeUpdate) {
          return { data: null, error: { message: 'simulated scope update failure' } };
        }
        return {
          data:
            table === 'client_scopes' && state.scopeCasData !== null
              ? state.scopeCasData
              : [{ id: 'updated-record' }],
          error: null,
        };
      };
      const chainable: Record<string, unknown> = {};
      chainable.select = vi.fn(() => makeResult());
      chainable.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        makeResult().then(resolve, reject);
      chainable.in = vi.fn(() => chainable);
      chainable.eq = vi.fn(() => chainable);
      return chainable;
    }),
    upsert: vi.fn(async () => ({ data: null, error: null })),
    delete: vi.fn(() => ({
      eq: vi.fn(async (_column: string, value: string) => {
        state.ledgerDeletes.push(value);
        return { data: null, error: null };
      }),
    })),
  }));

  return { state, fromFn, rpcFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return { from: mocks.fromFn, rpc: mocks.rpcFn };
  },
}));

vi.mock('@/lib/subscriptionPlans', () => ({
  resolvePlanSpecAsync: vi.fn(),
}));

vi.mock('@/lib/clientOrder', () => ({
  resolveMaintenancePlanKey: vi.fn(() => 'care_standard_inr'),
}));

vi.mock('@/lib/pricing', () => ({
  getSettlementFxRate: () => 85,
  mergeChangeOrderIntoScope: vi.fn(),
}));

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn(async () => null),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPaymentConfirmationNotifications: vi.fn().mockResolvedValue(true),
  sendRetrieverSubscriptionNotifications: vi.fn().mockResolvedValue(true),
  sendFinalBalanceSettlementNotifications: vi.fn().mockResolvedValue(true),
  sendPlaygroundFulfillmentEmail: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn(async () => ({ tenantId: null, apiKey: null })),
  deactivateRetrieverEngineTenant: vi.fn(async () => ({ deactivated: true, revokedKeyCount: 0 })),
}));

vi.mock('@/lib/playgroundCommerce', () => ({
  claimAndSettlePlaygroundOrder: vi.fn(),
  generatePlaygroundLicenseKey: vi.fn(() => 'license-key'),
  inviteCustomerToGitHubRepo: vi.fn(),
  recordPlaygroundAffiliateCommission: vi.fn(),
  resolvePlaygroundTierPackage: vi.fn(() => ({ packageKey: 'package.zip', licenseType: 'commercial_single' })),
}));

vi.mock('@/data/playgroundItems', () => ({
  getPlaygroundItemBySlug: vi.fn(() => null),
}));

import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';

const WEBHOOK_SECRET = 'test_webhook_secret';

function capturedPaymentRequest(eventId: string) {
  const payload = {
    event: 'payment.captured',
    event_id: eventId,
    payload: {
      payment: {
        entity: {
          id: 'pay_test_1',
          order_id: 'order_test_1',
          amount: 4500000,
          currency: 'INR',
          notes: {},
        },
      },
    },
  };
  const rawBody = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  return new Request('http://localhost/api/webhooks/razorpay', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signature,
    },
    body: rawBody,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.failScopeUpdate = false;
  mocks.state.scopeCasData = null;
  mocks.state.scopeMetadata = {};
  mocks.state.rpcCalls = [];
  mocks.state.ledgerDeletes = [];
  mocks.state.ledgerInserts = [];
  mocks.state.invoiceUpdates = [];
  mocks.state.scopeUpdates = [];
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
});

describe('Razorpay webhook settlement ledger', () => {
  it('records the event and settles a captured deposit', async () => {
    const res = await webhookPOST(capturedPaymentRequest('evt_test_ok'));

    expect(res.status).toBe(200);
    expect(mocks.state.ledgerInserts).toHaveLength(1);
    expect(mocks.state.ledgerInserts[0].event_id).toBe('evt_test_ok');
    expect(mocks.state.invoiceUpdates).toContainEqual(
      expect.objectContaining({ payment_status: 'paid' })
    );
    expect(mocks.state.scopeUpdates).toContainEqual(
      expect.objectContaining({ deposit_paid: true })
    );
    expect(mocks.state.ledgerDeletes).toHaveLength(0);
  });

  it('releases the event claim when settlement fails so Razorpay can retry', async () => {
    mocks.state.failScopeUpdate = true;

    const res = await webhookPOST(capturedPaymentRequest('evt_test_retry'));

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerInserts).toHaveLength(1);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_test_retry']);
  });

  it('invokes redeem_promo_code once when atomic CAS deposit transition wins', async () => {
    mocks.state.scopeCasData = [{ id: 'scope-uuid-1' }];
    mocks.state.scopeMetadata = {
      promoCode: {
        code: 'TESTFIVE',
        discountAmountINR: 44995,
        discountAmountUSD: 0,
      },
    };

    const res = await webhookPOST(capturedPaymentRequest('evt_promo_cas_win'));
    expect(res.status).toBe(200);
    expect(mocks.state.rpcCalls).toHaveLength(1);
    expect(mocks.state.rpcCalls[0]).toEqual({
      fn: 'redeem_promo_code',
      args: expect.objectContaining({
        p_code: 'TESTFIVE',
        p_scope_id: 'scope-uuid-1',
        p_scope_code: 'SCOPE-10001',
        p_source: 'webhook',
      }),
    });
  });

  it('skips redeem_promo_code when concurrent webhook loses atomic CAS transition', async () => {
    mocks.state.scopeCasData = [];
    mocks.state.scopeMetadata = {
      promoCode: {
        code: 'TESTFIVE',
        discountAmountINR: 44995,
        discountAmountUSD: 0,
      },
    };

    const res = await webhookPOST(capturedPaymentRequest('evt_promo_cas_loss'));
    expect(res.status).toBe(200);
    expect(mocks.state.rpcCalls).toHaveLength(0);
  });
});
