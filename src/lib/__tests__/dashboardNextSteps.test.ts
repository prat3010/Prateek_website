import { describe, it, expect } from 'vitest';
import { computeDashboardNextSteps } from '@/lib/dashboardNextSteps';
import type { ClientScope, InvoiceEntity } from '@/lib/clientOrder';

function makeScope(overrides: Partial<ClientScope> = {}): ClientScope {
  return {
    id: 'scope-1',
    scope_code: 'SC-100',
    client_email: 'owner@acme.io',
    company_name: 'Acme',
    base_engine: 'Full-Stack Web Engine',
    features: [],
    brand_asset: 'Ready',
    maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
    total_cost_inr: 50000,
    total_cost_usd: 700,
    currency: 'INR',
    timeline: '4 Weeks',
    status: 'active',
    deposit_paid: true,
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<InvoiceEntity> = {}): InvoiceEntity {
  return {
    id: 'inv-1',
    invoice_number: 'INV-100',
    milestone_name: '50% Deposit',
    amount: 25000,
    currency: 'INR',
    payment_status: 'issued',
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('computeDashboardNextSteps', () => {
  it('prioritizes unpaid invoices above blockers, expired quotes, unread messages, and onboarding', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const items = computeDashboardNextSteps({
      scopes: [
        makeScope({
          scope_code: 'SC-BLOCKED',
          blocker_status: { state: 'waiting_on_client', reason: 'Need DNS access' },
        }),
        makeScope({
          scope_code: 'SC-EXPIRED',
          deposit_paid: false,
          valid_until: '2026-12-01T00:00:00.000Z',
        }),
      ],
      invoices: [makeInvoice({ payment_status: 'issued' })],
      unreadByScope: { 'SC-BLOCKED': 2 },
      now,
    });

    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(items[0].id).toBe('invoice-inv-1');
    expect(items[0].targetTab).toBe('invoices');
    expect(items[1].id).toBe('blocker-SC-BLOCKED');
    expect(items[2].id).toBe('expired-SC-EXPIRED');
    expect(items[2].actionType).toBe('refresh_quote');
    expect(items.some((i) => i.id === 'unread-messages')).toBe(true);
  });

  it('suppresses expired quote refresh prompt when requested within last 24h', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const items = computeDashboardNextSteps({
      scopes: [
        makeScope({
          scope_code: 'SC-EXP',
          deposit_paid: false,
          valid_until: '2026-12-01T00:00:00.000Z',
          metadata: { quoteRefreshRequestedAt: '2026-12-15T06:00:00.000Z' },
        }),
      ],
      invoices: [],
      unreadByScope: {},
      now,
    });

    expect(items.some((i) => i.id === 'expired-SC-EXP')).toBe(false);
  });

  it('hides owner-only quote refresh and onboarding actions for viewer seats', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const items = computeDashboardNextSteps({
      scopes: [
        makeScope({
          scope_code: 'SC-VIEW',
          viewer_role: 'viewer',
          deposit_paid: false,
          valid_until: '2026-12-01T00:00:00.000Z',
        }),
      ],
      invoices: [],
      unreadByScope: {},
      now,
    });

    expect(items).toEqual([]);
  });
});
