import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const state = {
    invalidToken: false,
    wrongUser: false,
    paidScope: false,
    signedScope: false,
    hasInvoices: false,
    hasChangeOrders: false,
    scopeDeleteError: false,
    leadDeleteError: false,
    scopeMissing: false,
    unclaimedScope: false,
    nullSupabase: false,
  };

  return { state };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    if (mocks.state.nullSupabase) return null;
    return {
      from: vi.fn((table: string) => ({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockImplementation(async () => {
              if (mocks.state.scopeMissing) return { data: null, error: null };
              if (mocks.state.unclaimedScope) {
                return { data: { id: 'scope-3', scope_code: 'SCOPE-10003', client_email: null, deposit_paid: false, signed_at: null, sow_hash: null }, error: null };
              }
              if (mocks.state.paidScope) {
                return { data: { id: 'scope-2', scope_code: 'SCOPE-10002', client_email: 'client@example.com', deposit_paid: true, signed_at: null, sow_hash: null }, error: null };
              }
              if (mocks.state.signedScope) {
                return { data: { id: 'scope-4', scope_code: 'SCOPE-10004', client_email: 'client@example.com', deposit_paid: false, signed_at: '2026-12-20T00:00:00Z', sow_hash: 'abc123' }, error: null };
              }
              return { data: { id: 'scope-1', scope_code: 'SCOPE-10001', client_email: 'client@example.com', deposit_paid: false, signed_at: null, sow_hash: null }, error: null };
            }),
            limit: vi.fn().mockImplementation(async () => {
              if (table === 'invoices') {
                return { data: mocks.state.hasInvoices ? [{ id: 'inv-1' }] : [], error: null };
              }
              if (table === 'scope_change_orders') {
                return { data: mocks.state.hasChangeOrders ? [{ id: 'co-1' }] : [], error: null };
              }
              return { data: [], error: null };
            }),
          }),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockImplementation(async () => {
            if (table === 'client_scopes' && mocks.state.scopeDeleteError) {
              return { data: null, error: { message: 'delete failed' } };
            }
            if (table === 'intake_leads' && mocks.state.leadDeleteError) {
              return { data: null, error: { message: 'lead delete failed' } };
            }
            return { data: null, error: null };
          }),
        }),
      })),
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (mocks.state.invalidToken) return null;
    if (mocks.state.wrongUser) return 'other@example.com';
    return 'client@example.com';
  }),
}));

import { DELETE as deleteScopeDELETE } from '@/app/api/client/delete-scope/route';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.invalidToken = false;
  mocks.state.wrongUser = false;
  mocks.state.paidScope = false;
  mocks.state.signedScope = false;
  mocks.state.hasInvoices = false;
  mocks.state.hasChangeOrders = false;
  mocks.state.scopeDeleteError = false;
  mocks.state.leadDeleteError = false;
  mocks.state.scopeMissing = false;
  mocks.state.unclaimedScope = false;
  mocks.state.nullSupabase = false;
  vi.unstubAllEnvs();
});

const authorizedHeaders = { Authorization: 'Bearer valid-token' };

describe('DELETE /api/client/delete-scope', () => {
  it('returns 401 without valid session', async () => {
    const req = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
      method: 'DELETE',
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 if scopeCode is missing', async () => {
    const req = new Request('http://localhost/api/client/delete-scope', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(400);
  });

  it('returns 403 when trying to delete scope owned by another user', async () => {
    mocks.state.wrongUser = true;
    const req = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(403);
  });

  it('returns 400 when trying to delete a paid engineering scope', async () => {
    mocks.state.paidScope = true;
    const req = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10002', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('Paid scopes in active engineering cannot be deleted');
  });

  it('deletes unpaid draft scope successfully', async () => {
    const req = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });

  it('rejects deletion of unclaimed scopes with null client_email', async () => {
    mocks.state.unclaimedScope = true;
    const req = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10003', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(403);
  });

  it('enforces auth even when supabase is null and fails closed 503 in production', async () => {
    mocks.state.nullSupabase = true;
    vi.stubEnv('NODE_ENV', 'production');

    const unauthReq = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
      method: 'DELETE',
    });
    const unauthRes = await deleteScopeDELETE(unauthReq);
    expect(unauthRes.status).toBe(401);

    const authReq = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const authRes = await deleteScopeDELETE(authReq);
    expect(authRes.status).toBe(503);
  });

  it('returns 409 when trying to delete a signed scope (M12)', async () => {
    mocks.state.signedScope = true;
    const req = new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10004', {
      method: 'DELETE',
      headers: authorizedHeaders,
    });
    const res = await deleteScopeDELETE(req);
    expect(res.status).toBe(409);
  });

  it('returns 409 when scope has linked invoices or change orders (M12)', async () => {
    mocks.state.hasInvoices = true;
    const invRes = await deleteScopeDELETE(
      new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
        method: 'DELETE',
        headers: authorizedHeaders,
      })
    );
    expect(invRes.status).toBe(409);

    mocks.state.hasInvoices = false;
    mocks.state.hasChangeOrders = true;
    const coRes = await deleteScopeDELETE(
      new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
        method: 'DELETE',
        headers: authorizedHeaders,
      })
    );
    expect(coRes.status).toBe(409);
  });

  it('returns 500 when Supabase delete fails (M12)', async () => {
    mocks.state.scopeDeleteError = true;
    const res = await deleteScopeDELETE(
      new Request('http://localhost/api/client/delete-scope?scopeCode=SCOPE-10001', {
        method: 'DELETE',
        headers: authorizedHeaders,
      })
    );
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.success).toBeUndefined();
  });

  it('supabase_schema.sql no longer creates a DELETE policy on client_scopes (M12)', () => {
    const schema = readFileSync(join(process.cwd(), 'supabase_schema.sql'), 'utf8');
    expect(schema).not.toMatch(/CREATE POLICY[\s\S]*?ON\s+client_scopes\s+FOR\s+DELETE/i);
  });
});
