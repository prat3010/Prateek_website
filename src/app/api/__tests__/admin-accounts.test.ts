import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const mocks = vi.hoisted(() => {
  const state = {
    email: null as string | null,
    usersError: null as { message: string } | null,
    users: [] as Row[],
    clients: [] as Row[],
    scopes: [] as Row[],
  };
  return { state };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      auth: {
        admin: {
          listUsers: vi.fn(async () => ({
            data: { users: mocks.state.users },
            error: mocks.state.usersError,
          })),
        },
      },
      from: (table: string) => ({
        select: () => ({
          order: async () => ({
            data: table === 'client_scopes' ? mocks.state.scopes : mocks.state.clients,
            error: null,
          }),
          then: (resolve: (value: unknown) => void) => {
            resolve({
              data: table === 'clients' ? mocks.state.clients : mocks.state.scopes,
              error: null,
            });
          },
        }),
      }),
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mocks.state.email),
}));

import { GET } from '@/app/api/admin/accounts/route';

const ADMIN = '3010prateeksharma@gmail.com';

function request() {
  return new Request('http://localhost/api/admin/accounts');
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.email = ADMIN;
  mocks.state.usersError = null;
  mocks.state.users = [
    {
      id: 'user-1',
      email: 'client@example.com',
      created_at: '2026-12-01T10:00:00.000Z',
      last_sign_in_at: '2026-12-05T09:00:00.000Z',
      email_confirmed_at: '2026-12-01T10:01:00.000Z',
      user_metadata: { full_name: 'Client Person' },
    },
  ];
  mocks.state.clients = [
    {
      email: 'client@example.com',
      full_name: 'Client Person',
      company_name: 'Acme',
      phone: '+91 99999 00000',
      country: 'IN',
    },
    {
      email: 'profile-only@example.com',
      full_name: 'Profile Only',
      company_name: '',
      phone: '',
      country: '',
    },
  ];
  mocks.state.scopes = [
    {
      scope_code: 'SCOPE-100',
      client_email: 'client@example.com',
      company_name: 'Acme',
      status: 'Deposit Paid — In Development',
      deposit_paid: true,
      is_fully_paid: false,
      total_cost_inr: 45000,
      total_cost_usd: 600,
      currency: 'INR',
      created_at: '2026-12-02T10:00:00.000Z',
    },
    {
      scope_code: 'SCOPE-200',
      client_email: 'scope-only@example.com',
      company_name: 'Scope Only Co',
      status: 'Draft Proposal',
      deposit_paid: false,
      is_fully_paid: false,
      total_cost_inr: 15000,
      total_cost_usd: 200,
      currency: 'INR',
      created_at: '2026-12-03T10:00:00.000Z',
    },
  ];
});

describe('GET /api/admin/accounts', () => {
  it('returns 401 without a verified session', async () => {
    mocks.state.email = null;
    const res = await GET(request());
    expect(res.status).toBe(401);
  });

  it('returns 403 for a non-admin account', async () => {
    mocks.state.email = 'client@example.com';
    const res = await GET(request());
    expect(res.status).toBe(403);
  });

  it('merges auth users, client profiles, and scopes by email', async () => {
    const res = await GET(request());
    expect(res.status).toBe(200);
    const json = await res.json();

    const client = json.accounts.find((account: Row) => account.email === 'client@example.com');
    expect(client.userId).toBe('user-1');
    expect(client.emailConfirmed).toBe(true);
    expect(client.profile.companyName).toBe('Acme');
    expect(client.scopes).toHaveLength(1);
    expect(client.scopes[0].scopeCode).toBe('SCOPE-100');
    expect(client.scopes[0].depositPaid).toBe(true);
  });

  it('includes profile-only and scope-only emails', async () => {
    const res = await GET(request());
    const json = await res.json();
    const emails = json.accounts.map((account: Row) => account.email);
    expect(emails).toContain('profile-only@example.com');
    expect(emails).toContain('scope-only@example.com');
  });

  it('returns 500 when the auth admin lookup fails', async () => {
    mocks.state.usersError = { message: 'auth unavailable' };
    const res = await GET(request());
    expect(res.status).toBe(500);
  });
});
