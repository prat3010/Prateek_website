import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;
type Filter = { col: string; kind: 'eq' | 'neq' | 'in'; val: unknown };
type Action = 'select' | 'insert' | 'update' | 'delete';

const mocks = vi.hoisted(() => {
  const state = {
    tables: new Map<string, Row[]>(),
    failInvoiceInsert: false,
    failScopeUpdate: false,
    scopeUpdates: [] as Row[],
    invoiceInserts: [] as Row[],
    coInserts: [] as Row[],
    invoiceDeletes: [] as string[],
    idSeq: 0,
  };

  const reset = () => {
    state.tables.clear();
    state.failInvoiceInsert = false;
    state.failScopeUpdate = false;
    state.scopeUpdates = [];
    state.invoiceInserts = [];
    state.coInserts = [];
    state.invoiceDeletes = [];
    state.idSeq = 0;
  };

  const rows = (table: string): Row[] => {
    let list = state.tables.get(table);
    if (!list) {
      list = [];
      state.tables.set(table, list);
    }
    return list;
  };

  const matches = (row: Row, filters: Filter[]) =>
    filters.every((filter) => {
      if (filter.kind === 'eq') return row[filter.col] === filter.val;
      if (filter.kind === 'neq') return row[filter.col] !== filter.val;
      return (filter.val as unknown[]).includes(row[filter.col]);
    });

  const fromFn = vi.fn((table: string) => {
    let action: Action = 'select';
    let payload: Row | null = null;
    let head = false;
    const filters: Filter[] = [];

    const run = (): { data: unknown; error: { message: string } | null; count?: number } => {
      const tableRows = rows(table);
      const matched = tableRows.filter((row) => matches(row, filters));

      if (action === 'select') {
        return { data: head ? null : matched, error: null, count: matched.length };
      }

      if (action === 'insert') {
        if (table === 'invoices' && state.failInvoiceInsert) {
          return { data: null, error: { message: 'simulated invoice insert failure' } };
        }
        const row: Row = {
          id:
            (payload?.id as string | undefined) ||
            `${table}-${++state.idSeq}`,
          ...(payload || {}),
        };
        tableRows.push(row);
        if (table === 'invoices') state.invoiceInserts.push(row);
        if (table === 'scope_change_orders') state.coInserts.push(row);
        return { data: row, error: null };
      }

      if (action === 'update') {
        if (table === 'client_scopes') {
          if (state.failScopeUpdate) {
            return { data: null, error: { message: 'simulated scope update failure' } };
          }
          state.scopeUpdates.push(payload || {});
        }
        for (const row of matched) Object.assign(row, payload || {});
        return { data: matched, error: null };
      }

      // delete
      const remaining = tableRows.filter((row) => !matches(row, filters));
      state.tables.set(table, remaining);
      if (table === 'invoices') {
        for (const row of tableRows) {
          if (!remaining.includes(row) && typeof row.id === 'string') {
            state.invoiceDeletes.push(row.id);
          }
        }
      }
      return { data: null, error: null };
    };

    const query: Record<string, unknown> = {};
    query.select = vi.fn((_cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (opts?.head) head = true;
      return query;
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
    query.delete = vi.fn(() => {
      action = 'delete';
      return query;
    });
    query.eq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, kind: 'eq', val });
      return query;
    });
    query.neq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, kind: 'neq', val });
      return query;
    });
    query.in = vi.fn((col: string, val: unknown[]) => {
      filters.push({ col, kind: 'in', val });
      return query;
    });
    query.order = vi.fn(() => query);
    query.limit = vi.fn(() => query);
    query.maybeSingle = vi.fn(async () => {
      const result = run();
      if (result.error) return result;
      const data = Array.isArray(result.data)
        ? result.data[0] ?? null
        : result.data ?? null;
      return { data, error: null };
    });
    query.single = vi.fn(async () => {
      const result = run();
      if (result.error) return result;
      const data = Array.isArray(result.data)
        ? result.data[0] ?? null
        : result.data ?? null;
      return { data, error: null };
    });
    query.then = (
      resolve: (value: unknown) => unknown,
      reject: (reason: unknown) => unknown
    ) => Promise.resolve(run()).then(resolve, reject);
    return query;
  });

  return { state, reset, rows, fromFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return { from: mocks.fromFn };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => 'prateeqsharma@gmail.com'),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendAdminChangeOrderNotification: vi.fn(async () => true),
  sendClientChangeOrderUpdateNotification: vi.fn(async () => true),
}));

import { POST, PATCH } from '@/app/api/client/change-orders/route';

const headers = {
  Authorization: 'Bearer valid-token',
  'Content-Type': 'application/json',
};

const TENANT_SCOPE = {
  id: 'scope-1',
  scope_id: 'scope-1',
  scope_code: 'SCOPE-H8',
  client_id: 'client-1',
  client_email: 'client@example.com',
  company_name: 'H8 Labs',
  base_engine: 'Landing Page Core Engine',
  features: [] as string[],
  brand_asset: 'All Brand Assets Ready (Figma, Adobe XD, Logo & Copy)',
  maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
  currency: 'INR',
  deposit_paid: true,
  total_cost_inr: 100000,
  total_cost_usd: 1500,
  pricing_snapshot: null,
  metadata: {},
};

function seedPaidReadyWorkspace(overrides: Row = {}) {
  mocks.rows('client_scopes').push({ ...TENANT_SCOPE });
  mocks.rows('invoices').push({
    id: 'inv-1',
    invoice_number: 'INV-SCOPE-H8-CO01',
    scope_id: 'scope-1',
    payment_status: 'pending',
    amount: 25000,
    currency: 'INR',
  });
  mocks.rows('scope_change_orders').push({
    id: 'co-1',
    scope_id: 'scope-1',
    change_order_number: 'CO-SCOPE-H8-01',
    requested_by_email: 'client@example.com',
    added_features: ['Automated Email Workflows (Resend Transactional)'],
    removed_features: [],
    price_delta_inr: 25000,
    price_delta_usd: 350,
    status: 'invoiced',
    invoice_id: 'inv-1',
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset();
});

describe('H8 change-order state machine', () => {
  it('marks paid and merges only once: a second mark_paid returns 409 and does not re-add deltas', async () => {
    seedPaidReadyWorkspace();

    const first = await PATCH(
      new Request('http://localhost/api/client/change-orders', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ changeOrderId: 'co-1', action: 'mark_paid' }),
      })
    );
    expect(first.status).toBe(200);
    expect((await first.json()).changeOrder.status).toBe('paid');
    const scopeAfterFirst = mocks.rows('client_scopes')[0];
    expect(scopeAfterFirst.total_cost_inr).toBe(125000);
    expect(scopeAfterFirst.total_cost_usd).toBe(1850);
    expect(mocks.state.scopeUpdates).toHaveLength(1);
    expect(mocks.rows('invoices')[0].payment_status).toBe('paid');

    const second = await PATCH(
      new Request('http://localhost/api/client/change-orders', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ changeOrderId: 'co-1', action: 'mark_paid' }),
      })
    );
    expect(second.status).toBe(409);
    expect(mocks.state.scopeUpdates).toHaveLength(1);
    expect(mocks.rows('client_scopes')[0].total_cost_inr).toBe(125000);
    expect(mocks.rows('client_scopes')[0].total_cost_usd).toBe(1850);
  });

  it('returns 409 when rejecting or approving an already paid change order', async () => {
    seedPaidReadyWorkspace({
      status: 'paid',
    });

    for (const action of ['reject', 'approve'] as const) {
      const res = await PATCH(
        new Request('http://localhost/api/client/change-orders', {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ changeOrderId: 'co-1', action }),
        })
      );
      expect(res.status).toBe(409);
    }
    expect(mocks.rows('scope_change_orders')[0].status).toBe('paid');
    expect(mocks.rows('invoices')[0].payment_status).toBe('pending');
    expect(mocks.state.scopeUpdates).toHaveLength(0);
  });

  it('does not leave a positive-delta change order when invoice creation fails', async () => {
    mocks.rows('client_scopes').push({ ...TENANT_SCOPE });
    mocks.state.failInvoiceInsert = true;

    const res = await POST(
      new Request('http://localhost/api/client/change-orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          scopeCode: 'SCOPE-H8',
          addedFeatures: ['Headless Blog & CMS Content Management'],
          removedFeatures: [],
        }),
      })
    );
    expect(res.status).toBe(500);
    expect(mocks.state.invoiceInserts).toHaveLength(0);
    expect(mocks.state.coInserts).toHaveLength(0);
    expect(mocks.rows('scope_change_orders')).toHaveLength(0);
  });

  it('rolls back the paid transition when scope merge persistence fails', async () => {
    seedPaidReadyWorkspace();
    mocks.state.failScopeUpdate = true;

    const res = await PATCH(
      new Request('http://localhost/api/client/change-orders', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ changeOrderId: 'co-1', action: 'mark_paid' }),
      })
    );
    expect(res.status).toBe(500);
    expect(mocks.rows('scope_change_orders')[0].status).toBe('invoiced');
  });
});
