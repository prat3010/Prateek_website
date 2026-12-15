import { describe, it, expect, vi, beforeEach } from 'vitest';

const dbState = vi.hoisted(() => ({
  scopes: [] as Array<Record<string, unknown>>,
  collaborators: [] as Array<Record<string, unknown>>,
}));

const authState = vi.hoisted(() => ({
  email: 'owner@acme.io' as string | null,
}));

const inviteNotifyMock = vi.hoisted(() => vi.fn(async () => true));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => authState.email),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendCollaboratorInviteNotification: inviteNotifyMock,
}));

vi.mock('@/data/supabase', () => {
  class FakeQuery {
    table: string;
    op: 'select' | 'upsert' | 'delete' = 'select';
    filters: Array<(r: Record<string, unknown>) => boolean> = [];
    upsertPayload: Record<string, unknown> | null = null;

    constructor(table: string) {
      this.table = table;
    }

    select() {
      return this;
    }

    eq(col: string, val: unknown) {
      this.filters.push((r) => r[col] === val);
      return this;
    }

    order() {
      return this;
    }

    upsert(row: Record<string, unknown>) {
      this.op = 'upsert';
      this.upsertPayload = row;
      return this;
    }

    delete() {
      this.op = 'delete';
      return this;
    }

    private rows() {
      return this.table === 'client_scopes' ? dbState.scopes : dbState.collaborators;
    }

    maybeSingle() {
      const match = this.rows().find((r) => this.filters.every((f) => f(r))) || null;
      return Promise.resolve({ data: match, error: null });
    }

    single() {
      if (this.op === 'upsert' && this.upsertPayload) {
        const existingIdx = dbState.collaborators.findIndex(
          (c) =>
            c.scope_id === this.upsertPayload?.scope_id &&
            c.email === this.upsertPayload?.email
        );
        const row = {
          id: existingIdx >= 0 ? dbState.collaborators[existingIdx].id : `collab-${dbState.collaborators.length + 1}`,
          created_at: '2026-12-15T00:00:00.000Z',
          ...this.upsertPayload,
        };
        if (existingIdx >= 0) dbState.collaborators[existingIdx] = row;
        else dbState.collaborators.push(row);
        return Promise.resolve({ data: row, error: null });
      }
      const match = this.rows().find((r) => this.filters.every((f) => f(r))) || null;
      return Promise.resolve({ data: match, error: null });
    }

    then<TResult1 = unknown, TResult2 = never>(
      onfulfilled?: ((value: { data: unknown; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      if (this.op === 'delete') {
        dbState.collaborators = dbState.collaborators.filter(
          (r) => !this.filters.every((f) => f(r))
        );
        return Promise.resolve({ data: null, error: null }).then(onfulfilled, onrejected);
      }
      const matched = this.rows().filter((r) => this.filters.every((f) => f(r)));
      return Promise.resolve({ data: matched, error: null }).then(onfulfilled, onrejected);
    }
  }

  return {
    supabase: {
      from: (table: string) => new FakeQuery(table),
    },
  };
});

import { GET, POST, DELETE } from '@/app/api/client/collaborators/route';

describe('/api/client/collaborators', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.email = 'owner@acme.io';
    dbState.scopes = [
      {
        id: 'scope-1',
        scope_code: 'SC-1',
        company_name: 'Acme',
        client_email: 'owner@acme.io',
      },
    ];
    dbState.collaborators = [];
  });

  it('allows scope owner to invite, list, and revoke a collaborator seat', async () => {
    const postRes = await POST(
      new Request('http://localhost/api/client/collaborators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-1', email: 'cfo@acme.io', role: 'finance' }),
      })
    );
    expect(postRes.status).toBe(201);
    const postJson = await postRes.json();
    expect(postJson.collaborator.email).toBe('cfo@acme.io');
    expect(postJson.collaborator.role).toBe('finance');
    expect(inviteNotifyMock).toHaveBeenCalledTimes(1);

    // Invited collaborator can list seats
    authState.email = 'cfo@acme.io';
    const getRes = await GET(
      new Request('http://localhost/api/client/collaborators?scopeCode=SC-1', {
        headers: { Authorization: 'Bearer tok' },
      })
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.collaborators).toHaveLength(1);
    expect(getJson.viewerRole).toBe('finance');

    // Invited collaborator cannot invite or revoke others
    const forbiddenPost = await POST(
      new Request('http://localhost/api/client/collaborators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-1', email: 'other@acme.io', role: 'viewer' }),
      })
    );
    expect(forbiddenPost.status).toBe(403);

    // Owner can revoke
    authState.email = 'owner@acme.io';
    const delRes = await DELETE(
      new Request(
        `http://localhost/api/client/collaborators?scopeCode=SC-1&collaboratorId=${postJson.collaborator.id}`,
        { method: 'DELETE', headers: { Authorization: 'Bearer tok' } }
      )
    );
    expect(delRes.status).toBe(200);
    expect(dbState.collaborators).toHaveLength(0);
  });

  it('rejects inviting the primary scope owner or invalid role', async () => {
    const ownerRes = await POST(
      new Request('http://localhost/api/client/collaborators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-1', email: 'owner@acme.io', role: 'viewer' }),
      })
    );
    expect(ownerRes.status).toBe(400);

    const roleRes = await POST(
      new Request('http://localhost/api/client/collaborators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-1', email: 'cto@acme.io', role: 'superadmin' }),
      })
    );
    expect(roleRes.status).toBe(400);
  });
});
