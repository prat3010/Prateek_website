import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '../cron/lifecycle-checks/route';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const state = {
    tenants: [] as Array<Record<string, unknown>>,
    subs: [] as Array<Record<string, unknown>>,
    members: [] as Array<Record<string, unknown>>,
    clients: [] as Array<Record<string, unknown>>,
    invoices: [] as Array<Record<string, unknown>>,
    emailLogs: [] as Array<Record<string, unknown>>,
    insertedLogs: [] as Array<Record<string, unknown>>,
  };

  const fromFn = vi.fn((table: string) => ({
    select: vi.fn(() => ({
      eq: vi.fn(async () => {
        if (table === 'rag_tenants') return { data: state.tenants, error: null };
        return { data: [], error: null };
      }),
      in: vi.fn(async () => {
        if (table === 'invoices') return { data: state.invoices, error: null };
        if (table === 'email_logs') return { data: state.emailLogs, error: null };
        if (table === 'clients') return { data: state.clients, error: null };
        return { data: [], error: null };
      }),
      then: (resolve: (val: unknown) => void) => {
        if (table === 'rag_subscriptions') return resolve({ data: state.subs, error: null });
        if (table === 'rag_tenant_members') return resolve({ data: state.members, error: null });
        return resolve({ data: [], error: null });
      },
    })),
    insert: vi.fn(async (row: Record<string, unknown>) => {
      if (table === 'email_logs') state.insertedLogs.push(row);
      return { data: row, error: null };
    }),
  }));

  const email = {
    sendOverdueInvoiceReminderNotification: vi.fn(async () => true),
    sendTrialExpiryReminderNotification: vi.fn(async () => true),
    sendAdminLifecycleSummaryNotification: vi.fn(async () => true),
  };

  return { state, fromFn, email };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: mocks.fromFn,
    };
  },
}));

vi.mock('@/lib/emailNotification', () => ({
  sendOverdueInvoiceReminderNotification: mocks.email.sendOverdueInvoiceReminderNotification,
  sendTrialExpiryReminderNotification: mocks.email.sendTrialExpiryReminderNotification,
  sendAdminLifecycleSummaryNotification: mocks.email.sendAdminLifecycleSummaryNotification,
}));

describe('GET /api/cron/lifecycle-checks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CRON_SECRET', 'test_cron_secret');
    mocks.state.tenants = [];
    mocks.state.subs = [];
    mocks.state.members = [];
    mocks.state.clients = [];
    mocks.state.invoices = [];
    mocks.state.emailLogs = [];
    mocks.state.insertedLogs = [];
    mocks.email.sendOverdueInvoiceReminderNotification.mockResolvedValue(true);
    mocks.email.sendTrialExpiryReminderNotification.mockResolvedValue(true);
    mocks.email.sendAdminLifecycleSummaryNotification.mockResolvedValue(true);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('rejects query-string cron secrets (401)', async () => {
    const req = new NextRequest(
      'http://localhost/api/cron/lifecycle-checks?secret=test_cron_secret'
    );
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('rejects SYNC_API_KEY as a cron credential (503 when CRON_SECRET unset, 401 when mismatched)', async () => {
    vi.stubEnv('SYNC_API_KEY', 'shared_sync_secret');
    vi.stubEnv('CRON_SECRET', '');
    const reqNoCronSecret = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer shared_sync_secret' },
    });
    const resDisabled = await GET(reqNoCronSecret);
    expect(resDisabled.status).toBe(503);

    vi.stubEnv('CRON_SECRET', 'test_cron_secret');
    const reqWrongSecret = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer shared_sync_secret' },
    });
    const resUnauthorized = await GET(reqWrongSecret);
    expect(resUnauthorized.status).toBe(401);
  });

  it('authenticates with Bearer token and returns summary', async () => {
    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.summary).toBeDefined();
  });

  it('identifies expiring trials and overdue invoices', async () => {
    const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    mocks.state.tenants = [
      { tenant_id: 't1', name: 'Expiring Trial Workspace', plan_tier: 'starter', is_active: true, created_at: sixDaysAgo },
    ];
    mocks.state.invoices = [
      { id: 'inv1', invoice_number: 'INV-101', amount: 15000, currency: 'INR', payment_status: 'issued', created_at: tenDaysAgo },
    ];

    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary.expiringTrialsCount).toBe(1);
    expect(body.summary.overdueInvoicesCount).toBe(1);
  });

  it('sends overdue invoice, trial expiry, and admin summary emails, logs them, and avoids prefix-collision deduplication bugs', async () => {
    const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    const nineDaysAgo = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const futureDueDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

    mocks.state.tenants = [
      { tenant_id: 't1', name: 'Acme', plan_tier: 'starter', is_active: true, created_at: sixDaysAgo },
      { tenant_id: 't2', name: 'Acme Pro', plan_tier: 'free', is_active: true, created_at: nineDaysAgo },
    ];
    mocks.state.members = [
      { tenant_id: 't1', email: 'owner@acme.com', role: 'owner' },
      { tenant_id: 't2', email: 'owner@acme.com', role: 'owner' },
    ];
    mocks.state.invoices = [
      // Prefix-collision check: INV-101 was already sent, INV-10 must still be emailed
      {
        id: 'inv101',
        invoice_number: 'INV-101',
        amount: 15000,
        currency: 'INR',
        payment_status: 'issued',
        created_at: tenDaysAgo,
        customer_email: 'billing@acme.com',
        customer_name: 'Acme Billing',
      },
      {
        id: 'inv10',
        invoice_number: 'INV-10',
        amount: 25000,
        currency: 'INR',
        payment_status: 'pending',
        created_at: tenDaysAgo,
        customer_email: 'billing@acme.com',
        customer_name: 'Acme Billing',
      },
      // Future explicit due_date: 10 days old since creation, NOT overdue because due_date is +5 days
      {
        id: 'inv-future',
        invoice_number: 'INV-FUTURE',
        amount: 9000,
        currency: 'INR',
        payment_status: 'issued',
        created_at: tenDaysAgo,
        due_date: futureDueDate,
        customer_email: 'billing@acme.com',
      },
    ];
    mocks.state.emailLogs = [
      {
        template_name: 'lifecycle_overdue_invoice',
        recipient_email: 'billing@acme.com',
        subject: 'Reminder: Invoice #INV-101 is overdue',
        status: 'sent',
        created_at: twoHoursAgo,
      },
      {
        template_name: 'lifecycle_trial_expired',
        recipient_email: 'owner@acme.com',
        subject: 'Action needed: Your Retriever trial for Acme Pro has ended',
        status: 'sent',
        created_at: twoHoursAgo,
      },
    ];

    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    // INV-FUTURE is NOT overdue
    expect(body.summary.overdueInvoicesCount).toBe(2);
    // INV-101 and Acme Pro were skipped as duplicates; INV-10 and Acme expiring trial were sent
    expect(body.summary.skippedDuplicateCount).toBe(2);
    expect(body.summary.emailsSentCount).toBe(2);

    expect(mocks.email.sendOverdueInvoiceReminderNotification).toHaveBeenCalledTimes(1);
    expect(mocks.email.sendOverdueInvoiceReminderNotification).toHaveBeenCalledWith(
      expect.objectContaining({ invoiceNumber: 'INV-10', clientEmail: 'billing@acme.com' })
    );
    expect(mocks.email.sendTrialExpiryReminderNotification).toHaveBeenCalledTimes(1);
    expect(mocks.email.sendTrialExpiryReminderNotification).toHaveBeenCalledWith(
      expect.objectContaining({ tenantName: 'Acme', status: 'expiring', recipientEmail: 'owner@acme.com' })
    );
    expect(mocks.email.sendAdminLifecycleSummaryNotification).toHaveBeenCalledTimes(1);
    expect(mocks.state.insertedLogs.length).toBe(3);
  });

  it('skips expired-trial reminder even >30 days later for the same tenant + trial_end', async () => {
    const fortySevenDaysAgo = new Date(Date.now() - 47 * 24 * 60 * 60 * 1000).toISOString();
    const fortyDaysAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    const expectedTrialEnd = new Date(
      new Date(fortySevenDaysAgo).getTime() + 7 * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10);

    mocks.state.tenants = [
      {
        tenant_id: 't-old-expired',
        name: 'Old Trial Workspace',
        plan_tier: 'starter',
        is_active: true,
        created_at: fortySevenDaysAgo,
      },
    ];
    mocks.state.members = [
      { tenant_id: 't-old-expired', email: 'owner-old@example.com', role: 'owner' },
    ];
    mocks.state.emailLogs = [
      {
        template_name: 'lifecycle_trial_expired',
        recipient_email: 'owner-old@example.com',
        subject: 'Action needed: Your Retriever trial for Old Trial Workspace has ended',
        status: 'sent',
        created_at: fortyDaysAgo,
        metadata: { tenant_id: 't-old-expired', trial_end: expectedTrialEnd },
      },
    ];

    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.summary.expiredTrialsCount).toBe(1);
    expect(mocks.email.sendTrialExpiryReminderNotification).not.toHaveBeenCalled();
    expect(body.summary.skippedDuplicateCount).toBeGreaterThanOrEqual(1);
    const expiredLogInserts = mocks.state.insertedLogs.filter(
      (log) => log.template_name === 'lifecycle_trial_expired'
    );
    expect(expiredLogInserts).toHaveLength(0);
  });

  it('records tenant_id + trial_end metadata when sending expired-trial reminders', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    mocks.state.tenants = [
      {
        tenant_id: 't-meta',
        name: 'Metadata Workspace',
        plan_tier: 'starter',
        is_active: true,
        created_at: tenDaysAgo,
      },
    ];
    mocks.state.members = [
      { tenant_id: 't-meta', email: 'owner-meta@example.com', role: 'owner' },
    ];

    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);

    const inserted = mocks.state.insertedLogs.find(
      (log) => log.template_name === 'lifecycle_trial_expired'
    );
    expect(inserted).toBeDefined();
    expect(inserted?.metadata).toEqual(
      expect.objectContaining({
        tenant_id: 't-meta',
        trial_end: expect.any(String),
      })
    );
  });

  it('resolves tenant owner via clients.email fallback when rag_tenant_members lacks a row and skips zero-amount invoices', async () => {
    const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    mocks.state.tenants = [
      {
        tenant_id: 't-client-fallback',
        client_id: 'client-uuid-99',
        name: 'Fallback Workspace',
        plan_tier: 'starter',
        is_active: true,
        created_at: sixDaysAgo,
      },
    ];
    mocks.state.clients = [{ id: 'client-uuid-99', email: 'Founder@Fallback.io' }];
    mocks.state.invoices = [
      {
        id: 'inv-zero',
        invoice_number: 'INV-ZERO',
        amount: 0,
        currency: 'INR',
        payment_status: 'pending',
        created_at: tenDaysAgo,
        customer_email: 'zero@acme.com',
      },
    ];

    const req = new NextRequest('http://localhost/api/cron/lifecycle-checks', {
      headers: { Authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.summary.overdueInvoicesCount).toBe(0);
    expect(body.summary.expiringTrialsCount).toBe(1);
    expect(mocks.email.sendOverdueInvoiceReminderNotification).not.toHaveBeenCalled();
    expect(mocks.email.sendTrialExpiryReminderNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientEmail: 'founder@fallback.io',
        tenantId: 't-client-fallback',
      })
    );
  });
});
