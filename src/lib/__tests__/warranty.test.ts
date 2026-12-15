import { describe, it, expect } from 'vitest';
import { getWarrantyStatus } from '@/lib/warranty';
import type { ClientScope } from '@/lib/clientOrder';

function makeScope(overrides: Partial<ClientScope> = {}): ClientScope {
  return {
    id: 's1',
    scope_code: 'SC-W1',
    company_name: 'Acme',
    base_engine: 'SaaS Core',
    features: [],
    brand_asset: 'Ready',
    maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
    total_cost_inr: 100000,
    total_cost_usd: 1500,
    currency: 'INR',
    timeline: '4 Weeks',
    status: 'active',
    deposit_paid: true,
    created_at: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('getWarrantyStatus', () => {
  it('returns covered_by_retainer when maintenance_status is active', () => {
    const res = getWarrantyStatus(makeScope({ maintenance_status: 'active' }));
    expect(res.state).toBe('covered_by_retainer');
  });

  it('calculates active, expiring_soon, and expired states from handover_pack.warranty_ends_at', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    expect(
      getWarrantyStatus(makeScope({ handover_pack: { warranty_ends_at: '2026-12-30' } }), now)
        .state
    ).toBe('active');
    expect(
      getWarrantyStatus(makeScope({ handover_pack: { warranty_ends_at: '2026-12-20' } }), now)
    ).toMatchObject({ state: 'expiring_soon', daysRemaining: 6 });
    expect(
      getWarrantyStatus(makeScope({ handover_pack: { warranty_ends_at: '2026-12-10' } }), now)
    ).toMatchObject({ state: 'expired', daysRemaining: 0 });
  });

  it('derives 30-day warranty from balance_paid_at when live without explicit warranty_ends_at', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const res = getWarrantyStatus(
      makeScope({
        delivery_stage: 'live',
        balance_paid_at: '2026-11-20T00:00:00.000Z',
      }),
      now
    );
    expect(res.state).toBe('expiring_soon');
    expect(res.daysRemaining).toBe(5);
  });
});
