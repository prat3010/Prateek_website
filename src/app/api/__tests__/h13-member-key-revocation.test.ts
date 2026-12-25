import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { encryptSecret, decryptSecret, hashSecret } from '@/lib/secretBox';

type Row = Record<string, unknown>;
type Filter = { col: string; val: unknown };
type Write = { table: string; op: string; payload?: Row; filters?: Filter[] };

const mocks = vi.hoisted(() => {
  const state = {
    tables: new Map<string, Row[]>(),
    writes: [] as Write[],
    fetches: [] as Array<{ url: string; method: string; body?: unknown }>,
    engineFailUsers: false,
  };

  const reset = () => {
    state.tables.clear();
    state.writes = [];
    state.fetches = [];
    state.engineFailUsers = false;
  };

  const rows = (table: string): Row[] => {
    let list = state.tables.get(table);
    if (!list) {
      list = [];
      state.tables.set(table, list);
    }
    return list;
  };

  const matches = (row: Row, filters: Filter[], orExpr: string | null) => {
    if (!filters.every((f) => row[f.col] === f.val)) return false;
    if (!orExpr) return true;
    const clauses = orExpr.split(',').map((part) => part.trim());
    return clauses.some((clause) => {
      const idx = clause.indexOf('.eq.');
      if (idx === -1) return false;
      const col = clause.slice(0, idx);
      const val = clause.slice(idx + 4);
      return String(row[col] ?? '') === val;
    });
  };

  const fromFn = vi.fn((table: string) => {
    type Action = 'select' | 'insert' | 'upsert' | 'update' | 'delete';
    let action: Action = 'select';
    let payload: Row | null = null;
    let conflictCol = 'id';
    let selected = '*';
    const filters: Filter[] = [];
    let orExpr: string | null = null;
    let limitCount: number | null = null;

    const run = () => {
      if (action === 'select') {
        return {
          data: rows(table).filter((row) => matches(row, filters, orExpr)).slice(0, limitCount ?? undefined),
          error: null,
        };
      }
      if (action === 'insert') {
        const row = { ...(payload || {}) };
        rows(table).push(row);
        state.writes.push({ table, op: 'insert', payload: row });
        return { data: row, error: null };
      }
      if (action === 'update') {
        state.writes.push({ table, op: 'update', payload: payload || {}, filters: [...filters] });
        for (const row of rows(table)) {
          if (matches(row, filters, orExpr)) Object.assign(row, payload);
        }
        return { data: null, error: null };
      }
      if (action === 'delete') {
        const before = rows(table);
        const kept = before.filter((row) => !matches(row, filters, orExpr));
        state.tables.set(table, kept);
        state.writes.push({ table, op: 'delete', filters: [...filters] });
        return { data: null, error: null };
      }
      // upsert
      const row = { ...(payload || {}) };
      const list = rows(table);
      const existing = list.find((candidate) => candidate[conflictCol] === row[conflictCol]);
      if (existing) Object.assign(existing, row);
      else list.push(row);
      state.writes.push({ table, op: 'upsert', payload: row });
      return { data: row, error: null };
    };

    const query: Record<string, unknown> = {};
    query.select = vi.fn((cols?: string) => {
      if (typeof cols === 'string') selected = cols;
      return query;
    });
    query.eq = vi.fn((col: string, val: unknown) => {
      filters.push({ col, val });
      return query;
    });
    query.or = vi.fn((expr: string) => {
      orExpr = expr;
      return query;
    });
    query.limit = vi.fn((n: number) => {
      limitCount = n;
      return query;
    });
    query.order = vi.fn(async () => {
      const result = run();
      const data = Array.isArray(result.data) ? result.data : [];
      return { data, error: null };
    });
    query.maybeSingle = vi.fn(async () => {
      if (action === 'select') {
        const result = run();
        const data = Array.isArray(result.data) ? result.data[0] ?? null : result.data;
        if (data && selected && selected !== '*') {
          const projection = Object.fromEntries(
            selected.split(',').map((s) => s.trim()).filter(Boolean).map((c) => [c, data[c]])
          );
          return { data: projection, error: null };
        }
        return { data, error: null };
      }
      return { data: run().data, error: null };
    });
    query.single = vi.fn(async () => {
      const result = run();
      const data = Array.isArray(result.data) ? result.data[0] ?? null : result.data;
      return { data, error: null };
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
    query.delete = vi.fn(() => {
      action = 'delete';
      return query;
    });
    query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
      try {
        const result = run();
        const data = action === 'select' && Array.isArray(result.data) ? result.data : result.data;
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      } catch (err) {
        return Promise.reject(err).then(resolve, reject);
      }
    };
    return query;
  });

  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = String(init?.method || 'GET').toUpperCase();
    let body: unknown = null;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    state.fetches.push({ url, method, body });

    if (url.includes('/v1/admin/tenants/') && url.endsWith('/users')) {
      if (method === 'GET') {
        if (state.engineFailUsers) {
          return new Response(JSON.stringify({ detail: 'engine error' }), { status: 500 });
        }
        return new Response(
          JSON.stringify([{ userId: 'u-engine-1', externalId: 'member@example.com' }]),
          { status: 200 }
        );
      }
    }
    if (url.includes('/users/u-engine-1') && method === 'DELETE') {
      return new Response(JSON.stringify({ status: 'deactivated' }), { status: 200 });
    }
    if (url.endsWith('/api-keys') && method === 'GET') {
      return new Response(
        JSON.stringify([
          { keyId: 'key-old-1', role: 'admin' },
          { key_id: 'key-old-2', role: 'admin' },
        ]),
        { status: 200 }
      );
    }
    if (url.includes('/api-keys/key-old-') && method === 'DELETE') {
      return new Response(JSON.stringify({ status: 'revoked' }), { status: 200 });
    }
    if (url.endsWith('/api-keys') && method === 'POST') {
      return new Response(
        JSON.stringify({ apiKey: 'ret_live_rotated_h13_key', keyId: 'key-new-1' }),
        { status: 201 }
      );
    }
    return new Response(JSON.stringify({ detail: 'not found' }), { status: 404 });
  });

  const supabase = { from: fromFn };
  return { state, reset, fromFn, rows, fetchFn, supabase };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return mocks.supabase;
  },
}));

const SESSION_USERS: Record<string, { id: string; email: string }> = {
  owner_token: { id: 'user-owner', email: 'owner@example.com' },
  member_token: { id: 'user-member', email: 'member@example.com' },
};

function userFor(req: Request) {
  const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return SESSION_USERS[auth] || null;
}

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionUser: vi.fn(async (req: Request) => userFor(req)),
  getVerifiedSessionEmail: vi.fn(async (req: Request) => userFor(req)?.email ?? null),
}));

vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = { send: vi.fn(async () => ({ data: { id: 'email-1' }, error: null })) };
  },
}));

import { POST as postTenant } from '@/app/api/rag/tenant/route';
import { DELETE as deleteMember } from '@/app/api/rag/members/route';
import { POST as postInvite } from '@/app/api/rag/invite/route';

const TENANT_ID = '11111111-1111-1111-1111-111111111111';
const ENGINE_KEY = 'ret_live_existing_h13_key';
const ROTATED_KEY = 'ret_live_rotated_h13_key';
const ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');

const authHeaders = (token: string) => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});

function seedWorkspace(role: 'owner' | 'member' | 'admin', email: string, userId: string) {
  mocks.rows('rag_tenants').push({
    tenant_id: TENANT_ID,
    name: 'H13 Workspace',
    plan_tier: 'pro',
    api_key: '',
    api_key_hash: hashSecret(ENGINE_KEY),
    api_key_ciphertext: encryptSecret(ENGINE_KEY),
    is_active: true,
    created_at: new Date().toISOString(),
  });
  mocks.rows('rag_subscriptions').push({
    tenant_id: TENANT_ID,
    plan_tier: 'pro',
    is_active: true,
    razorpay_subscription_id: 'sub_h13',
    current_period_end: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  });
  mocks.rows('rag_tenant_members').push({
    id: role === 'owner' ? 'm-owner' : 'm-member',
    tenant_id: TENANT_ID,
    user_id: userId,
    email,
    role,
    created_at: new Date().toISOString(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset();
  vi.stubEnv('RAG_KEY_ENCRYPTION_KEY', ENCRYPTION_KEY);
  vi.stubEnv('RETRIEVER_ADMIN_KEY', 'h13-admin-key');
  vi.stubEnv('RETRIEVER_API_URL', 'https://rag.prateeq.in');
  vi.stubGlobal('fetch', mocks.fetchFn);
  delete process.env.RESEND_API_KEY;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('H13 RAG member key access and revocation', () => {
  it('returns raw apiKey to workspace owners only and omits it from non-owner POST /api/rag/tenant', async () => {
    seedWorkspace('member', 'member@example.com', 'user-member');

    const res = await postTenant(
      new Request('http://localhost/api/rag/tenant', {
        method: 'POST',
        headers: authHeaders('member_token'),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.role).toBe('member');
    expect(json.hasApiKey).toBe(true);
    expect(json.apiKey).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain(ENGINE_KEY);
    expect(mocks.fetchFn).not.toHaveBeenCalled();
    expect(mocks.state.writes).toHaveLength(0);
  });

  it('still returns the raw key to workspace owners', async () => {
    seedWorkspace('owner', 'owner@example.com', 'user-owner');

    const res = await postTenant(
      new Request('http://localhost/api/rag/tenant', {
        method: 'POST',
        headers: authHeaders('owner_token'),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.role).toBe('owner');
    expect(json.apiKey).toBe(ENGINE_KEY);
    expect(mocks.fetchFn).not.toHaveBeenCalled();
  });

  it('removing a member deactivates the engine user, revokes old keys, and persists a rotated key', async () => {
    seedWorkspace('owner', 'owner@example.com', 'user-owner');
    mocks.rows('rag_tenant_members').push({
      id: 'm-member',
      tenant_id: TENANT_ID,
      user_id: 'user-member',
      email: 'member@example.com',
      role: 'member',
      created_at: new Date().toISOString(),
    });

    const res = await deleteMember(
      new Request('http://localhost/api/rag/members', {
        method: 'DELETE',
        headers: authHeaders('owner_token'),
        body: JSON.stringify({ memberId: 'm-member' }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    const calls = mocks.state.fetches.map((call) => `${call.method} ${call.url}`);
    expect(calls).toContain(
      `GET https://rag.prateeq.in/v1/admin/tenants/${TENANT_ID}/users`
    );
    expect(calls).toContain(
      `DELETE https://rag.prateeq.in/v1/admin/tenants/${TENANT_ID}/users/u-engine-1`
    );
    expect(calls).toContain(
      `DELETE https://rag.prateeq.in/v1/admin/tenants/${TENANT_ID}/api-keys/key-old-1`
    );
    expect(calls).toContain(
      `DELETE https://rag.prateeq.in/v1/admin/tenants/${TENANT_ID}/api-keys/key-old-2`
    );
    const mintCall = mocks.state.fetches.find(
      (call) =>
        call.method === 'POST' &&
        call.url === `https://rag.prateeq.in/v1/admin/tenants/${TENANT_ID}/api-keys`
    );
    expect(mintCall).toBeTruthy();

    const tenantWrite = mocks.state.writes.find(
      (write) => write.table === 'rag_tenants' && write.op === 'upsert'
    );
    expect(tenantWrite?.payload?.api_key_hash).toBe(hashSecret(ROTATED_KEY));
    expect(decryptSecret(String(tenantWrite?.payload?.api_key_ciphertext))).toBe(ROTATED_KEY);
    const credWrite = mocks.state.writes.find(
      (write) => write.table === 'rag_tenant_credentials' && write.op === 'upsert'
    );
    expect(credWrite?.payload?.api_key_hash).toBe(hashSecret(ROTATED_KEY));
    expect(decryptSecret(String(credWrite?.payload?.api_key_ciphertext))).toBe(ROTATED_KEY);

    expect(
      mocks.rows('rag_tenant_members').some((member) => member.id === 'm-member')
    ).toBe(false);
    expect(
      mocks.state.writes.some(
        (write) =>
          write.table === 'rag_tenant_members' &&
          write.op === 'delete' &&
          (write.filters || []).some((filter) => filter.col === 'id' && filter.val === 'm-member')
      )
    ).toBe(true);
  });

  it('fails closed with 503 and does not delete the local member when engine revocation fails', async () => {
    seedWorkspace('owner', 'owner@example.com', 'user-owner');
    mocks.rows('rag_tenant_members').push({
      id: 'm-member',
      tenant_id: TENANT_ID,
      user_id: 'user-member',
      email: 'member@example.com',
      role: 'member',
      created_at: new Date().toISOString(),
    });
    mocks.state.engineFailUsers = true;

    const res = await deleteMember(
      new Request('http://localhost/api/rag/members', {
        method: 'DELETE',
        headers: authHeaders('owner_token'),
        body: JSON.stringify({ memberId: 'm-member' }),
      })
    );
    expect(res.status).toBe(503);
    expect(
      mocks.rows('rag_tenant_members').some((member) => member.id === 'm-member')
    ).toBe(true);
    expect(mocks.state.writes).toHaveLength(0);
  });

  it('rejects invites beyond the plan seat cap with 409 without recording a member', async () => {
    seedWorkspace('owner', 'owner@example.com', 'user-owner');
    for (const n of [1, 2, 3, 4]) {
      mocks.rows('rag_tenant_members').push({
        id: `m-extra-${n}`,
        tenant_id: TENANT_ID,
        user_id: `user-extra-${n}`,
        email: `extra${n}@example.com`,
        role: 'member',
        created_at: new Date().toISOString(),
      });
    }
    // 5 members exist (owner + 4) == starter seat cap; switch subscription to starter.
    mocks.rows('rag_subscriptions')[0].plan_tier = 'starter';

    const res = await postInvite(
      new Request('http://localhost/api/rag/invite', {
        method: 'POST',
        headers: authHeaders('owner_token'),
        body: JSON.stringify({
          email: 'sixth@example.com',
          role: 'member',
          tenantId: TENANT_ID,
        }),
      })
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toMatch(/seat/i);
    expect(mocks.rows('rag_tenant_members')).toHaveLength(5);
    expect(mocks.state.writes).toHaveLength(0);
  });
});
