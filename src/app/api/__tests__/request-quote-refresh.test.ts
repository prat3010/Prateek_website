import { describe, it, expect, vi, beforeEach } from 'vitest';

const dbState = vi.hoisted(() => ({
  scope: {
    id: 'scope-exp-1',
    scope_code: 'SC-EXP-1',
    company_name: 'Acme',
    client_email: 'owner@acme.io',
    deposit_paid: false,
    valid_until: '2026-12-01T00:00:00.000Z',
    metadata: {} as Record<string, unknown>,
  },
  messages: [] as Array<Record<string, unknown>>,
}));

const authState = vi.hoisted(() => ({
  email: 'owner@acme.io' as string | null,
}));

const alertMock = vi.hoisted(() => vi.fn(async () => true));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => authState.email),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendAdminQuoteRefreshNotification: alertMock,
}));

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'client_scopes') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: dbState.scope, error: null }),
            }),
          }),
          update: (patch: { metadata: Record<string, unknown> }) => ({
            eq: async () => {
              dbState.scope.metadata = patch.metadata;
              return { error: null };
            },
          }),
        };
      }
      return {
        insert: async (row: Record<string, unknown>) => {
          dbState.messages.push(row);
          return { error: null };
        },
      };
    },
  },
}));

import { POST } from '@/app/api/client/request-quote-refresh/route';

describe('POST /api/client/request-quote-refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.email = 'owner@acme.io';
    dbState.scope.deposit_paid = false;
    dbState.scope.metadata = {};
    dbState.messages = [];
  });

  it('records quote refresh timestamp, posts message, alerts admin, and enforces 24h cooldown', async () => {
    const first = await POST(
      new Request('http://localhost/api/client/request-quote-refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-EXP-1' }),
      })
    );
    expect(first.status).toBe(200);
    const json = await first.json();
    expect(json.success).toBe(true);
    expect(typeof json.metadata.quoteRefreshRequestedAt).toBe('string');
    expect(dbState.messages).toHaveLength(1);
    expect(alertMock).toHaveBeenCalledTimes(1);

    const second = await POST(
      new Request('http://localhost/api/client/request-quote-refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-EXP-1' }),
      })
    );
    expect(second.status).toBe(429);
  });

  it('forbids non-owners from requesting quote refresh', async () => {
    authState.email = 'stranger@acme.io';
    const res = await POST(
      new Request('http://localhost/api/client/request-quote-refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ scopeCode: 'SC-EXP-1' }),
      })
    );
    expect(res.status).toBe(403);
  });
});
