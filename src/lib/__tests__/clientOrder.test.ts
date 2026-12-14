import { describe, expect, it, vi } from 'vitest';
import {
  dbToClientScope,
  isQuoteExpired,
  saveScopeSchema,
  type ClientOrderRow,
} from '@/lib/clientOrder';

const baseRow: ClientOrderRow = {
  scope_code: 'SCOPE-10001',
  company_name: 'Acme Test Corp',
  base_engine: 'Full-Stack Web Engine',
  brand_asset: 'Standard',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
};

describe('dbToClientScope ownership contracts', () => {
  it('maps architecture, service registry, handover, blocker and maintenance fields', () => {
    const scope = dbToClientScope({
      ...baseRow,
      maintenance_subscription_id: 'sub_care_123',
      maintenance_status: 'active',
      maintenance_current_period_end: '2027-02-01T00:00:00.000Z',
      architecture_decisions: [
        {
          layer: 'Frontend & Hosting',
          choice: 'Next.js on Vercel',
          rationale: 'Static-first rendering with managed deploys.',
          est_monthly_cost: '$0–$20/mo direct to Vercel',
        },
      ],
      service_registry: [
        {
          service: 'Domain',
          provider: 'Cloudflare',
          owner_email: 'ops@acme.com',
          plan_tier: 'Free',
          access_status: 'client_owned',
          account_url: 'https://dash.cloudflare.com',
        },
      ],
      handover_pack: {
        env_var_names: ['NEXT_PUBLIC_SUPABASE_URL'],
        go_live_checklist: { ssl_active: true },
      },
      valid_until: '2027-01-31T00:00:00.000Z',
      blocker_status: {
        state: 'waiting_on_client',
        reason: 'Awaiting DNS access',
        since: '2026-12-12T00:00:00.000Z',
      },
      inspiration_links: 'https://example.com/inspiration',
      hosting_ownership: 'client_owned',
      deliverables: {
        id: 'deliv-1',
        scope_id: 'scope-1',
        staging_url: 'https://staging.example.com',
        created_at: '2026-12-12T00:00:00.000Z',
      },
    });

    expect(scope.maintenance_subscription_id).toBe('sub_care_123');
    expect(scope.maintenance_status).toBe('active');
    expect(scope.maintenance_current_period_end).toBe('2027-02-01T00:00:00.000Z');
    expect(scope.architecture_decisions).toHaveLength(1);
    expect(scope.service_registry?.[0].access_status).toBe('client_owned');
    expect(scope.handover_pack?.env_var_names).toEqual(['NEXT_PUBLIC_SUPABASE_URL']);
    expect(scope.valid_until).toBe('2027-01-31T00:00:00.000Z');
    expect(scope.blocker_status).toEqual({
      state: 'waiting_on_client',
      reason: 'Awaiting DNS access',
      since: '2026-12-12T00:00:00.000Z',
    });
    expect(scope.inspiration_links).toBe('https://example.com/inspiration');
    expect(scope.hosting_ownership).toBe('client_owned');
    expect(scope.deliverables?.staging_url).toBe('https://staging.example.com');
  });

  it('falls back to safe defaults when ownership fields are absent', () => {
    const scope = dbToClientScope(baseRow);

    expect(scope.architecture_decisions).toEqual([]);
    expect(scope.service_registry).toEqual([]);
    expect(scope.handover_pack).toEqual({});
    expect(scope.valid_until).toBeNull();
    expect(scope.blocker_status).toEqual({ state: 'clear' });
    expect(scope.maintenance_status).toBeUndefined();
    expect(scope.maintenance_subscription_id).toBeUndefined();
    expect(scope.maintenance_current_period_end).toBeUndefined();
  });

  it('normalizes an unknown blocker state to clear', () => {
    const scope = dbToClientScope({
      ...baseRow,
      blocker_status: { state: 'unknown_state' },
    });

    expect(scope.blocker_status).toEqual({ state: 'clear' });
  });
});

describe('saveScopeSchema ownership contracts', () => {
  it('accepts camelCase ownership fields and normalizes targetClientEmail', () => {
    const result = saveScopeSchema.safeParse({
      scopeCode: 'SCOPE-10001',
      architectureDecisions: [
        {
          layer: 'Database & Auth',
          choice: 'Supabase',
          rationale: 'Managed Postgres with row-level security.',
          est_monthly_cost: '$0–$25/mo',
        },
      ],
      serviceRegistry: [
        {
          service: 'GitHub',
          provider: 'GitHub',
          owner_email: 'ops@acme.com',
          plan_tier: 'Free',
          access_status: 'shared_collaborator',
        },
      ],
      handoverPack: { env_var_names: ['SUPABASE_URL'] },
      validUntil: '2027-01-31T00:00:00.000Z',
      blockerStatus: { state: 'waiting_on_third_party', reason: 'KYC review' },
      targetClientEmail: '  Client@Example.COM ',
    });

    if (!result.success) throw new Error(result.error.message);

    expect(result.data.architectureDecisions).toHaveLength(1);
    expect(result.data.serviceRegistry?.[0].service).toBe('GitHub');
    expect(result.data.handoverPack?.env_var_names).toEqual(['SUPABASE_URL']);
    expect(result.data.validUntil).toBe('2027-01-31T00:00:00.000Z');
    expect(result.data.blockerStatus).toEqual({
      state: 'waiting_on_third_party',
      reason: 'KYC review',
    });
    expect(result.data.targetClientEmail).toBe('client@example.com');
  });

  it('accepts snake_case aliases', () => {
    const result = saveScopeSchema.safeParse({
      scopeCode: 'SCOPE-10001',
      architecture_decisions: [],
      service_registry: [],
      handover_pack: {},
      valid_until: null,
      blocker_status: { state: 'clear' },
    });

    if (!result.success) throw new Error(result.error.message);

    expect(result.data.architectureDecisions).toEqual([]);
    expect(result.data.serviceRegistry).toEqual([]);
    expect(result.data.handoverPack).toEqual({});
    expect(result.data.validUntil).toBeNull();
    expect(result.data.blockerStatus).toEqual({ state: 'clear' });
  });

  it('returns undefined when ownership fields are absent', () => {
    const result = saveScopeSchema.safeParse({ scopeCode: 'SCOPE-10001' });

    if (!result.success) throw new Error(result.error.message);

    expect(result.data.architectureDecisions).toBeUndefined();
    expect(result.data.serviceRegistry).toBeUndefined();
    expect(result.data.handoverPack).toBeUndefined();
    expect(result.data.validUntil).toBeUndefined();
    expect(result.data.blockerStatus).toBeUndefined();
    expect(result.data.targetClientEmail).toBeUndefined();
  });

  it('rejects an invalid validUntil date string', () => {
    const result = saveScopeSchema.safeParse({
      scopeCode: 'SCOPE-10001',
      validUntil: 'not-a-date',
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((issue) => issue.field === 'validUntil')).toBe(true);
  });

  it('rejects unknown blocker states and reasons over 500 characters', () => {
    const unknownState = saveScopeSchema.safeParse({
      scopeCode: 'SCOPE-10001',
      blockerStatus: { state: 'paused' },
    });
    expect(unknownState.success).toBe(false);

    const longReason = saveScopeSchema.safeParse({
      scopeCode: 'SCOPE-10001',
      blockerStatus: { state: 'waiting_on_client', reason: 'x'.repeat(501) },
    });
    expect(longReason.success).toBe(false);
    if (longReason.success) return;
    expect(longReason.error.issues.some((issue) => issue.field === 'blockerStatus.reason')).toBe(true);
  });

  it('rejects non-array architecture decisions', () => {
    const result = saveScopeSchema.safeParse({
      scopeCode: 'SCOPE-10001',
      architectureDecisions: 'not-an-array',
    });

    expect(result.success).toBe(false);
  });
});

describe('isQuoteExpired', () => {
  it('treats date-only and midnight-UTC dates as valid through the end of that UTC day', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
      expect(isQuoteExpired({ valid_until: '2026-12-20' })).toBe(false);
      expect(isQuoteExpired({ valid_until: '2026-12-20T00:00:00.000Z' })).toBe(false);
      expect(isQuoteExpired({ valid_until: '2026-12-20T00:00:00+00:00' })).toBe(false);
      expect(isQuoteExpired({ valid_until: '2026-12-20T10:00:00.000Z' })).toBe(true);

      vi.setSystemTime(new Date('2026-12-21T00:00:00.000Z'));
      expect(isQuoteExpired({ valid_until: '2026-12-20' })).toBe(true);
      expect(isQuoteExpired({ valid_until: '2026-12-20T00:00:00.000Z' })).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
