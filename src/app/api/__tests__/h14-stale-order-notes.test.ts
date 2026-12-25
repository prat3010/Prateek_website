import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';

type Row = Record<string, unknown>;
type Filter = [op: 'eq' | 'in' | 'ilike', col: string, val: unknown];

const mocks = vi.hoisted(() => {
  const state = {
    scopes: new Map<string, Row>(),
    invoices: new Map<string, Row>(),
    invoiceSelects: [] as Filter[][],
    seq: 0,
  };

  const resetState = () => {
    state.scopes = new Map();
    state.invoices = new Map();
    state.invoiceSelects = [];
    state.seq = 0;
  };

  const matches = (row: Row, filters: Filter[]) =>
    filters.every(([op, col, val]) => {
      const cell = row[col];
      if (op === 'in') return (val as unknown[]).map(String).includes(String(cell));
      if (op === 'ilike') {
        const needle = String(val).replace(/%/g, '').toLowerCase();
        return String(cell ?? '').toLowerCase().includes(needle);
      }
      return cell === val;
    });

  const makeBuilder = (table: string) => {
    let action: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: unknown = null;
    const filters: Filter[] = [];

    const executeSelect = (single: boolean) => {
      let rows: Row[] = [];
      if (table === 'client_scopes') rows = [...state.scopes.values()].map((r) => ({ ...r }));
      else if (table === 'invoices') {
        state.invoiceSelects.push([...filters]);
        rows = [...state.invoices.values()].filter((r) => matches(r, filters)).map((r) => ({ ...r }));
      } else if (table === 'processed_webhooks') rows = [];
      if (single) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    };

    const executeMutation = () => {
      if (action === 'insert') {
        const incoming = payload as Row;
        const id = String(incoming.id ?? `${table}-${++state.seq}`);
        const row: Row = { ...incoming, id };
        if (table === 'invoices') state.invoices.set(id, row);
        else if (table === 'client_scopes') state.scopes.set(id, row);
        return { data: [{ ...row }], error: null };
      }
      if (action === 'update') {
        const patch = payload as Row;
        const targetMap = table === 'invoices' ? state.invoices : table === 'client_scopes' ? state.scopes : null;
        const updated: Row[] = [];
        if (targetMap) {
          for (const [id, row] of targetMap.entries()) {
            if (matches(row, filters)) {
              Object.assign(row, patch);
              targetMap.set(id, row);
              updated.push({ ...row });
            }
          }
        }
        return { data: updated, error: null };
      }
      if (action === 'delete') {
        if (table === 'invoices') {
          for (const [id, row] of [...state.invoices.entries()]) {
            if (matches(row, filters)) state.invoices.delete(id);
          }
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };

    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => {
      if (action === 'select') return builder;
      return Promise.resolve(executeMutation());
    });
    builder.eq = vi.fn((col: string, val: unknown) => {
      filters.push(['eq', col, val]);
      return builder;
    });
    builder.in = vi.fn((col: string, val: unknown) => {
      filters.push(['in', col, val]);
      return builder;
    });
    builder.ilike = vi.fn((col: string, val: unknown) => {
      filters.push(['ilike', col, val]);
      return builder;
    });
    builder.order = vi.fn(() => builder);
    builder.limit = vi.fn(() => builder);
    builder.maybeSingle = vi.fn(async () => executeSelect(true));
    builder.single = vi.fn(async () => executeSelect(true));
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
    builder.delete = vi.fn(() => {
      action = 'delete';
      return builder;
    });
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      const result = action === 'select' ? executeSelect(false) : executeMutation();
      return Promise.resolve(result).then(resolve, reject);
    };
    return builder;
  };

  const supabase = {
    from: vi.fn((table: string) => makeBuilder(table)),
    rpc: vi.fn(async () => ({
      data: { redeemed: true, already_recorded: false, reason: 'ok' },
      error: null,
    })),
  };

  return { state, resetState, supabase };
});

vi.mock('@/data/supabase', () => ({ supabase: mocks.supabase }));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => 'client@example.com'),
}));

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn(async () => ({
    version: 1,
    checksum: 'h14-checksum',
    engines: [
      { id: 'landing', title: 'Landing Page Core Engine', priceINR: 30000, priceUSD: 400 },
      { id: 'saas', title: 'Full-Stack SaaS MVP Core Engine', priceINR: 175000, priceUSD: 2400 },
    ],
    features: [],
    brandAssets: [],
    maintenancePlans: [],
  })),
}));

vi.mock('@/lib/retrieverProvision', () => ({
  ensureRetrieverEngineTenant: vi.fn(async () => ({ tenantId: null, apiKey: null })),
  deactivateRetrieverEngineTenant: vi.fn(async () => ({ deactivated: true, revokedKeyCount: 0 })),
}));

vi.mock('@/lib/subscriptionPlans', () => ({
  resolvePlanSpecAsync: vi.fn(async () => ({
    planKey: 'starter_inr',
    tier: 'starter',
    name: 'Starter',
    canonicalName: 'Starter',
    amount: 99900,
    currency: 'INR',
    formattedPrice: 'INR 999',
    isCarePlan: false,
  })),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendPaymentConfirmationNotifications: vi.fn(async () => true),
  sendRetrieverSubscriptionNotifications: vi.fn(async () => true),
  sendFinalBalanceSettlementNotifications: vi.fn(async () => true),
  sendPlaygroundFulfillmentEmail: vi.fn(async () => true),
}));

import { POST as createOrderPOST } from '@/app/api/client/create-razorpay-order/route';
import { POST as webhookPOST } from '@/app/api/webhooks/razorpay/route';

const WEBHOOK_SECRET = 'h14_webhook_secret';

const scopeRow = (overrides: Row = {}): Row => ({
  id: 'scope-h14-1',
  scope_code: 'SCOPE-H14-1',
  client_id: 'client-h14-1',
  client_email: 'client@example.com',
  company_name: 'H14 Corp',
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
  sow_hash: 'b'.repeat(64),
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

const invoiceRow = (overrides: Row = {}): Row => ({
  id: 'inv-h14-1',
  invoice_number: 'INV-H14-001',
  scope_id: 'scope-h14-1',
  client_id: 'client-h14-1',
  customer_name: 'H14 Corp',
  customer_email: 'client@example.com',
  payment_status: 'pending',
  razorpay_order_id: 'order_tab_2',
  razorpay_payment_id: null,
  amount: 15000,
  currency: 'INR',
  milestone_name: '50% Scope Deposit & Development Lock',
  milestone_type: 'deposit',
  amount_paid: 0,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resetState();
  process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_h14';
  process.env.RAZORPAY_KEY_SECRET = 'secret_h14';
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as Row;
      const attempt = Number(body.amount || 0) > 0 ? 'order_tab_1' : 'order_tab_zero';
      return new Response(
        JSON.stringify({ id: attempt, amount: body.amount, currency: body.currency }),
        { status: 200 }
      );
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('H14 immutable invoice binding in Razorpay order notes', () => {
  it('creates a pending invoice before gateway checkout and puts invoice_id/invoice_number in scope order notes', async () => {
    mocks.state.scopes.set('scope-h14-1', scopeRow());
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as Row;
      const orderId = fetchMock.mock.calls.length === 1 ? 'order_tab_1' : 'order_tab_2';
      return new Response(
        JSON.stringify({ id: orderId, amount: body.amount, currency: body.currency }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const makeReq = () =>
      new Request('http://localhost/api/client/create-razorpay-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token' },
        body: JSON.stringify({ scopeCode: 'SCOPE-H14-1' }),
      });

    const firstRes = await createOrderPOST(makeReq());
    expect(firstRes.status).toBe(200);
    const firstJson = await firstRes.json();
    expect(firstJson.orderId).toBe('order_tab_1');
    expect(mocks.state.invoices.size).toBe(1);
    const stored = [...mocks.state.invoices.values()][0];
    const firstPayload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(firstPayload.notes.invoice_id).toBe(stored.id);
    expect(firstPayload.notes.invoice_number).toBe(stored.invoice_number);
    expect(firstPayload.notes.invoice_id).toBeTruthy();
    expect(firstPayload.notes.invoice_number).toBeTruthy();
    expect(stored.razorpay_order_id).toBe('order_tab_1');

    // Second checkout tab reuses the same pending invoice, overwrites its
    // razorpay_order_id, and still embeds the immutable invoice identifiers.
    const secondRes = await createOrderPOST(makeReq());
    expect(secondRes.status).toBe(200);
    const secondJson = await secondRes.json();
    expect(secondJson.orderId).toBe('order_tab_2');
    const secondPayload = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(secondPayload.notes.invoice_id).toBe(stored.id);
    expect(secondPayload.notes.invoice_number).toBe(stored.invoice_number);
    expect(mocks.state.invoices.size).toBe(1);
    expect([...mocks.state.invoices.values()][0].razorpay_order_id).toBe('order_tab_2');
  });

  it('resolves a stale overwritten razorpay_order_id via notes.invoice_id and settles the invoice/scope', async () => {
    mocks.state.scopes.set('scope-h14-1', scopeRow());
    mocks.state.invoices.set(
      'inv-h14-1',
      invoiceRow({ razorpay_order_id: 'order_other_tab', payment_status: 'pending' })
    );

    const payload = {
      event: 'payment.captured',
      event_id: 'evt_h14_stale',
      payload: {
        payment: {
          entity: {
            id: 'pay_h14_1',
            order_id: 'order_old_stale',
            amount: 1500000,
            currency: 'INR',
            notes: { invoice_id: 'inv-h14-1', invoice_number: 'INV-H14-001' },
          },
        },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
    const req = new Request('http://localhost/api/webhooks/razorpay', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature },
      body: rawBody,
    });

    const res = await webhookPOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe('ok');

    const invoice = mocks.state.invoices.get('inv-h14-1');
    expect(invoice).toMatchObject({
      payment_status: 'paid',
      razorpay_payment_id: 'pay_h14_1',
      amount_paid: 15000,
    });
    const scope = mocks.state.scopes.get('scope-h14-1');
    expect(scope).toMatchObject({ deposit_paid: true });
    // Notes-first lookup resolved the invoice before the stale order-id lookup.
    expect(
      mocks.state.invoiceSelects.some((filters) =>
        filters.some(([op, col, val]) => op === 'eq' && col === 'id' && val === 'inv-h14-1')
      )
    ).toBe(true);
  });
});
