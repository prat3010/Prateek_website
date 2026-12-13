import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  scopes: [] as Row[],
  clients: [] as Row[],
  deliverables: [] as Row[],
  deletedClientsCalls: 0,
}));

const authAdminMocks = vi.hoisted(() => ({
  createUser: vi.fn(),
  generateLink: vi.fn(),
}));

const emailMocks = vi.hoisted(() => ({
  sendClientScopeAllotmentNotification: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/data/supabase', () => {
  type Filter = (row: Row) => boolean;

  class FakeQuery {
    op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    filters: Filter[] = [];
    singleMode: 'single' | 'maybe' | null = null;
    payload: Row | null = null;

    constructor(public table: string) {}

    select() {
      return this;
    }

    insert(row: Row) {
      this.op = 'insert';
      this.payload = row;
      return this;
    }

    update(patch: Row) {
      this.op = 'update';
      this.payload = patch;
      return this;
    }

    delete() {
      this.op = 'delete';
      if (this.table === 'clients') {
        db.deletedClientsCalls += 1;
      }
      return this;
    }

    eq(col: string, value: unknown) {
      this.filters.push((row) => row[col] === value);
      return this;
    }

    maybeSingle() {
      this.singleMode = 'maybe';
      return this;
    }

    single() {
      this.singleMode = 'single';
      return this;
    }

    private rows(): Row[] {
      if (this.table === 'client_scopes') return db.scopes;
      if (this.table === 'clients') return db.clients;
      if (this.table === 'project_deliverables') return db.deliverables;
      return [];
    }

    private matching(): Row[] {
      let rows = [...this.rows()];
      this.filters.forEach((f) => {
        rows = rows.filter(f);
      });
      return rows;
    }

    private execute() {
      if (this.op === 'insert' && this.payload) {
        const row: Row = {
          id: `${this.table}-${this.rows().length + 1}`,
          ...this.payload,
        };
        this.rows().push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'update' && this.payload) {
        const matches = this.matching();
        matches.forEach((row) => Object.assign(row, this.payload));
        return {
          data: this.singleMode ? (matches[0] ? { ...matches[0] } : null) : matches.map((m) => ({ ...m })),
          error: null,
        };
      }

      const matches = this.matching();
      if (this.singleMode) {
        return { data: matches[0] ? { ...matches[0] } : null, error: null };
      }
      return { data: matches.map((m) => ({ ...m })), error: null };
    }

    then<TResult1 = unknown, TResult2 = never>(
      onfulfilled?: ((value: { data: unknown; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
    }
  }

  return {
    get supabase() {
      return {
        from: (table: string) => new FakeQuery(table),
        auth: {
          admin: authAdminMocks,
        },
      };
    },
  };
});

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const auth = req.headers.get('authorization') || '';
    if (auth === 'Bearer admin-token') return 'prateeqsharma@gmail.com';
    if (auth === 'Bearer client-token') return 'client@example.com';
    return null;
  }),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendClientScopeAllotmentNotification: (params: unknown) =>
    emailMocks.sendClientScopeAllotmentNotification(params),
}));

import { POST } from '@/app/api/admin/allot-scope/route';

describe('POST /api/admin/allot-scope', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.scopes = [
      {
        id: 'scope-1',
        scope_code: 'SCOPE-ALLOT-1',
        client_id: 'client-old',
        client_email: 'old@example.com',
        company_name: 'Acme Founders',
        base_engine: 'Full-Stack SaaS MVP Core',
        total_cost_inr: 150000,
        total_cost_usd: 1800,
        currency: 'INR',
        valid_until: null,
        signed_at: null,
        sow_hash: '',
        deposit_paid: false,
        beta_paid: false,
        balance_paid: false,
      },
    ];
    db.clients = [
      {
        id: 'client-old',
        email: 'old@example.com',
        company_name: 'Old Co',
      },
    ];
    db.deliverables = [
      {
        scope_id: 'scope-1',
        staging_url: 'https://staging.acme.dev',
        production_url: '',
      },
    ];
    db.deletedClientsCalls = 0;

    authAdminMocks.createUser.mockResolvedValue({
      data: { user: { id: 'auth-u-1', email: 'newfounder@acme.com' } },
      error: null,
    });
    authAdminMocks.generateLink.mockResolvedValue({
      data: {
        properties: {
          hashed_token: 'hashed-magic-tok-123',
          action_link: 'https://supabase.co/auth/v1/verify?token=raw',
        },
      },
      error: null,
    });
  });

  it('rejects unauthenticated (401) and non-admin (403) callers', async () => {
    const unauth = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopeCode: 'SCOPE-ALLOT-1', targetEmail: 'new@acme.com' }),
      })
    );
    expect(unauth.status).toBe(401);

    const nonAdmin = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer client-token',
        },
        body: JSON.stringify({ scopeCode: 'SCOPE-ALLOT-1', targetEmail: 'new@acme.com' }),
      })
    );
    expect(nonAdmin.status).toBe(403);
  });

  it('validates targetEmail format and returns 404 for unknown scope', async () => {
    const badEmail = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ scopeCode: 'SCOPE-ALLOT-1', targetEmail: 'not-an-email' }),
      })
    );
    expect(badEmail.status).toBe(400);

    const missing = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ scopeCode: 'SCOPE-404', targetEmail: 'ok@acme.com' }),
      })
    );
    expect(missing.status).toBe(404);
  });

  it('rejects allotment (409) when scope is signed or has any paid milestone', async () => {
    db.scopes[0].signed_at = '2026-12-10T00:00:00Z';
    const signedRes = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ scopeCode: 'SCOPE-ALLOT-1', targetEmail: 'new@acme.com' }),
      })
    );
    expect(signedRes.status).toBe(409);

    db.scopes[0].signed_at = null;
    db.scopes[0].deposit_paid = true;
    const paidRes = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ scopeCode: 'SCOPE-ALLOT-1', targetEmail: 'new@acme.com' }),
      })
    );
    expect(paidRes.status).toBe(409);
  });

  it('rebinds client_id, preserves old clients row, provisions user, and emails scanner-safe /auth/confirm link', async () => {
    const res = await POST(
      new Request('https://www.prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-ALLOT-1',
          targetEmail: '  NewFounder@Acme.com ',
          validUntil: '2027-01-15',
          sendInvite: true,
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.targetEmail).toBe('newfounder@acme.com');
    expect(json.inviteSent).toBe(true);

    // Ownership rebind without deleting the prior `clients` row
    expect(db.deletedClientsCalls).toBe(0);
    expect(db.clients).toHaveLength(2);
    const newClientRow = db.clients.find((c) => c.email === 'newfounder@acme.com');
    expect(newClientRow).toBeDefined();
    expect(db.scopes[0].client_email).toBe('newfounder@acme.com');
    expect(db.scopes[0].client_id).toBe(newClientRow?.id);
    expect(db.scopes[0].valid_until).toBe('2027-01-15');

    // Provisioning & scanner-safe /auth/confirm invite link
    expect(authAdminMocks.createUser).toHaveBeenCalledWith({
      email: 'newfounder@acme.com',
      email_confirm: true,
    });
    expect(authAdminMocks.generateLink).toHaveBeenCalledWith({
      type: 'magiclink',
      email: 'newfounder@acme.com',
      options: {
        redirectTo: 'https://prateeq.in/dashboard?setup_password=1',
      },
    });
    expect(emailMocks.sendClientScopeAllotmentNotification).toHaveBeenCalledTimes(1);
    const emailArg = emailMocks.sendClientScopeAllotmentNotification.mock.calls[0][0] as {
      inviteUrl: string;
      stagingUrl?: string;
    };
    expect(emailArg.inviteUrl).toBe(
      'https://prateeq.in/auth/confirm?token_hash=hashed-magic-tok-123&type=magiclink&next=%2Fdashboard%3Fsetup_password%3D1'
    );
    expect(emailArg.inviteUrl).not.toContain('/auth/callback');
    expect(emailArg.stagingUrl).toBe('https://staging.acme.dev');
  });

  it('treats already-registered createUser error as benign no-op and supports sendInvite: false', async () => {
    authAdminMocks.createUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'A user with this email address has already been registered', status: 422 },
    });

    const res1 = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-ALLOT-1',
          targetEmail: 'existing@acme.com',
          sendInvite: true,
        }),
      })
    );
    expect(res1.status).toBe(200);
    expect(authAdminMocks.generateLink).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    const res2 = await POST(
      new Request('https://prateeq.in/api/admin/allot-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-ALLOT-1',
          targetEmail: 'existing@acme.com',
          sendInvite: false,
        }),
      })
    );
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.inviteSent).toBe(false);
    expect(authAdminMocks.createUser).not.toHaveBeenCalled();
    expect(authAdminMocks.generateLink).not.toHaveBeenCalled();
    expect(emailMocks.sendClientScopeAllotmentNotification).not.toHaveBeenCalled();
  });
});
