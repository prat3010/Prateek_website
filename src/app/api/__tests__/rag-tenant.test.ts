import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';

const mocks = vi.hoisted(() => {
  type Row = Record<string, unknown>;

  const state = {
    unauthorized: false,
    member: null as Row | null,
    tenant: null as Row | null,
    subscription: null as Row | null,
    credentials: null as Row | null,
    tenantInsertError: null as { code?: string; message?: string } | null,
    memberInsertError: null as { code?: string; message?: string } | null,
  };

  const writes: Array<{ table: string; op: string; payload?: Row }> = [];

  const readRow = (table: string): Row | null => {
    if (table === 'rag_tenant_members') return state.member;
    if (table === 'rag_tenants') return state.tenant;
    if (table === 'rag_subscriptions') return state.subscription;
    if (table === 'rag_tenant_credentials') return state.credentials;
    return null;
  };

  const makeSelectQuery = (table: string) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    query.select = vi.fn(() => query);
    query.eq = vi.fn(() => query);
    query.or = vi.fn(() => query);
    query.limit = vi.fn(() => query);
    query.maybeSingle = vi.fn(async () => ({ data: readRow(table), error: null }));
    return query;
  };

  const insertFn = vi.fn((table: string, payload: Row) => {
    writes.push({ table, op: 'insert', payload });
    const error =
      table === 'rag_tenants'
        ? state.tenantInsertError
        : table === 'rag_tenant_members'
          ? state.memberInsertError
          : null;
    return {
      select: () => ({ maybeSingle: async () => ({ data: error ? null : payload, error }) }),
      then: (resolve: (value: { data: null; error: typeof error }) => unknown) =>
        Promise.resolve({ data: null, error }).then(resolve),
    };
  });

  interface UpdateChain {
    eq: ReturnType<typeof vi.fn>;
    then: (resolve: (value: { data: null; error: null }) => unknown) => Promise<unknown>;
  }

  const fromFn = vi.fn((table: string) => ({
    select: vi.fn(() => makeSelectQuery(table)),
    insert: vi.fn((payload: Row) => insertFn(table, payload)),
    upsert: vi.fn((payload: Row) => {
      writes.push({ table, op: 'upsert', payload });
      return Promise.resolve({ data: null, error: null });
    }),
    update: vi.fn((payload: Row) => {
      writes.push({ table, op: 'update', payload });
      const chain: UpdateChain = {
        eq: vi.fn(() => chain),
        then: (resolve) => Promise.resolve({ data: null, error: null }).then(resolve),
      };
      return chain;
    }),
  }));

  const fetchMock = vi.fn();

  return { state, writes, fromFn, fetchMock };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: mocks.fromFn,
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionUser: vi.fn(async () => {
    if (mocks.state.unauthorized) return null;
    return { id: 'user-uuid-1', email: 'testuser@example.com' };
  }),
}));

import { GET, POST } from '@/app/api/rag/tenant/route';
import { decryptSecret, encryptSecret, hashSecret } from '@/lib/secretBox';

const ENCRYPTION_KEY = Buffer.alloc(32, 5).toString('base64');
const originalEnv = {
  retrieverAdminKey: process.env.RETRIEVER_ADMIN_KEY,
  encryptionKey: process.env.RAG_KEY_ENCRYPTION_KEY,
};
const ENGINE_KEY = 'ret_live_engine_issued_key';

function engineTenantResponse(payload: Record<string, unknown> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.writes.length = 0;
  mocks.state.unauthorized = false;
  mocks.state.member = null;
  mocks.state.tenant = null;
  mocks.state.subscription = null;
  mocks.state.credentials = null;
  mocks.state.tenantInsertError = null;
  mocks.state.memberInsertError = null;
  process.env.RETRIEVER_ADMIN_KEY = 'test-admin-key';
  process.env.RAG_KEY_ENCRYPTION_KEY = ENCRYPTION_KEY;
  vi.stubGlobal('fetch', mocks.fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  if (originalEnv.retrieverAdminKey === undefined) {
    delete process.env.RETRIEVER_ADMIN_KEY;
  } else {
    process.env.RETRIEVER_ADMIN_KEY = originalEnv.retrieverAdminKey;
  }
  if (originalEnv.encryptionKey === undefined) {
    delete process.env.RAG_KEY_ENCRYPTION_KEY;
  } else {
    process.env.RAG_KEY_ENCRYPTION_KEY = originalEnv.encryptionKey;
  }
});

describe('GET /api/rag/tenant', () => {
  it('returns 401 without a valid session', async () => {
    mocks.state.unauthorized = true;
    const res = await GET(new Request('http://localhost/api/rag/tenant'));
    expect(res.status).toBe(401);
    expect(mocks.writes).toHaveLength(0);
  });

  it('returns tenant metadata without writing or exposing the raw key', async () => {
    mocks.state.member = {
      tenant_id: 'tn-existing-123',
      role: 'owner',
      email: 'testuser@example.com',
      user_id: 'user-uuid-1',
    };
    mocks.state.tenant = {
      tenant_id: 'tn-existing-123',
      name: 'Test Corp Workspace',
      plan_tier: 'pro',
      is_active: true,
      created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      api_key_hash: hashSecret(ENGINE_KEY),
      api_key_ciphertext: encryptSecret(ENGINE_KEY),
    };
    mocks.state.subscription = {
      tenant_id: 'tn-existing-123',
      plan_tier: 'pro',
      is_active: true,
    };

    const res = await GET(new Request('http://localhost/api/rag/tenant'));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.tenantId).toBe('tn-existing-123');
    expect(json.planTier).toBe('pro');
    expect(json.role).toBe('owner');
    expect(json.isPaidSubscription).toBe(true);
    expect(json.hasApiKey).toBe(true);
    expect(json.apiKey).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('ret_live_');
    expect(mocks.writes).toHaveLength(0);
    expect(mocks.fetchMock).not.toHaveBeenCalled();
  });

  it('returns 404 for an account without a workspace and performs no writes', async () => {
    const res = await GET(new Request('http://localhost/api/rag/tenant'));
    expect(res.status).toBe(404);
    expect(mocks.writes).toHaveLength(0);
    expect(mocks.fetchMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/rag/tenant', () => {
  it('returns 503 and writes nothing when the engine is unreachable', async () => {
    mocks.fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(503);

    const json = await res.json();
    expect(json.error).toContain('Retriever engine');
    expect(mocks.writes).toHaveLength(0);
  });

  it('returns 503 with the upstream status and writes nothing when the engine rejects provisioning', async () => {
    mocks.fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => ({}) });

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(503);

    const json = await res.json();
    expect(json.upstreamStatus).toBe(502);
    expect(mocks.writes).toHaveLength(0);
  });

  it('returns 503 and writes nothing when an existing member has no stored key and the engine is down', async () => {
    mocks.state.member = {
      tenant_id: 'tn-existing-123',
      role: 'owner',
      email: 'testuser@example.com',
      user_id: 'user-uuid-1',
    };
    mocks.state.tenant = {
      tenant_id: 'tn-existing-123',
      name: 'Existing Workspace',
      plan_tier: 'starter',
      is_active: true,
      created_at: new Date().toISOString(),
    };
    mocks.fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(503);
    expect(mocks.writes).toHaveLength(0);
  });

  it('provisions a workspace and stores only hash + ciphertext', async () => {
    mocks.fetchMock.mockResolvedValue(
      engineTenantResponse({ tenantId: 'tn-new-1', raw_api_key: ENGINE_KEY })
    );

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.tenantId).toBe('tn-new-1');
    expect(json.apiKey).toBe(ENGINE_KEY);
    expect(json.hasApiKey).toBe(true);

    const tenantWrite = mocks.writes.find(
      (write) => write.table === 'rag_tenants' && write.op === 'insert'
    );
    expect(tenantWrite?.payload?.api_key).toBeUndefined();
    expect(tenantWrite?.payload?.api_key_hash).toBe(hashSecret(ENGINE_KEY));
    expect(decryptSecret(String(tenantWrite?.payload?.api_key_ciphertext))).toBe(ENGINE_KEY);

    const credentialWrite = mocks.writes.find(
      (write) => write.table === 'rag_tenant_credentials' && write.op === 'upsert'
    );
    expect(credentialWrite?.payload?.api_key).toBeUndefined();
    expect(credentialWrite?.payload?.api_key_hash).toBe(hashSecret(ENGINE_KEY));
    expect(decryptSecret(String(credentialWrite?.payload?.api_key_ciphertext))).toBe(ENGINE_KEY);

    expect(mocks.writes.map((write) => write.table)).toEqual([
      'rag_tenants',
      'rag_tenant_credentials',
      'rag_tenant_members',
      'rag_subscriptions',
    ]);
  });

  it('treats duplicate membership (23505) as success on retry', async () => {
    mocks.fetchMock.mockResolvedValue(
      engineTenantResponse({ tenantId: 'tn-new-1', raw_api_key: ENGINE_KEY })
    );
    mocks.state.tenantInsertError = { code: '23505', message: 'duplicate tenant' };
    mocks.state.memberInsertError = { code: '23505', message: 'duplicate membership' };

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.tenantId).toBe('tn-new-1');
    expect(json.apiKey).toBe(ENGINE_KEY);
  });

  it('is idempotent for an existing workspace and reuses the encrypted key', async () => {
    mocks.state.member = {
      tenant_id: 'tn-existing-123',
      role: 'owner',
      email: 'testuser@example.com',
      user_id: 'user-uuid-1',
    };
    mocks.state.tenant = {
      tenant_id: 'tn-existing-123',
      name: 'Existing Workspace',
      plan_tier: 'starter',
      is_active: true,
      created_at: new Date().toISOString(),
      api_key_hash: hashSecret(ENGINE_KEY),
      api_key_ciphertext: encryptSecret(ENGINE_KEY),
    };
    mocks.state.subscription = {
      tenant_id: 'tn-existing-123',
      plan_tier: 'starter',
      is_active: true,
    };

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.tenantId).toBe('tn-existing-123');
    expect(json.apiKey).toBe(ENGINE_KEY);
    expect(mocks.fetchMock).not.toHaveBeenCalled();
    expect(mocks.writes).toHaveLength(0);
  });

  it('rotates a stored workspace key before the engine key expiry window', async () => {
    const rotatedKey = 'ret_live_rotated_key';
    mocks.state.member = {
      tenant_id: 'tn-existing-123',
      role: 'owner',
      email: 'testuser@example.com',
      user_id: 'user-uuid-1',
    };
    mocks.state.tenant = {
      tenant_id: 'tn-existing-123',
      name: 'Existing Workspace',
      plan_tier: 'pro',
      is_active: true,
      created_at: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString(),
      updated_at: new Date(Date.now() - 61 * 24 * 60 * 60 * 1000).toISOString(),
      api_key_hash: hashSecret(ENGINE_KEY),
      api_key_ciphertext: encryptSecret(ENGINE_KEY),
    };
    mocks.state.subscription = {
      tenant_id: 'tn-existing-123',
      plan_tier: 'pro',
      is_active: true,
      razorpay_subscription_id: 'sub_123',
    };
    mocks.fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      if (url.endsWith('/api-keys') && method === 'GET') {
        return { ok: true, status: 200, json: async () => [{ keyId: 'key-old-1' }] };
      }
      if (url.includes('/api-keys/') && method === 'DELETE') {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      if (url.endsWith('/api-keys') && method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ apiKey: rotatedKey }) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });

    const res = await POST(new Request('http://localhost/api/rag/tenant', { method: 'POST' }));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.apiKey).toBe(rotatedKey);
    expect(mocks.fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api-keys/key-old-1'),
      expect.objectContaining({ method: 'DELETE' })
    );

    const credentialWrite = mocks.writes.find(
      (write) => write.table === 'rag_tenant_credentials' && write.op === 'upsert'
    );
    expect(credentialWrite?.payload?.api_key_hash).toBe(hashSecret(rotatedKey));
    expect(decryptSecret(String(credentialWrite?.payload?.api_key_ciphertext))).toBe(rotatedKey);
  });
});
