import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  scopes: [] as Row[],
  revisions: [] as Row[],
  preferences: [] as Row[],
}));

const emailMocks = vi.hoisted(() => ({
  sendAdminQaRevisionNotification: vi.fn().mockResolvedValue(true),
  sendClientQaRevisionUpdatedNotification: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/data/supabase', () => {
  type Filter = (row: Row) => boolean;

  class FakeQuery {
    op: 'select' | 'insert' | 'update' = 'select';
    filters: Filter[] = [];
    orders: Array<{ col: string; ascending: boolean }> = [];
    limitCount: number | null = null;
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

    eq(col: string, value: unknown) {
      this.filters.push((row) => row[col] === value);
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

    private rows(): Row[] {
      if (this.table === 'client_scopes') return db.scopes;
      if (this.table === 'qa_revisions') return db.revisions;
      if (this.table === 'notification_preferences') return db.preferences;
      return [];
    }

    private matching(): Row[] {
      let rows = [...this.rows()];
      this.filters.forEach((filter) => {
        rows = rows.filter(filter);
      });
      this.orders.forEach(({ col, ascending }) => {
        rows.sort((a, b) => {
          const av = a[col];
          const bv = b[col];
          if (typeof av === 'number' && typeof bv === 'number') {
            return ascending ? av - bv : bv - av;
          }
          return ascending
            ? String(av ?? '').localeCompare(String(bv ?? ''))
            : String(bv ?? '').localeCompare(String(av ?? ''));
        });
      });
      if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
      return rows;
    }

    private execute() {
      if (this.op === 'insert' && this.payload) {
        const row: Row = {
          id: `${this.table}-${this.rows().length + 1}`,
          admin_note: '',
          client_note: '',
          created_at: `2026-12-13T10:00:0${this.rows().length}Z`,
          updated_at: `2026-12-13T10:00:0${this.rows().length}Z`,
          ...this.payload,
        };
        this.rows().push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'update' && this.payload) {
        const matches = this.matching();
        matches.forEach((row) => Object.assign(row, this.payload));
        if (this.singleMode) {
          return { data: matches[0] ? { ...matches[0] } : null, error: null };
        }
        return { data: matches.map((m) => ({ ...m })), error: null };
      }

      const rows = this.matching().map((r) => ({ ...r }));
      if (this.singleMode === 'maybe' || this.singleMode === 'single') {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }

    then(resolve: (value: { data: unknown; error: null }) => unknown, reject?: (err: unknown) => unknown) {
      return Promise.resolve(this.execute()).then(resolve, reject);
    }
  }

  return {
    supabase: {
      from: (table: string) => new FakeQuery(table),
    },
  };
});

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (token === 'Bearer admin-token') return 'prateeqsharma@gmail.com';
    if (token === 'Bearer owner-token') return 'owner@acme.com';
    if (token === 'Bearer other-token') return 'other@attacker.com';
    return null;
  }),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: (email?: string | null) =>
    (email || '').trim().toLowerCase() === 'prateeqsharma@gmail.com',
}));

vi.mock('@/lib/emailNotification', () => emailMocks);

import { GET, POST, PATCH } from '@/app/api/client/qa-revisions/route';

beforeEach(() => {
  vi.clearAllMocks();
  db.scopes = [
    {
      id: 'scope-uuid-1',
      scope_code: 'SCOPE-QA-1',
      company_name: 'Acme QA',
      client_email: 'owner@acme.com',
    },
    {
      id: 'scope-uuid-2',
      scope_code: 'SCOPE-OTHER',
      company_name: 'Other Corp',
      client_email: 'other@attacker.com',
    },
  ];
  db.revisions = [];
  db.preferences = [];
});

describe('/api/client/qa-revisions', () => {
  it('requires authentication on GET, POST, and PATCH', async () => {
    expect((await GET(new Request('http://localhost/api/client/qa-revisions?scopeCode=SCOPE-QA-1'))).status).toBe(401);
    expect(
      (
        await POST(
          new Request('http://localhost/api/client/qa-revisions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scopeCode: 'SCOPE-QA-1', area: 'Header', description: 'Fix logo' }),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await PATCH(
          new Request('http://localhost/api/client/qa-revisions', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'rev-1', status: 'verified' }),
          })
        )
      ).status
    ).toBe(401);
  });

  it('rejects non-owners and non-http reference_url schemes on POST', async () => {
    const forbiddenRes = await POST(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer other-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-QA-1',
          area: 'Header',
          description: 'Unauthorized attempt',
        }),
      })
    );
    expect(forbiddenRes.status).toBe(403);

    const xssRes = await POST(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-QA-1',
          area: 'Header',
          description: 'Bad URL',
          referenceUrl: 'javascript:alert(1)',
        }),
      })
    );
    expect(xssRes.status).toBe(400);
  });

  it('computes round_number server-side, sets reported_by_email, and notifies admin on POST', async () => {
    const firstRes = await POST(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-QA-1',
          area: 'Hero CTA',
          description: 'Button wraps on 375px mobile.',
          referenceUrl: 'https://staging.acme.com/pricing',
          roundNumber: 99,
          reportedByEmail: 'spoof@example.com',
        }),
      })
    );
    expect(firstRes.status).toBe(201);
    const firstJson = await firstRes.json();
    expect(firstJson.revision.round_number).toBe(1);
    expect(firstJson.revision.reported_by_email).toBe('owner@acme.com');
    expect(firstJson.revision.status).toBe('open');
    expect(emailMocks.sendAdminQaRevisionNotification).toHaveBeenCalledTimes(1);

    const secondRes = await POST(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-QA-1',
          area: 'Footer',
          description: 'Update copyright year.',
        }),
      })
    );
    expect(secondRes.status).toBe(201);
    const secondJson = await secondRes.json();
    expect(secondJson.revision.round_number).toBe(2);

    const listRes = await GET(
      new Request('http://localhost/api/client/qa-revisions?scopeCode=SCOPE-QA-1', {
        headers: { Authorization: 'Bearer owner-token' },
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.revisions).toHaveLength(2);
    expect(listJson.revisions[0].area).toBe('Footer');
  });

  it('enforces role-scoped PATCH rules, ownership, notifications, and reopen client_note', async () => {
    db.revisions.push({
      id: 'rev-1',
      scope_id: 'scope-uuid-1',
      reported_by_email: 'owner@acme.com',
      area: 'Checkout',
      description: 'Coupon input alignment off.',
      reference_url: 'https://staging.acme.com/checkout',
      status: 'open',
      round_number: 1,
      admin_note: '',
      client_note: '',
      created_at: '2026-12-13T10:00:00Z',
      updated_at: '2026-12-13T10:00:00Z',
    });

    // Other user cannot PATCH even if they pass their own scopeId in body
    const hijackRes = await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer other-token' },
        body: JSON.stringify({ id: 'rev-1', scopeId: 'scope-uuid-2', status: 'verified' }),
      })
    );
    expect(hijackRes.status).toBe(403);

    // Client cannot edit admin_note or mark in_progress or verify before fixed
    expect(
      (
        await PATCH(
          new Request('http://localhost/api/client/qa-revisions', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
            body: JSON.stringify({ id: 'rev-1', adminNote: 'hacked' }),
          })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await PATCH(
          new Request('http://localhost/api/client/qa-revisions', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
            body: JSON.stringify({ id: 'rev-1', status: 'verified' }),
          })
        )
      ).status
    ).toBe(409);

    // Admin transitions open -> in_progress -> fixed
    const inProgRes = await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ id: 'rev-1', status: 'in_progress', adminNote: 'Investigating CSS grid.' }),
      })
    );
    expect(inProgRes.status).toBe(200);
    expect(emailMocks.sendClientQaRevisionUpdatedNotification).toHaveBeenCalledTimes(1);

    // Client opted out of message_email suppresses second admin email
    db.preferences.push({ client_email: 'owner@acme.com', message_email: false });
    const fixedRes = await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ id: 'rev-1', status: 'fixed', adminNote: 'Deployed fix to staging.' }),
      })
    );
    expect(fixedRes.status).toBe(200);
    expect((await fixedRes.json()).revision.status).toBe('fixed');
    expect(emailMocks.sendClientQaRevisionUpdatedNotification).toHaveBeenCalledTimes(1);

    // Client reopen requires non-empty clientNote
    const emptyReopenRes = await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
        body: JSON.stringify({ id: 'rev-1', status: 'open', clientNote: '   ' }),
      })
    );
    expect(emptyReopenRes.status).toBe(400);

    // Client reopens with reason -> status open, client_note saved, admin emailed
    const reopenRes = await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
        body: JSON.stringify({ id: 'rev-1', status: 'open', clientNote: 'Still misaligned on Safari.' }),
      })
    );
    expect(reopenRes.status).toBe(200);
    const reopenJson = await reopenRes.json();
    expect(reopenJson.revision.status).toBe('open');
    expect(reopenJson.revision.client_note).toBe('Still misaligned on Safari.');
    expect(emailMocks.sendAdminQaRevisionNotification).toHaveBeenCalledWith(
      expect.objectContaining({ isReopen: true, clientNote: 'Still misaligned on Safari.' })
    );

    // Admin fixes again, client verifies
    await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ id: 'rev-1', status: 'fixed' }),
      })
    );
    const verifyRes = await PATCH(
      new Request('http://localhost/api/client/qa-revisions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' },
        body: JSON.stringify({ id: 'rev-1', status: 'verified' }),
      })
    );
    expect(verifyRes.status).toBe(200);
    expect((await verifyRes.json()).revision.status).toBe('verified');
  });
});
