import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  const state: { scopes: Row[]; messages: Row[]; preferences: Row[]; files: Row[] } = {
    scopes: [],
    messages: [],
    preferences: [],
    files: [],
  };
  return state;
});

const notifyMock = vi.hoisted(() => vi.fn(async () => true));

vi.mock('@/lib/emailNotification', () => ({
  sendProjectMessageNotification: notifyMock,
}));

vi.mock('@/data/supabase', () => {
  type Filter = (row: Row) => boolean;

  class FakeQuery {
    table: 'client_scopes' | 'project_messages' | 'notification_preferences' | 'project_files';
    op: 'select' | 'insert' | 'update' = 'select';
    filters: Filter[] = [];
    orders: Array<{ col: string; ascending: boolean }> = [];
    limitCount: number | null = null;
    singleMode: 'single' | 'maybe' | null = null;
    insertRow: Row | null = null;
    patch: Row | null = null;

    constructor(table: 'client_scopes' | 'project_messages' | 'notification_preferences' | 'project_files') {
      this.table = table;
    }

    select() {
      return this;
    }

    eq(col: string, value: unknown) {
      this.filters.push((row) => row[col] === value);
      return this;
    }

    neq(col: string, value: unknown) {
      this.filters.push((row) => row[col] !== value);
      return this;
    }

    is(col: string, value: unknown) {
      this.filters.push((row) => (row[col] ?? null) === value);
      return this;
    }

    in(col: string, values: unknown[]) {
      const allowed = new Set(values);
      this.filters.push((row) => allowed.has(row[col]));
      return this;
    }

    order(col: string, options?: { ascending?: boolean }) {
      this.orders.push({ col, ascending: options?.ascending !== false });
      return this;
    }

    limit(count: number) {
      this.limitCount = count;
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

    insert(row: Row) {
      this.op = 'insert';
      this.insertRow = row;
      return this;
    }

    update(patch: Row) {
      this.op = 'update';
      this.patch = patch;
      return this;
    }

    private rows(): Row[] {
      if (this.table === 'client_scopes') return db.scopes;
      if (this.table === 'notification_preferences') return db.preferences;
      if (this.table === 'project_files') return db.files;
      return db.messages;
    }

    private matching(): Row[] {
      let rows = [...this.rows()];
      this.filters.forEach((filter) => {
        rows = rows.filter(filter);
      });
      this.orders.forEach(({ col, ascending }) => {
        rows.sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      });
      if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
      return rows;
    }

    private execute() {
      if (this.op === 'insert' && this.insertRow) {
        const row: Row = {
          id: `message-${db.messages.length + 1}`,
          read_at: null,
          created_at: new Date(Date.UTC(2026, 11, 5, 12, 0, db.messages.length)).toISOString(),
          ...this.insertRow,
        };
        this.rows().push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'update' && this.patch) {
        const rows = this.matching();
        rows.forEach((row) => Object.assign(row, this.patch));
        return { data: rows.map((row) => ({ id: row.id })), error: null };
      }

      const rows = this.matching();
      if (this.singleMode) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }

    then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
      try {
        resolve(this.execute());
      } catch (err) {
        reject?.(err);
      }
    }
  }

  return {
    get supabase() {
      return {
        from: (table: 'client_scopes' | 'project_messages') => new FakeQuery(table),
      };
    },
  };
});

const sessionEmail = vi.hoisted(() => ({ value: null as string | null }));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const header = req.headers.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return null;
    return sessionEmail.value;
  }),
}));

import { GET, POST, PATCH } from '@/app/api/messages/route';

const CLIENT = 'client@example.com';
const OTHER = 'other@example.com';
const ADMIN = 'prateeqsharma@gmail.com';

function authedRequest(url: string, init?: RequestInit) {
  return new Request(url, {
    ...init,
    headers: {
      Authorization: 'Bearer token',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });
}

function asEmail(email: string) {
  sessionEmail.value = email;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionEmail.value = null;
  db.scopes = [
    {
      id: 'scope-1',
      scope_code: 'SCOPE-1',
      company_name: 'Acme',
      client_email: CLIENT,
      created_at: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'scope-2',
      scope_code: 'SCOPE-2',
      company_name: 'Other Co',
      client_email: OTHER,
      created_at: '2026-12-02T00:00:00.000Z',
    },
  ];
  db.messages = [
    {
      id: 'm-1',
      scope_id: 'scope-1',
      sender_role: 'client',
      sender_email: CLIENT,
      body: 'First question',
      read_at: null,
      created_at: '2026-12-03T00:00:00.000Z',
    },
    {
      id: 'm-2',
      scope_id: 'scope-2',
      sender_role: 'client',
      sender_email: OTHER,
      body: 'Private question',
      read_at: null,
      created_at: '2026-12-04T00:00:00.000Z',
    },
  ];
  db.preferences = [];
});

describe('GET /api/messages', () => {
  it('returns 401 without a valid session', async () => {
    const res = await GET(new Request('http://localhost/api/messages?scopeCode=SCOPE-1'));
    expect(res.status).toBe(401);
  });

  it('returns only the verified client thread', async () => {
    asEmail(CLIENT);
    const res = await GET(authedRequest('http://localhost/api/messages?scopeCode=SCOPE-1'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.role).toBe('client');
    expect(json.messages).toHaveLength(1);
    expect(json.messages[0].body).toBe('First question');
  });

  it('forbids reading another client scope', async () => {
    asEmail(CLIENT);
    const res = await GET(authedRequest('http://localhost/api/messages?scopeCode=SCOPE-2'));
    expect(res.status).toBe(403);
  });

  it('forbids the admin summary endpoint for non-admins', async () => {
    asEmail(CLIENT);
    const res = await GET(authedRequest('http://localhost/api/messages?all=true'));
    expect(res.status).toBe(403);
  });

  it('returns thread summaries with unread counts for admins', async () => {
    asEmail(ADMIN);
    const res = await GET(authedRequest('http://localhost/api/messages?all=true'));
    expect(res.status).toBe(200);
    const json = await res.json();
    const acme = json.threads.find((t: { scopeCode: string }) => t.scopeCode === 'SCOPE-1');
    expect(acme.companyName).toBe('Acme');
    expect(acme.unreadCount).toBe(1);
  });
});

describe('POST /api/messages', () => {
  it('inserts a client message with the verified email and role', async () => {
    asEmail(CLIENT);
    const res = await POST(
      authedRequest('http://localhost/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          scopeCode: 'SCOPE-1',
          body: 'Hello there',
          sender_role: 'admin',
          sender_email: 'forged@example.com',
        }),
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.message.sender_role).toBe('client');
    expect(json.message.sender_email).toBe(CLIENT);
    expect(json.message.body).toBe('Hello there');
  });

  it('rejects empty and oversized messages', async () => {
    asEmail(CLIENT);
    const empty = await POST(
      authedRequest('http://localhost/api/messages', {
        method: 'POST',
        body: JSON.stringify({ scopeCode: 'SCOPE-1', body: '   ' }),
      })
    );
    expect(empty.status).toBe(400);

    const oversized = await POST(
      authedRequest('http://localhost/api/messages', {
        method: 'POST',
        body: JSON.stringify({ scopeCode: 'SCOPE-1', body: 'x'.repeat(4001) }),
      })
    );
    expect(oversized.status).toBe(400);
  });

  it('forbids posting to another client scope', async () => {
    asEmail(CLIENT);
    const res = await POST(
      authedRequest('http://localhost/api/messages', {
        method: 'POST',
        body: JSON.stringify({ scopeCode: 'SCOPE-2', body: 'Sneaky' }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('lets admins reply as admin on any scope', async () => {
    asEmail(ADMIN);
    const res = await POST(
      authedRequest('http://localhost/api/messages', {
        method: 'POST',
        body: JSON.stringify({ scopeCode: 'SCOPE-2', body: 'Admin reply' }),
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.message.sender_role).toBe('admin');
    expect(notifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ recipientRole: 'client', scopeCode: 'SCOPE-2' })
    );
  });

  it('suppresses the client email when message_email is disabled', async () => {
    asEmail(ADMIN);
    db.preferences = [
      {
        client_email: OTHER,
        message_email: false,
        milestone_email: true,
        digest_email: true,
      },
    ];

    const res = await POST(
      authedRequest('http://localhost/api/messages', {
        method: 'POST',
        body: JSON.stringify({ scopeCode: 'SCOPE-2', body: 'Admin reply' }),
      })
    );

    expect(res.status).toBe(201);
    expect(notifyMock).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/messages', () => {
  it('marks only the other party messages as read', async () => {
    asEmail(CLIENT);
    db.messages.push({
      id: 'm-3',
      scope_id: 'scope-1',
      sender_role: 'admin',
      sender_email: ADMIN,
      body: 'Reply',
      read_at: null,
      created_at: '2026-12-05T00:00:00.000Z',
    });

    const res = await PATCH(
      authedRequest('http://localhost/api/messages', {
        method: 'PATCH',
        body: JSON.stringify({ scopeCode: 'SCOPE-1' }),
      })
    );
    expect(res.status).toBe(200);

    const own = db.messages.find((row) => row.id === 'm-1');
    const admin = db.messages.find((row) => row.id === 'm-3');
    expect(own?.read_at).toBeNull();
    expect(admin?.read_at).not.toBeNull();
  });

  it('includes fileCount and sorts file-only scopes ahead of empty scopes in admin threads', async () => {
    asEmail(ADMIN);
    db.messages = [];
    db.files = [
      {
        id: 'f-1',
        scope_id: 'scope-2',
        uploaded_by_role: 'client',
        created_at: '2026-12-08T10:00:00.000Z',
      },
    ];

    const res = await GET(authedRequest('http://localhost/api/messages?all=true'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.threads[0].scopeCode).toBe('SCOPE-2');
    expect(json.threads[0].fileCount).toBe(1);
    expect(json.threads[0].clientFileCount).toBe(1);
    expect(json.threads[1].fileCount).toBe(0);
  });

  it('returns client-scoped unread admin message count via GET /api/messages?unread=true', async () => {
    asEmail(CLIENT);
    db.messages = [
      {
        id: 'm-admin-unread',
        scope_id: 'scope-1',
        sender_role: 'admin',
        sender_email: ADMIN,
        body: 'Staging build is ready',
        read_at: null,
        created_at: '2026-12-05T00:00:00.000Z',
      },
      {
        id: 'm-admin-read',
        scope_id: 'scope-1',
        sender_role: 'admin',
        sender_email: ADMIN,
        body: 'Welcome',
        read_at: '2026-12-04T00:00:00.000Z',
        created_at: '2026-12-04T00:00:00.000Z',
      },
      {
        id: 'm-other-client',
        scope_id: 'scope-2',
        sender_role: 'admin',
        sender_email: ADMIN,
        body: 'Other tenant',
        read_at: null,
        created_at: '2026-12-05T00:00:00.000Z',
      },
    ];

    const res = await GET(authedRequest('http://localhost/api/messages?unread=true'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.unreadCount).toBe(1);
    expect(json.byScope).toEqual({ 'SCOPE-1': 1 });
  });
});
