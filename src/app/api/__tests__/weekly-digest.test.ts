import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  scopes: [] as Row[],
  events: [] as Row[],
  preferences: [] as Row[],
  logs: [] as Row[],
}));

const emailMock = vi.hoisted(() => ({
  calls: [] as Array<Record<string, unknown>>,
  shouldFail: false,
}));

vi.mock('@/data/supabase', () => {
  class FakeQuery {
    filters: Array<(row: Row) => boolean> = [];
    orders: Array<{ col: string; ascending: boolean }> = [];
    isInsert = false;

    constructor(public table: string) {}

    select() {
      return this;
    }

    neq(col: string, value: unknown) {
      this.filters.push((row) => row[col] !== value);
      return this;
    }

    in(col: string, values: unknown[]) {
      const set = new Set(values);
      this.filters.push((row) => set.has(row[col]));
      return this;
    }

    gte(col: string, value: string) {
      this.filters.push((row) => String(row[col] ?? '') >= String(value));
      return this;
    }

    order(col: string, options?: { ascending?: boolean }) {
      this.orders.push({ col, ascending: options?.ascending !== false });
      return this;
    }

    insert(rows: Row | Row[]) {
      if (this.table === 'email_logs') {
        db.logs.push(...(Array.isArray(rows) ? rows : [rows]));
      }
      return Promise.resolve({ data: null, error: null });
    }

    private rows(): Row[] {
      if (this.table === 'client_scopes') return db.scopes;
      if (this.table === 'project_events') return db.events;
      if (this.table === 'notification_preferences') return db.preferences;
      if (this.table === 'email_logs') return db.logs;
      return [];
    }

    private run() {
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
      return { data: rows, error: null };
    }

    then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
      try {
        resolve(this.run());
      } catch (err) {
        reject?.(err);
      }
    }
  }

  return {
    get supabase() {
      return { from: (table: string) => new FakeQuery(table) };
    },
  };
});

vi.mock('@/lib/emailNotification', () => ({
  sendClientWeeklyDigestNotification: vi.fn(async (params: Record<string, unknown>) => {
    emailMock.calls.push(params);
    return !emailMock.shouldFail;
  }),
}));

import { GET } from '@/app/api/cron/weekly-digest/route';

function request(secret = 'test_cron_secret') {
  return new NextRequest('http://localhost/api/cron/weekly-digest', {
    headers: { Authorization: `Bearer ${secret}` },
  });
}

function scope(overrides: Row = {}): Row {
  return {
    id: 'scope-1',
    scope_code: 'SCOPE-10001',
    company_name: 'Acme Corp',
    client_email: 'client@example.com',
    delivery_stage: 'staging',
    status: 'active',
    deposit_paid: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CRON_SECRET', 'test_cron_secret');
  db.scopes = [scope()];
  db.events = [
    {
      scope_id: 'scope-1',
      event_type: 'shipped',
      title: 'CSV import shipped',
      created_at: new Date().toISOString(),
      visible_to_client: true,
    },
  ];
  db.preferences = [];
  db.logs = [];
  emailMock.calls = [];
  emailMock.shouldFail = false;
});

describe('GET /api/cron/weekly-digest', () => {
  it('rejects unauthenticated requests', async () => {
    const res = await GET(request('wrong_secret'));
    expect(res.status).toBe(401);
    expect(emailMock.calls).toHaveLength(0);
  });

  it('rejects query-string cron secrets (401)', async () => {
    const res = await GET(
      new NextRequest('http://localhost/api/cron/weekly-digest?secret=test_cron_secret')
    );
    expect(res.status).toBe(401);
    expect(emailMock.calls).toHaveLength(0);
  });

  it('rejects SYNC_API_KEY as a cron credential (503 when CRON_SECRET unset, 401 when mismatched)', async () => {
    vi.stubEnv('SYNC_API_KEY', 'shared_sync_secret');
    vi.stubEnv('CRON_SECRET', '');
    const resDisabled = await GET(request('shared_sync_secret'));
    expect(resDisabled.status).toBe(503);

    vi.stubEnv('CRON_SECRET', 'test_cron_secret');
    const resUnauthorized = await GET(request('shared_sync_secret'));
    expect(resUnauthorized.status).toBe(401);
    expect(emailMock.calls).toHaveLength(0);
  });

  it('sends one digest per client with visible weekly updates', async () => {
    const res = await GET(request());
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.summary.sent).toBe(1);
    expect(emailMock.calls).toHaveLength(1);
    expect(emailMock.calls[0].clientEmail).toBe('client@example.com');
    const projects = emailMock.calls[0].projects as Array<Record<string, unknown>>;
    expect(projects[0].updates).toEqual(['CSV import shipped']);
    expect(db.logs).toHaveLength(1);
    expect(db.logs[0].template_name).toBe('weekly_digest');
    expect(db.logs[0].status).toBe('sent');
  });

  it('skips clients who opted out of the digest', async () => {
    db.preferences = [{ client_email: 'client@example.com', digest_email: false }];

    const res = await GET(request());
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.summary.skippedOptOut).toBe(1);
    expect(json.summary.sent).toBe(0);
    expect(emailMock.calls).toHaveLength(0);
  });

  it('ignores cancelled scopes and scopes without a settled deposit', async () => {
    db.scopes = [
      scope(),
      scope({ id: 'scope-2', scope_code: 'SCOPE-2', client_email: 'other@example.com', status: 'cancelled' }),
      scope({ id: 'scope-3', scope_code: 'SCOPE-3', client_email: 'unpaid@example.com', deposit_paid: false }),
    ];

    const res = await GET(request());
    const json = await res.json();

    expect(json.summary.eligibleClients).toBe(1);
    expect(emailMock.calls.map((call) => call.clientEmail)).toEqual(['client@example.com']);
  });

  it('records failed deliveries without throwing', async () => {
    emailMock.shouldFail = true;

    const res = await GET(request());
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.summary.failed).toBe(1);
    expect(db.logs[0].status).toBe('failed');
  });

  it('skips already-sent recipients on a duplicate run in the same weekOf', async () => {
    const first = await GET(request());
    const firstJson = await first.json();
    expect(firstJson.summary.sent).toBe(1);
    expect(emailMock.calls).toHaveLength(1);

    const second = await GET(request());
    const secondJson = await second.json();
    expect(second.status).toBe(200);
    expect(secondJson.summary.sent).toBe(0);
    expect(secondJson.summary.skippedDuplicate).toBe(1);
    expect(emailMock.calls).toHaveLength(1);
    const sentLogs = db.logs.filter((log) => log.template_name === 'weekly_digest');
    expect(sentLogs).toHaveLength(1);
    expect(sentLogs[0].metadata).toEqual({ week_of: firstJson.weekOf });
  });

  it('still retries a recipient whose previous digest attempt failed in the same week', async () => {
    const weekOf = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
    db.logs = [
      {
        template_name: 'weekly_digest',
        recipient_email: 'client@example.com',
        subject: `Friday build digest — week of ${weekOf}`,
        status: 'failed',
        metadata: { week_of: weekOf },
      },
    ];

    const res = await GET(request());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.summary.sent).toBe(1);
    expect(emailMock.calls).toHaveLength(1);
  });
});
