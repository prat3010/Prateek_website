import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  return {
    scopes: [] as Row[],
    events: [] as Row[],
    approvals: [] as Row[],
    preferences: [] as Row[],
  };
});

vi.mock('@/data/supabase', () => {
  type Filter = (row: Row) => boolean;

  class FakeQuery {
    op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
    filters: Filter[] = [];
    orders: Array<{ col: string; ascending: boolean }> = [];
    limitCount: number | null = null;
    singleMode: 'single' | 'maybe' | null = null;
    payload: Row | null = null;
    conflictKey: string | null = null;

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

    upsert(row: Row, options?: { onConflict?: string }) {
      this.op = 'upsert';
      this.payload = row;
      this.conflictKey = options?.onConflict || null;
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
      if (this.table === 'project_events') return db.events;
      if (this.table === 'milestone_approvals') return db.approvals;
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
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      });
      if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
      return rows;
    }

    private execute() {
      if (this.op === 'insert' && this.payload) {
        if (this.table === 'milestone_approvals') {
          const duplicate = db.approvals.some(
            (row) =>
              row.scope_id === this.payload!.scope_id &&
              row.milestone_key === this.payload!.milestone_key
          );
          if (duplicate) {
            return { data: null, error: { code: '23505', message: 'duplicate key value' } };
          }
        }
        const row: Row = {
          id: `${this.table}-${this.rows().length + 1}`,
          created_at: '2026-12-06T10:00:00.000Z',
          approved_at: '2026-12-06T10:00:00.000Z',
          updated_at: '2026-12-06T10:00:00.000Z',
          ...this.payload,
        };
        this.rows().push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'upsert' && this.payload) {
        const key = this.conflictKey || 'client_email';
        const existing = this.rows().find((row) => row[key] === this.payload![key]);
        if (existing) {
          Object.assign(existing, this.payload);
          return { data: this.singleMode ? existing : [existing], error: null };
        }
        const row: Row = { ...this.payload };
        this.rows().push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'update' && this.payload) {
        const matches = this.matching();
        matches.forEach((row) => Object.assign(row, this.payload));
        return { data: this.singleMode ? matches[0] ?? null : matches, error: null };
      }

      const rows = this.matching();
      return {
        data: this.singleMode ? rows[0] ?? null : rows,
        error: null,
      };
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
        from: (table: string) => new FakeQuery(table),
      };
    },
  };
});

const session = vi.hoisted(() => ({ email: null as string | null }));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => session.email),
}));

const emailMocks = vi.hoisted(() => ({
  sendClientBuildLogEventNotification: vi.fn(async () => true),
  sendAdminMilestoneApprovalNotification: vi.fn(async () => true),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendClientBuildLogEventNotification: emailMocks.sendClientBuildLogEventNotification,
  sendAdminMilestoneApprovalNotification: emailMocks.sendAdminMilestoneApprovalNotification,
}));

import { GET as eventsGET, POST as eventsPOST } from '@/app/api/events/route';
import {
  GET as approvalsGET,
  POST as approvalsPOST,
} from '@/app/api/milestone-approvals/route';
import {
  GET as preferencesGET,
  PUT as preferencesPUT,
} from '@/app/api/notification-preferences/route';

const ADMIN = '3010prateeksharma@gmail.com';
const CLIENT = 'client@example.com';

function jsonRequest(body: Record<string, unknown>, method = 'POST') {
  return new Request('http://localhost/api/test', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function scope(overrides: Row = {}): Row {
  return {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-10001',
    company_name: 'Acme Test Corp',
    client_email: CLIENT,
    delivery_stage: 'staging',
    deposit_paid: true,
    beta_paid: true,
    balance_paid: false,
    is_fully_paid: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  session.email = null;
  db.scopes = [scope()];
  db.events = [];
  db.approvals = [];
  db.preferences = [];
});

describe('/api/events build log', () => {
  it('returns only visible events to the owning client', async () => {
    db.events = [
      {
        id: 'event-1',
        scope_id: 'scope-uuid-1',
        event_type: 'shipped',
        title: 'CSV import shipped',
        body: 'Deployed to staging.',
        author_email: ADMIN,
        visible_to_client: true,
        created_at: '2026-12-06T09:00:00.000Z',
      },
      {
        id: 'event-2',
        scope_id: 'scope-uuid-1',
        event_type: 'note',
        title: 'Internal note',
        body: 'Not for client.',
        author_email: ADMIN,
        visible_to_client: false,
        created_at: '2026-12-06T09:30:00.000Z',
      },
    ];
    session.email = CLIENT;

    const res = await eventsGET(
      new Request('http://localhost/api/events?scopeCode=SCOPE-10001')
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.events).toHaveLength(1);
    expect(json.events[0].title).toBe('CSV import shipped');
  });

  it('blocks a non-owner client from reading another scope', async () => {
    session.email = 'other@example.com';

    const res = await eventsGET(
      new Request('http://localhost/api/events?scopeCode=SCOPE-10001')
    );

    expect(res.status).toBe(403);
  });

  it('lets an admin post an event and rejects clients', async () => {
    session.email = CLIENT;
    const denied = await eventsPOST(
      jsonRequest({ scopeCode: 'SCOPE-10001', eventType: 'shipped', title: 'Nope' })
    );
    expect(denied.status).toBe(403);

    session.email = ADMIN;
    const res = await eventsPOST(
      jsonRequest({
        scopeCode: 'SCOPE-10001',
        eventType: 'shipped',
        title: 'CSV import shipped',
        body: 'Deployed to staging.',
      })
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.event.title).toBe('CSV import shipped');
    expect(db.events).toHaveLength(1);
    expect(db.events[0].author_email).toBe(ADMIN);
  });

  it('rejects an empty title', async () => {
    session.email = ADMIN;

    const res = await eventsPOST(
      jsonRequest({ scopeCode: 'SCOPE-10001', eventType: 'note', title: '   ' })
    );

    expect(res.status).toBe(400);
  });

  it('sends immediate client alert for visible events and honors milestone_email=false and visibleToClient=false', async () => {
    session.email = ADMIN;

    await eventsPOST(
      jsonRequest({
        scopeCode: 'SCOPE-10001',
        eventType: 'blocker',
        title: 'Need API key',
        body: 'Paste in Project Messages.',
        visibleToClient: true,
      })
    );
    expect(emailMocks.sendClientBuildLogEventNotification).toHaveBeenCalledTimes(1);
    expect(emailMocks.sendClientBuildLogEventNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        clientEmail: CLIENT,
        scopeCode: 'SCOPE-10001',
        eventType: 'blocker',
        title: 'Need API key',
      })
    );

    vi.clearAllMocks();
    await eventsPOST(
      jsonRequest({
        scopeCode: 'SCOPE-10001',
        eventType: 'note',
        title: 'Internal note',
        visibleToClient: false,
      })
    );
    expect(emailMocks.sendClientBuildLogEventNotification).not.toHaveBeenCalled();

    db.preferences = [{ client_email: CLIENT, milestone_email: false }];
    await eventsPOST(
      jsonRequest({
        scopeCode: 'SCOPE-10001',
        eventType: 'shipped',
        title: 'Should skip email',
        visibleToClient: true,
      })
    );
    expect(emailMocks.sendClientBuildLogEventNotification).not.toHaveBeenCalled();
  });
});

describe('/api/milestone-approvals', () => {
  it('records an owner approval with checklist and notes', async () => {
    session.email = CLIENT;

    const res = await approvalsPOST(
      jsonRequest({
        scopeCode: 'SCOPE-10001',
        milestoneKey: 'staging',
        checklist: { 'reviewed-staging': true, 'tested-mobile': true },
        notes: 'Looks good to proceed.',
      })
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.approval.milestone_key).toBe('staging');
    expect(json.approval.delivery_stage).toBe('staging');
    expect(json.approval.approved_by_email).toBe(CLIENT);
    expect(emailMocks.sendAdminMilestoneApprovalNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeCode: 'SCOPE-10001',
        clientEmail: CLIENT,
        milestoneKey: 'staging',
        notes: 'Looks good to proceed.',
      })
    );
  });

  it('rejects duplicate approvals', async () => {
    session.email = CLIENT;
    db.approvals = [
      {
        id: 'approval-1',
        scope_id: 'scope-uuid-1',
        milestone_key: 'staging',
        delivery_stage: 'staging',
        checklist: {},
        approved_by_email: CLIENT,
        notes: '',
        approved_at: '2026-12-06T09:00:00.000Z',
      },
    ];

    const res = await approvalsPOST(
      jsonRequest({ scopeCode: 'SCOPE-10001', milestoneKey: 'staging' })
    );

    expect(res.status).toBe(409);
  });

  it('rejects a milestone that is not ready yet', async () => {
    session.email = CLIENT;
    db.scopes = [scope({ delivery_stage: 'engineering', beta_paid: false })];
    db.approvals = [];

    const res = await approvalsPOST(
      jsonRequest({ scopeCode: 'SCOPE-10001', milestoneKey: 'final' })
    );

    expect(res.status).toBe(409);
  });

  it('lets an admin read approvals but not approve for the client', async () => {
    session.email = ADMIN;
    const read = await approvalsGET(
      new Request('http://localhost/api/milestone-approvals?scopeCode=SCOPE-10001')
    );
    expect(read.status).toBe(200);

    const write = await approvalsPOST(
      jsonRequest({ scopeCode: 'SCOPE-10001', milestoneKey: 'staging' })
    );
    expect(write.status).toBe(403);
  });
});

describe('/api/notification-preferences', () => {
  it('returns defaults when no row exists', async () => {
    session.email = CLIENT;

    const res = await preferencesGET(new Request('http://localhost/api/notification-preferences'));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.preferences).toMatchObject({
      client_email: CLIENT,
      message_email: true,
      milestone_email: true,
      digest_email: true,
    });
  });

  it('saves a partial update and preserves untouched toggles', async () => {
    session.email = CLIENT;
    db.preferences = [
      {
        client_email: CLIENT,
        message_email: false,
        milestone_email: true,
        digest_email: false,
        updated_at: '2026-12-05T00:00:00.000Z',
      },
    ];

    const res = await preferencesPUT(
      jsonRequest({ digest_email: true }, 'PUT')
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.preferences).toMatchObject({
      message_email: false,
      milestone_email: true,
      digest_email: true,
    });
  });

  it('rejects unauthenticated writes', async () => {
    session.email = null;

    const res = await preferencesPUT(jsonRequest({ digest_email: false }, 'PUT'));

    expect(res.status).toBe(401);
  });
});
