import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  sessionEmail: 'client@example.com',
  selects: [] as Array<{ table: string; cols: string }>,
  errors: {
    scopes: null as { message: string } | null,
    invoices: null as { message: string } | null,
  },
  scopeRows: [] as Row[],
  changeOrderRows: [] as Row[],
  invoiceRows: [] as Row[],
  sharedInvoiceRows: [] as Row[],
  deliverableRows: [] as Row[],
  projectFileRows: [] as Row[],
  seatRows: [] as Row[],
  clientRow: { id: 'client-1', billing_state: 'Karnataka' } as Row | null,
}));

function resetState() {
  state.sessionEmail = 'client@example.com';
  state.selects = [];
  state.errors = { scopes: null, invoices: null };
  state.scopeRows = [];
  state.changeOrderRows = [];
  state.invoiceRows = [];
  state.sharedInvoiceRows = [];
  state.deliverableRows = [];
  state.projectFileRows = [];
  state.seatRows = [];
  state.clientRow = { id: 'client-1', billing_state: 'Karnataka' };
}

vi.mock('@/data/supabase', () => {
  const makeBuilder = (table: string) => {
    let usedIn = false;
    let usedOrder = false;
    let usedOr = false;

    const resolveQuery = () => {
      if (table === 'clients') {
        return { data: state.clientRow, error: null };
      }
      if (table === 'scope_collaborators') {
        return { data: state.seatRows, error: null };
      }
      if (table === 'client_scopes') {
        if (state.errors.scopes) return { data: null, error: state.errors.scopes };
        return { data: state.scopeRows, error: null };
      }
      if (table === 'project_deliverables') {
        return { data: state.deliverableRows, error: null };
      }
      if (table === 'scope_change_orders') {
        return { data: state.changeOrderRows, error: null };
      }
      if (table === 'project_files') {
        return { data: state.projectFileRows, error: null };
      }
      if (table === 'invoices') {
        if (state.errors.invoices) return { data: null, error: state.errors.invoices };
        if (usedOrder) {
          // get-scopes?all=true admin allInvoices or get-invoices main list
          return { data: state.invoiceRows, error: null };
        }
        if (usedIn) {
          return {
            data: state.sharedInvoiceRows.length > 0 ? state.sharedInvoiceRows : state.invoiceRows,
            error: null,
          };
        }
        return { data: state.invoiceRows, error: null };
      }
      return { data: [], error: null };
    };

    const builder: Record<string, unknown> = {
      select(cols: string) {
        state.selects.push({ table, cols });
        return builder;
      },
      eq() {
        return builder;
      },
      or() {
        usedOr = true;
        return builder;
      },
      in() {
        usedIn = true;
        return builder;
      },
      order() {
        usedOrder = true;
        return builder;
      },
      limit() {
        return builder;
      },
      maybeSingle: async () => resolveQuery(),
      single: async () => resolveQuery(),
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        void usedOr;
        return Promise.resolve(resolveQuery()).then(resolve, reject);
      },
    };
    return builder;
  };

  return {
    get supabase() {
      return { from: (table: string) => makeBuilder(table) };
    },
  };
});

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => state.sessionEmail),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn(() => false),
}));

import { GET as getScopesGET } from '@/app/api/client/get-scopes/route';
import { GET as getInvoicesGET } from '@/app/api/client/get-invoices/route';

const authorizedHeaders = { Authorization: 'Bearer valid-token' };

beforeEach(() => {
  resetState();
});

describe('M1 client endpoints response hardening', () => {
  it('get-scopes returns 500 instead of a fake empty list on Supabase errors', async () => {
    state.errors.scopes = { message: 'database unavailable' };

    const res = await getScopesGET(
      new Request('http://localhost/api/client/get-scopes', { headers: authorizedHeaders })
    );
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.scopes).toBeUndefined();
    expect(json.error).toBeTruthy();
  });

  it('get-invoices returns 500 instead of a fake empty list on Supabase errors', async () => {
    state.errors.invoices = { message: 'database unavailable' };

    const res = await getInvoicesGET(
      new Request('http://localhost/api/client/get-invoices', { headers: authorizedHeaders })
    );
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.invoices).toBeUndefined();
    expect(json.error).toBeTruthy();
  });

  it('get-scopes strips retriever_api_key and secret-like metadata fields from scopes and change orders', async () => {
    state.scopeRows = [
      {
        id: 'scope-1',
        scope_code: 'SCOPE-SECRET-1',
        client_email: 'client@example.com',
        company_name: 'Secret Corp',
        metadata: {
          retriever_api_key: 'ret_live_legacy_plaintext_key',
          sow_hash: 'internal-sow-hash',
          apiKey: 'nested-secret',
          nested: { keep: true, password: 'hunter2', token: 'tok_123' },
          promoCode: { code: 'PRATEEQ10' },
          staging_url: 'https://staging.example.com',
        },
      },
    ];
    state.changeOrderRows = [
      {
        id: 'co-1',
        scope_id: 'scope-1',
        change_order_number: 'CO-1',
        status: 'pending',
        metadata: {
          retriever_api_key: 'ret_live_co_secret',
          note: 'safe',
        },
      },
    ];

    const res = await getScopesGET(
      new Request('http://localhost/api/client/get-scopes', { headers: authorizedHeaders })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    const raw = JSON.stringify(json);
    expect(raw).not.toContain('ret_live_legacy_plaintext_key');
    expect(raw).not.toContain('ret_live_co_secret');
    expect(raw).not.toContain('internal-sow-hash');
    expect(raw).not.toContain('hunter2');
    expect(raw).not.toContain('nested-secret');

    const scope = json.scopes[0];
    expect(scope.metadata.retriever_api_key).toBeUndefined();
    expect(scope.metadata.sow_hash).toBeUndefined();
    expect(scope.metadata.apiKey).toBeUndefined();
    expect(scope.metadata.nested).toEqual({ keep: true });
    expect(scope.metadata.promoCode).toEqual({ code: 'PRATEEQ10' });
    expect(scope.metadata.staging_url).toBe('https://staging.example.com');
    expect(scope.change_orders[0].metadata).toEqual({ note: 'safe' });
  });

  it('get-scopes and get-invoices use explicit safe column lists, never select(*), and omit internal client_id', async () => {
    state.scopeRows = [
      {
        id: 'scope-1',
        scope_code: 'SCOPE-1',
        client_email: 'client@example.com',
        company_name: 'Acme',
      },
    ];
    state.invoiceRows = [
      {
        id: 'inv-1',
        invoice_number: 'INV-1',
        customer_email: 'client@example.com',
        amount: 100,
        status: 'issued',
      },
    ];

    await getScopesGET(
      new Request('http://localhost/api/client/get-scopes', { headers: authorizedHeaders })
    );
    expect(state.selects.length).toBeGreaterThan(0);
    for (const { table, cols } of state.selects) {
      expect(cols.trim()).not.toBe('*');
      expect(cols).not.toContain('*');
      if (table === 'client_scopes') {
        expect(cols).toContain('scope_code');
        expect(cols).not.toMatch(/\bclient_id\b/);
        expect(cols).not.toContain('environment_variables');
      }
      if (table === 'invoices') {
        expect(cols).toContain('invoice_number');
        expect(cols).not.toMatch(/\bclient_id\b/);
      }
      if (table === 'scope_change_orders') {
        expect(cols).toContain('change_order_number');
      }
    }

    state.selects = [];
    const res = await getInvoicesGET(
      new Request('http://localhost/api/client/get-invoices', { headers: authorizedHeaders })
    );
    expect(res.status).toBe(200);
    expect(state.selects.length).toBeGreaterThan(0);
    for (const { table, cols } of state.selects) {
      expect(cols.trim()).not.toBe('*');
      expect(cols).not.toContain('*');
      if (table === 'invoices') {
        expect(cols).toContain('invoice_number');
        expect(cols).not.toMatch(/\bclient_id\b/);
      }
    }
  });

  it('route source files contain no select(*) calls', () => {
    const root = process.cwd();
    const sources = [
      readFileSync(join(root, 'src/app/api/client/get-scopes/route.ts'), 'utf8'),
      readFileSync(join(root, 'src/app/api/client/get-invoices/route.ts'), 'utf8'),
    ];
    for (const source of sources) {
      expect(source).not.toMatch(/select\(\s*['"`]\*['"`]\s*\)/);
    }
  });
});
