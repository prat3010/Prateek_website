import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

type Json = Record<string, unknown>;

const mocks = vi.hoisted(() => {
  const state = {
    invoice: null as Json | null,
    scope: null as Json | null,
    changeOrder: null as Json | null,
    playgroundOrder: null as Json | null,
    existingLicense: null as Json | null,
    members: [] as Json[],
    boundSubscription: null as Json | null,
    provisionResult: { tenantId: null, apiKey: null, apiKeyHash: null } as {
      tenantId: string | null;
      apiKey: string | null;
      apiKeyHash?: string | null;
    },
    ledgerInserts: [] as Json[],
    ledgerDeletes: [] as string[],
    invoiceUpdates: [] as Json[],
    scopeUpdates: [] as Json[],
    failInsert: new Set<string>(),
    failUpsert: new Set<string>(),
    failUpdate: new Set<string>(),
    failSelect: new Set<string>(),
    scopeCasLoser: false,
  };

  const failure = () => ({ data: null, error: { message: 'simulated supabase failure' } });

  const makeSelect = (table: string) => {
    const filters: Array<{ col: string; val: unknown; kind: 'eq' | 'in' }> = [];
    const resolveSelect = (single: boolean) => {
      if (state.failSelect.has(table)) return failure();
      if (single) {
        if (table === 'invoices') return { data: state.invoice ? { ...state.invoice } : null, error: null };
        if (table === 'client_scopes') return { data: state.scope ? { ...state.scope } : null, error: null };
        if (table === 'scope_change_orders') return { data: state.changeOrder ? { ...state.changeOrder } : null, error: null };
        if (table === 'playground_orders') return { data: state.playgroundOrder ? { ...state.playgroundOrder } : null, error: null };
        if (table === 'playground_licenses') return { data: state.existingLicense, error: null };
        if (table === 'rag_tenant_members') {
          const emailFilter = filters.find((f) => f.col === 'email')?.val;
          const row = emailFilter
            ? state.members.find((member) => member.email === emailFilter)
            : null;
          return { data: row ?? null, error: null };
        }
        if (table === 'rag_subscriptions') {
          const subFilter = filters.find((f) => f.col === 'razorpay_subscription_id')?.val;
          if (subFilter && state.boundSubscription) {
            return { data: state.boundSubscription, error: null };
          }
          return { data: null, error: null };
        }
        return { data: null, error: null };
      }
      if (table === 'rag_tenant_members') return { data: state.members, error: null };
      return { data: [], error: null };
    };

    const query: Record<string, unknown> = {};
    query.eq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, val, kind: 'eq' });
      return query;
    });
    query.in = vi.fn((col: string, val: unknown[]) => {
      filters.push({ col, val, kind: 'in' });
      return query;
    });
    query.limit = vi.fn(() => query);
    query.order = vi.fn(() => query);
    query.maybeSingle = vi.fn(async () => resolveSelect(true));
    query.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(resolveSelect(false)).then(resolve, reject);
    return query;
  };

  const makeUpdate = (table: string, values: Json) => {
    const filters: Array<{ col: string; val: unknown; kind: 'eq' | 'in' }> = [];
    let executed = false;
    let cachedResult: { data: unknown; error: unknown } = { data: null, error: null };

    const execute = () => {
      if (executed) return cachedResult;
      executed = true;
      if (state.failUpdate.has(table)) {
        cachedResult = failure();
        return cachedResult;
      }
      if (table === 'invoices') {
        state.invoiceUpdates.push(values);
        if (!state.invoice) {
          cachedResult = { data: [{ id: 'invoice-missing' }], error: null };
          return cachedResult;
        }
        const inFilter = filters.find((f) => f.kind === 'in' && f.col === 'payment_status');
        if (inFilter) {
          const allowed = inFilter.val as string[];
          if (!allowed.includes(String(state.invoice.payment_status))) {
            cachedResult = { data: [], error: null };
            return cachedResult;
          }
        }
        const paidEqFilter = filters.find(
          (f) => f.kind === 'eq' && f.col === 'payment_status' && f.val === 'paid'
        );
        if (paidEqFilter && state.invoice.payment_status !== 'paid') {
          cachedResult = { data: [], error: null };
          return cachedResult;
        }
        Object.assign(state.invoice, values);
        cachedResult = { data: [{ id: state.invoice.id }], error: null };
        return cachedResult;
      }
      if (table === 'client_scopes') {
        state.scopeUpdates.push(values);
        if (
          state.scopeCasLoser &&
          filters.some((f) => f.kind === 'eq' && f.col === 'deposit_paid' && f.val === false)
        ) {
          cachedResult = { data: [], error: null };
          return cachedResult;
        }
        if (state.scope) {
          for (const filter of filters) {
            if (filter.kind === 'eq' && ['deposit_paid', 'balance_paid', 'beta_paid'].includes(filter.col)) {
              if (state.scope[filter.col] !== filter.val) {
                cachedResult = { data: [], error: null };
                return cachedResult;
              }
            }
          }
          Object.assign(state.scope, values);
        }
        cachedResult = { data: [{ id: state.scope?.id ?? 'scope-missing' }], error: null };
        return cachedResult;
      }
      if (table === 'scope_change_orders') {
        if (!state.changeOrder) {
          cachedResult = { data: [], error: null };
          return cachedResult;
        }
        const mismatch = filters.some((f) => {
          if (f.kind === 'in') return !(f.val as string[]).includes(String(state.changeOrder?.[f.col]));
          return (
            state.changeOrder?.[f.col] !== undefined && state.changeOrder?.[f.col] !== f.val
          );
        });
        if (mismatch) {
          cachedResult = { data: [], error: null };
          return cachedResult;
        }
        Object.assign(state.changeOrder, values);
        cachedResult = { data: [{ id: state.changeOrder.id }], error: null };
        return cachedResult;
      }
      cachedResult = { data: [{ id: 'updated-record' }], error: null };
      return cachedResult;
    };

    const chain: Record<string, unknown> = {};
    chain.eq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, val, kind: 'eq' });
      return chain;
    });
    chain.in = vi.fn((col: string, val: unknown[]) => {
      filters.push({ col, val, kind: 'in' });
      return chain;
    });
    chain.select = vi.fn(() => Promise.resolve(execute()));
    chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(execute()).then(resolve, reject);
    return chain;
  };

  const makeUpsert = (table: string) => {
    if (state.failUpsert.has(table)) return failure();
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.maybeSingle = vi.fn(async () => ({ data: null, error: null }));
    chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null }).then(resolve, reject);
    return chain;
  };

  const fromFn = vi.fn((table: string) => ({
    select: vi.fn(() => makeSelect(table)),
    insert: vi.fn(async (row: Json) => {
      if (state.failInsert.has(table)) return failure();
      if (table === 'processed_webhooks') {
        if (state.ledgerInserts.some((entry) => entry.event_id === row.event_id)) {
          return {
            data: null,
            error: { code: '23505', message: 'duplicate key value violates unique constraint' },
          };
        }
        state.ledgerInserts.push(row);
      }
      return { data: null, error: null };
    }),
    upsert: vi.fn(() => makeUpsert(table)),
    update: vi.fn((values: Json) => makeUpdate(table, values)),
    delete: vi.fn(() => ({
      eq: vi.fn(async (_col: string, value: string) => {
        state.ledgerDeletes.push(value);
        return { data: null, error: null };
      }),
    })),
  }));

  return { state, fromFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return { from: mocks.fromFn, rpc: vi.fn(async () => ({ data: null, error: null })) };
  },
}));

vi.mock('@/lib/subscriptionPlans', () => ({
  resolvePlanSpecAsync: vi.fn(async (id: string) => {
    if (String(id).startsWith('care_')) {
      return {
        planKey: 'care_standard_inr',
        tier: 'standard',
        name: 'Standard Care Plan',
        canonicalName: 'Standard Care Plan',
        amount: 1000000,
        currency: 'INR',
        formattedPrice: 'INR 10000',
        isCarePlan: true,
      };
    }
    return {
      planKey: 'starter_inr',
      tier: 'starter',
      name: 'Starter',
      canonicalName: 'Starter',
      amount: 99900,
      currency: 'INR',
      formattedPrice: 'INR 999',
      isCarePlan: false,
    };
  }),
}));

vi.mock('@/lib/clientOrder', () => ({
  resolveMaintenancePlanKey: vi.fn(() => 'care_standard_inr'),
}));

vi.mock('@/lib/pricing', () => ({
  getSettlementFxRate: () => 85,
  mergeChangeOrderIntoScope: vi.fn(() => ({
    mergedFeatures: ['auth', 'new-feature'],
    nextTotalINR: 50000,
    nextTotalUSD: 0,
    nextSnapshot: null,
    nextMetadata: null,
  })),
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
  ensureRetrieverEngineTenant: vi.fn(async () => mocks.state.provisionResult),
  deactivateRetrieverEngineTenant: vi.fn(async () => ({
    deactivated: true,
    revokedKeyCount: 0,
  })),
}));

vi.mock('@/lib/playgroundCommerce', () => ({
  claimAndSettlePlaygroundOrder: vi.fn(async () => ({
    wonSettlementRace: true,
    order: {
      id: 'pg-order-1',
      order_number: 'PG-1001',
      customer_name: 'Playground Buyer',
      customer_email: 'buyer@example.com',
      product_title: 'Starter Kit',
      product_slug: 'starter-kit',
      amount: 999,
      currency: 'INR',
      download_token: 'download-token',
      tier_id: 'commercial_single',
    },
  })),
  generatePlaygroundLicenseKey: vi.fn(() => 'license-key'),
  inviteCustomerToGitHubRepo: vi.fn(),
  recordPlaygroundAffiliateCommission: vi.fn(),
  resolvePlaygroundTierPackage: vi.fn(() => ({
    packageKey: 'package.zip',
    licenseType: 'commercial_single',
  })),
}));

vi.mock('@/data/playgroundItems', () => ({
  getPlaygroundItemBySlug: vi.fn(() => null),
}));

import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';
import {
  sendFinalBalanceSettlementNotifications,
  sendPaymentConfirmationNotifications,
} from '@/lib/emailNotification';
import {
  deactivateRetrieverEngineTenant,
  ensureRetrieverEngineTenant,
} from '@/lib/retrieverProvision';

const WEBHOOK_SECRET = 'integrity_webhook_secret';

function signedRequest(payload: Json, headers: Record<string, string> = {}) {
  const rawBody = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  return new Request('http://localhost/api/webhooks/razorpay', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signature,
      ...headers,
    },
    body: rawBody,
  });
}

function paymentPayload(
  eventId: string,
  overrides: {
    event?: string;
    amount?: number | null;
    currency?: string | null;
    notes?: Json;
    invoiceNotes?: Json;
  } = {}
) {
  const paymentEntity: Json = {
    id: 'pay_integrity_1',
    order_id: 'order_integrity_1',
    notes: overrides.notes ?? {},
  };
  if (overrides.amount !== null) paymentEntity.amount = overrides.amount ?? 4500000;
  if (overrides.currency !== null) paymentEntity.currency = overrides.currency ?? 'INR';
  return {
    event: overrides.event ?? 'payment.captured',
    event_id: eventId,
    payload: { payment: { entity: paymentEntity } },
  };
}

function subscriptionPayload(
  eventId: string,
  notes: Json,
  event = 'subscription.charged'
) {
  return {
    event,
    event_id: eventId,
    payload: {
      subscription: {
        entity: {
          id: `sub_${eventId}`,
          current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
          notes,
        },
      },
      payment: { entity: { id: `pay_${eventId}` } },
    },
  };
}

function seedDepositFixture() {
  mocks.state.invoice = {
    id: 'invoice-uuid-1',
    invoice_number: 'INV-1001',
    scope_id: 'scope-uuid-1',
    payment_status: 'pending',
    razorpay_payment_id: null,
    amount: 45000,
    currency: 'INR',
    customer_email: 'client@example.com',
    customer_name: 'Acme Test Corp',
    milestone_name: '50% Scope Deposit & Development Lock',
    milestone_type: 'deposit',
    amount_paid: 0,
  };
  mocks.state.scope = {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-10001',
    company_name: 'Acme Test Corp',
    client_email: 'client@example.com',
    base_engine: 'saas',
    features: ['auth'],
    brand_asset: 'none',
    maintenance_plan: 'Standard Care Plan',
    total_cost_inr: 90000,
    total_cost_usd: 0,
    currency: 'INR',
    timeline: '4 weeks',
    deposit_paid: false,
    beta_paid: false,
    balance_paid: false,
    is_fully_paid: false,
    delivery_stage: 'engineering',
    payment_structure: '50/50',
    sow_hash: 'sow-hash',
    pricing_snapshot: null,
    retriever_tenant_id: 'existing-tenant-id',
    metadata: {},
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.invoice = null;
  mocks.state.scope = null;
  mocks.state.changeOrder = null;
  mocks.state.playgroundOrder = null;
  mocks.state.existingLicense = null;
  mocks.state.members = [];
  mocks.state.boundSubscription = null;
  mocks.state.provisionResult = { tenantId: null, apiKey: null, apiKeyHash: null };
  mocks.state.ledgerInserts = [];
  mocks.state.ledgerDeletes = [];
  mocks.state.invoiceUpdates = [];
  mocks.state.scopeUpdates = [];
  mocks.state.failInsert = new Set();
  mocks.state.failUpsert = new Set();
  mocks.state.failUpdate = new Set();
  mocks.state.failSelect = new Set();
  mocks.state.scopeCasLoser = false;
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.RAG_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
});

describe('C3: atomic invoice settlement gate', () => {
  it('ignores a second distinct event for the same deposit invoice without re-settling milestones', async () => {
    seedDepositFixture();

    const first = await webhookPOST(signedRequest(paymentPayload('evt_c3_first')));
    expect(first.status).toBe(200);

    const second = await webhookPOST(
      signedRequest(paymentPayload('evt_c3_second', { event: 'order.paid' }))
    );
    const secondJson = await second.json();

    expect(second.status).toBe(200);
    expect(secondJson).toMatchObject({ status: 'ok', duplicate: true, already_settled: true });
    expect(mocks.state.ledgerInserts).toHaveLength(2);
    expect(mocks.state.ledgerDeletes).toHaveLength(0);
    expect(mocks.state.scopeUpdates).toHaveLength(1);
    expect(mocks.state.scope).toMatchObject({
      deposit_paid: true,
      beta_paid: false,
      balance_paid: false,
      is_fully_paid: false,
      delivery_stage: 'engineering',
    });
    expect(sendPaymentConfirmationNotifications).toHaveBeenCalledTimes(1);
    expect(sendFinalBalanceSettlementNotifications).not.toHaveBeenCalled();
  });
});

describe('H2: captured amount and currency validation', () => {
  it('records a partial payment without marking the invoice paid or flipping milestones', async () => {
    seedDepositFixture();

    const res = await webhookPOST(
      signedRequest(paymentPayload('evt_h2_partial', { amount: 2250000 }))
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({ status: 'ok', settled: false, partial: true, amount_paid: 22500 });
    expect(mocks.state.invoice).toMatchObject({
      payment_status: 'pending',
      amount_paid: 22500,
    });
    expect(mocks.state.scopeUpdates).toHaveLength(0);
    expect(mocks.state.ledgerDeletes).toHaveLength(0);
    expect(sendFinalBalanceSettlementNotifications).not.toHaveBeenCalled();
  });

  it('rejects a wrong-currency payment without marking the invoice paid', async () => {
    seedDepositFixture();

    const res = await webhookPOST(
      signedRequest(paymentPayload('evt_h2_eur', { currency: 'EUR' }))
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toMatchObject({ status: 'ok', settled: false, ignored: 'currency_mismatch' });
    expect(mocks.state.invoice).toMatchObject({ payment_status: 'pending', amount_paid: 0 });
    expect(mocks.state.scopeUpdates).toHaveLength(0);
  });

  it('settles a full payment after FX normalization from USD to INR', async () => {
    seedDepositFixture();
    mocks.state.invoice!.amount = 85000;
    mocks.state.scope!.total_cost_inr = 170000;

    const res = await webhookPOST(
      signedRequest(paymentPayload('evt_h2_fx', { amount: 100000, currency: 'USD' }))
    );

    expect(res.status).toBe(200);
    expect(mocks.state.invoice).toMatchObject({
      payment_status: 'paid',
      amount_paid: 85000,
    });
    expect(mocks.state.scope).toMatchObject({ deposit_paid: true });
  });

  it('rejects a payment payload missing amount and currency', async () => {
    seedDepositFixture();

    const res = await webhookPOST(
      signedRequest(paymentPayload('evt_h2_missing', { amount: null, currency: null }))
    );

    expect(res.status).toBe(400);
    expect(mocks.state.invoice).toMatchObject({ payment_status: 'pending' });
    expect(mocks.state.scopeUpdates).toHaveLength(0);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h2_missing']);
  });
});

describe('H3: explicit milestone classification', () => {
  it('marks only the ad-hoc invoice paid even when its scope is deposit-paid 50/50', async () => {
    seedDepositFixture();
    mocks.state.scope!.deposit_paid = true;
    mocks.state.invoice = {
      ...mocks.state.invoice!,
      milestone_name: 'Ad-hoc Logo Add-on Invoice',
      milestone_type: 'custom',
      amount: 1500,
    };

    const res = await webhookPOST(
      signedRequest(
        paymentPayload('evt_h3_custom', {
          amount: 150000,
          notes: { milestone_type: 'balance' },
          invoiceNotes: { milestone_type: 'balance' },
        })
      )
    );

    expect(res.status).toBe(200);
    expect(mocks.state.invoice).toMatchObject({ payment_status: 'paid', amount_paid: 1500 });
    expect(mocks.state.scopeUpdates).toHaveLength(0);
    expect(mocks.state.scope).toMatchObject({
      balance_paid: false,
      is_fully_paid: false,
      delivery_stage: 'engineering',
    });
    expect(sendFinalBalanceSettlementNotifications).not.toHaveBeenCalled();
  });

  it('does not classify a legacy untyped invoice as balance just because deposit_paid is true', async () => {
    seedDepositFixture();
    mocks.state.scope!.deposit_paid = true;
    mocks.state.invoice = {
      ...mocks.state.invoice!,
      milestone_name: 'Random milestone',
      milestone_type: null,
      amount: 1500,
    };

    const res = await webhookPOST(
      signedRequest(paymentPayload('evt_h3_untyped', { amount: 150000 }))
    );

    expect(res.status).toBe(200);
    expect(mocks.state.scopeUpdates).toHaveLength(0);
    expect(mocks.state.scope).toMatchObject({ balance_paid: false, is_fully_paid: false });
    expect(sendFinalBalanceSettlementNotifications).not.toHaveBeenCalled();
  });
});

describe('H7: required write failures release the event claim', () => {
  it('reverts the invoice claim and releases the ledger when scope activation fails', async () => {
    seedDepositFixture();
    mocks.state.failUpdate.add('client_scopes');

    const res = await webhookPOST(signedRequest(paymentPayload('evt_h7_scope')));

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h7_scope']);
    expect(mocks.state.invoice).toMatchObject({
      payment_status: 'pending',
      amount_paid: 0,
      paid_at: null,
    });
  });

  it('releases the ledger when the linked change-order status update fails', async () => {
    seedDepositFixture();
    mocks.state.invoice!.milestone_type = 'change_order';
    mocks.state.changeOrder = {
      id: 'co-1',
      status: 'approved',
      invoice_id: 'invoice-uuid-1',
      added_features: ['new-feature'],
      removed_features: [],
      price_delta_inr: 5000,
      price_delta_usd: 0,
    };
    mocks.state.failUpdate.add('scope_change_orders');

    const res = await webhookPOST(signedRequest(paymentPayload('evt_h7_co_update')));

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h7_co_update']);
    expect(mocks.state.invoice).toMatchObject({ payment_status: 'pending' });
  });

  it('releases the ledger when merging a change order into the scope fails', async () => {
    seedDepositFixture();
    mocks.state.invoice!.milestone_type = 'change_order';
    mocks.state.changeOrder = {
      id: 'co-1',
      status: 'approved',
      invoice_id: 'invoice-uuid-1',
      added_features: ['new-feature'],
      removed_features: [],
      price_delta_inr: 5000,
      price_delta_usd: 0,
    };
    mocks.state.failUpdate.add('client_scopes');

    const res = await webhookPOST(signedRequest(paymentPayload('evt_h7_co_merge')));

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h7_co_merge']);
    expect(mocks.state.invoice).toMatchObject({ payment_status: 'pending' });
  });

  it('releases the ledger when playground license persistence fails', async () => {
    mocks.state.playgroundOrder = { id: 'pg-order-1', order_number: 'PG-1001' };
    mocks.state.failInsert.add('playground_licenses');

    const res = await webhookPOST(signedRequest(paymentPayload('evt_h7_license')));

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h7_license']);
  });

  it('releases the ledger when the care-plan scope update fails', async () => {
    mocks.state.scope = {
      id: 'scope-care-1',
      scope_code: 'SCOPE-CARE-1',
      client_id: 'client-1',
      company_name: 'Care Client',
      client_email: 'care@example.com',
      maintenance_plan: 'Standard Care Plan',
      currency: 'INR',
    };
    mocks.state.failUpdate.add('client_scopes');

    const res = await webhookPOST(
      signedRequest(
        subscriptionPayload('evt_h7_care_scope', {
          client_email: 'care@example.com',
          scope_code: 'SCOPE-CARE-1',
          subscription_type: 'care_plan',
          plan_id: 'care_standard_inr',
        })
      )
    );

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h7_care_scope']);
  });

  it('releases the ledger when the care-plan invoice upsert fails', async () => {
    mocks.state.scope = {
      id: 'scope-care-1',
      scope_code: 'SCOPE-CARE-1',
      client_id: 'client-1',
      company_name: 'Care Client',
      client_email: 'care@example.com',
      maintenance_plan: 'Standard Care Plan',
      currency: 'INR',
    };
    mocks.state.failUpsert.add('invoices');

    const res = await webhookPOST(
      signedRequest(
        subscriptionPayload('evt_h7_care_invoice', {
          client_email: 'care@example.com',
          scope_code: 'SCOPE-CARE-1',
          subscription_type: 'care_plan',
          plan_id: 'care_standard_inr',
        })
      )
    );

    expect(res.status).toBe(500);
    expect(mocks.state.ledgerDeletes).toEqual(['evt_h7_care_invoice']);
  });

  it.each([
    ['rag tenant insert', 'insert', 'rag_tenants'],
    ['rag subscription upsert', 'upsert', 'rag_subscriptions'],
    ['rag credentials upsert', 'upsert', 'rag_tenant_credentials'],
    ['rag membership upsert', 'upsert', 'rag_tenant_members'],
  ] as const)(
    'releases the ledger when the %s fails',
    async (_label, operation, table) => {
      mocks.state.provisionResult = {
        tenantId: 'tenant-rag-1',
        apiKey: 'ret_live_test_key',
        apiKeyHash: 'hash-1',
      };
      if (operation === 'insert') mocks.state.failInsert.add(table);
      else mocks.state.failUpsert.add(table);

      const eventId = `evt_h7_${operation}_${table}`;
      const res = await webhookPOST(
        signedRequest(
          subscriptionPayload(eventId, {
            client_email: 'rag@example.com',
            subscription_type: 'rag_saas',
            plan_id: 'starter_inr',
          })
        )
      );

      expect(res.status).toBe(500);
      expect(mocks.state.ledgerDeletes).toEqual([eventId]);
    }
  );
});

describe('H8: change-order webhook state machine', () => {
  it.each(['invoiced', 'rejected'])(
    'does not merge a %s change-order invoice and reverts the invoice claim',
    async (status) => {
      seedDepositFixture();
      mocks.state.invoice!.milestone_type = 'change_order';
      mocks.state.changeOrder = {
        id: 'co-1',
        status,
        invoice_id: 'invoice-uuid-1',
        added_features: ['new-feature'],
        removed_features: [],
        price_delta_inr: 5000,
        price_delta_usd: 0,
      };

      const res = await webhookPOST(signedRequest(paymentPayload(`evt_h8_${status}`)));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        status: 'ok',
        ignored: 'change_order_not_approved',
        change_order_status: status,
      });
      expect(mocks.state.scopeUpdates).toHaveLength(0);
      expect(mocks.state.scope).toMatchObject({ total_cost_inr: 90000 });
      expect(mocks.state.changeOrder.status).toBe(status);
      expect(mocks.state.invoice).toMatchObject({ payment_status: 'pending', amount_paid: 0 });
      expect(mocks.state.ledgerInserts).toHaveLength(1);
      expect(mocks.state.ledgerDeletes).toEqual([`evt_h8_${status}`]);
    }
  );

  it('merges an approved change order once and ignores a retry with a different event id', async () => {
    seedDepositFixture();
    mocks.state.invoice!.milestone_type = 'change_order';
    mocks.state.changeOrder = {
      id: 'co-1',
      status: 'approved',
      invoice_id: 'invoice-uuid-1',
      added_features: ['new-feature'],
      removed_features: [],
      price_delta_inr: 5000,
      price_delta_usd: 0,
    };

    const first = await webhookPOST(signedRequest(paymentPayload('evt_h8_settle_1')));
    expect(first.status).toBe(200);
    expect(mocks.state.changeOrder.status).toBe('paid');
    expect(mocks.state.invoice).toMatchObject({ payment_status: 'paid', amount_paid: 45000 });
    expect(mocks.state.scopeUpdates).toHaveLength(1);
    expect(mocks.state.scope).toMatchObject({ total_cost_inr: 50000 });

    const second = await webhookPOST(signedRequest(paymentPayload('evt_h8_settle_2')));
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ status: 'ok', duplicate: true });
    expect(mocks.state.scopeUpdates).toHaveLength(1);
    expect(mocks.state.scope).toMatchObject({ total_cost_inr: 50000 });
  });
});

describe('H16: subscription lifecycle event id resolution and dedupe', () => {
  function lifecycleSubscriptionPayload(extra: Json = {}): Json {
    return {
      event: 'subscription.cancelled',
      payload: {
        subscription: {
          entity: {
            id: 'sub_h16_det',
            status: 'cancelled',
            current_end: 1893456000,
            notes: {
              tenant_id: 'tenant-h16-det',
              subscription_type: 'rag_saas',
              plan_id: 'pro_inr',
              client_email: 'client@example.com',
            },
          },
        },
      },
      ...extra,
    };
  }

  it('uses x-razorpay-event-id ahead of payload.event_id and deduplicates retries', async () => {
    mocks.state.members = [{ email: 'client@example.com', tenant_id: 'tenant-h16-det' }];
    const body = lifecycleSubscriptionPayload({ event_id: 'evt_payload_should_not_win' });
    const headers = { 'x-razorpay-event-id': 'evt_header_h16' };

    const first = await webhookPOST(signedRequest(body, headers));
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson).toMatchObject({ status: 'ok', is_active: false, tenant_id: 'tenant-h16-det' });
    expect(mocks.state.ledgerInserts).toHaveLength(1);
    expect(mocks.state.ledgerInserts[0].event_id).toBe('evt_header_h16');

    const retry = await webhookPOST(signedRequest(body, headers));
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ status: 'ok', duplicate: true });
    expect(mocks.state.ledgerInserts).toHaveLength(1);
  });

  it('processes subscription.cancelled without event_id using the deterministic fallback and dedupes retries', async () => {
    mocks.state.members = [{ email: 'client@example.com', tenant_id: 'tenant-h16-det' }];
    const body = lifecycleSubscriptionPayload();

    const first = await webhookPOST(signedRequest(body));
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson).toMatchObject({ status: 'ok', is_active: false, tenant_id: 'tenant-h16-det' });
    expect(mocks.state.ledgerInserts).toHaveLength(1);
    expect(mocks.state.ledgerInserts[0].event_id).toBe(
      'subscription.cancelled:sub_h16_det:cancelled:1893456000'
    );

    const retry = await webhookPOST(signedRequest(body));
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ status: 'ok', duplicate: true });
    expect(mocks.state.ledgerInserts).toHaveLength(1);
  });
});

describe('M8: webhook operational hardening', () => {
  it('requires the dedicated RAZORPAY_WEBHOOK_SECRET even when RAZORPAY_KEY_SECRET is set', async () => {
    const previousWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const previousKeySecret = process.env.RAZORPAY_KEY_SECRET;
    process.env.RAZORPAY_KEY_SECRET = 'key_secret_must_not_verify_webhooks';
    delete process.env.RAZORPAY_WEBHOOK_SECRET;

    try {
      const res = await webhookPOST(signedRequest(paymentPayload('evt_m8_missing_secret')));
      expect(res.status).toBe(500);
      expect(await res.json()).toMatchObject({ error: 'Webhook secret not configured' });
      expect(mocks.state.ledgerInserts).toHaveLength(0);
    } finally {
      process.env.RAZORPAY_WEBHOOK_SECRET = previousWebhookSecret;
      if (previousKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = previousKeySecret;
    }
  });

  it('CAS loser skips engine provisioning, tenant persistence, and confirmation emails', async () => {
    seedDepositFixture();
    mocks.state.scopeCasLoser = true;
    mocks.state.provisionResult = {
      tenantId: 'ret_tenant_should_not_be_created',
      apiKey: 'ret_live_should_not_be_issued',
      apiKeyHash: 'hash-should-not-exist',
    };

    const res = await webhookPOST(signedRequest(paymentPayload('evt_m8_cas_loser')));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: 'ok',
      duplicate: true,
      already_settled: true,
    });
    expect(ensureRetrieverEngineTenant).not.toHaveBeenCalled();
    expect(sendPaymentConfirmationNotifications).not.toHaveBeenCalled();
    expect(sendFinalBalanceSettlementNotifications).not.toHaveBeenCalled();
    expect(mocks.state.scope?.deposit_paid).toBe(false);
  });

  it('gates balance settlement on CAS so a duplicate balance event skips notifications', async () => {
    seedDepositFixture();
    mocks.state.invoice = {
      ...mocks.state.invoice!,
      milestone_name: '50% Final Balance',
      milestone_type: 'balance',
    };
    mocks.state.scope = {
      ...mocks.state.scope!,
      deposit_paid: true,
      beta_paid: false,
      balance_paid: true,
      is_fully_paid: true,
      delivery_stage: 'live',
      status: 'Project Settled — Production Live',
    };

    const res = await webhookPOST(
      signedRequest(paymentPayload('evt_m8_balance_duplicate'))
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: 'ok',
      duplicate: true,
      already_settled: true,
    });
    expect(sendPaymentConfirmationNotifications).not.toHaveBeenCalled();
    expect(sendFinalBalanceSettlementNotifications).not.toHaveBeenCalled();
  });

  it('reverses a paid invoice and deposit scope exactly once on refund events', async () => {
    mocks.state.invoice = {
      id: 'invoice-uuid-1',
      invoice_number: 'INV-REFUND-1',
      scope_id: 'scope-uuid-1',
      payment_status: 'paid',
      razorpay_payment_id: 'pay_m8_refund_1',
      amount: 45000,
      currency: 'INR',
      customer_email: 'client@example.com',
      customer_name: 'Acme Test Corp',
      milestone_name: '50% Scope Deposit',
      milestone_type: 'deposit',
      amount_paid: 45000,
    };
    mocks.state.scope = {
      id: 'scope-uuid-1',
      scope_code: 'SCOPE-10001',
      company_name: 'Acme Test Corp',
      client_email: 'client@example.com',
      deposit_paid: true,
      beta_paid: false,
      balance_paid: false,
      is_fully_paid: false,
      delivery_stage: 'engineering',
      status: 'Deposit Paid — In Development',
      retriever_tenant_id: 'tenant-m8-refund',
      metadata: { promoCode: { code: 'TESTFIVE' } },
    };

    const refundPayload = (eventId: string) => ({
      event: 'refund.processed',
      event_id: eventId,
      payload: {
        refund: {
          entity: {
            id: 'rfnd_m8_1',
            payment_id: 'pay_m8_refund_1',
            amount: 4500000,
            currency: 'INR',
            notes: {},
          },
        },
        payment: {
          entity: {
            id: 'pay_m8_refund_1',
            order_id: 'order_m8_refund_1',
            notes: {},
          },
        },
      },
    });

    const first = await webhookPOST(signedRequest(refundPayload('evt_m8_refund_1')));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      status: 'ok',
      refunded: true,
      invoice_number: 'INV-REFUND-1',
    });
    expect(mocks.state.invoice).toMatchObject({
      payment_status: 'refunded',
      amount_paid: 0,
    });
    expect(mocks.state.scope).toMatchObject({
      deposit_paid: false,
      delivery_stage: 'architecture',
      retriever_tenant_id: null,
    });
    expect(deactivateRetrieverEngineTenant).toHaveBeenCalledTimes(1);
    expect(deactivateRetrieverEngineTenant).toHaveBeenCalledWith({
      tenantId: 'tenant-m8-refund',
    });
    const scopeWriteCountAfterRefund = mocks.state.scopeUpdates.length;

    const second = await webhookPOST(signedRequest(refundPayload('evt_m8_refund_2')));
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({
      status: 'ok',
      duplicate: true,
      already_refunded: true,
    });
    expect(deactivateRetrieverEngineTenant).toHaveBeenCalledTimes(1);
    expect(mocks.state.scopeUpdates).toHaveLength(scopeWriteCountAfterRefund);
    expect(mocks.state.ledgerDeletes).toHaveLength(0);
  });
});
