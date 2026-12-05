import { describe, expect, it } from 'vitest';
import { generateOnboardingChecklist, isOnboardingChecklistComplete } from '@/lib/onboardingChecklist';
import type { ClientScope } from '@/lib/clientOrder';

const baseScope: ClientScope = {
  id: 'scope-1',
  scope_code: 'SCOPE-12345',
  client_email: 'client@example.com',
  company_name: 'Acme',
  base_engine: 'Full-Stack SaaS MVP Core Engine',
  features: [],
  brand_asset: 'Standard',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
  total_cost_inr: 100000,
  total_cost_usd: 1200,
  currency: 'INR',
  timeline: 'Standard Turnaround',
  status: 'Draft Proposal',
  deposit_paid: false,
  created_at: '2026-12-01T00:00:00.000Z',
  onboarding_checklist: {},
};

describe('generateOnboardingChecklist', () => {
  it('asks for an async kickoff brief instead of a call', () => {
    const items = generateOnboardingChecklist(baseScope);
    const ids = items.map((item) => item.id);

    expect(ids).not.toContain('kickoff_call');
    const kickoff = items.find((item) => item.id === 'async_kickoff_brief');
    expect(kickoff?.isMandatory).toBe(true);
    expect(kickoff?.title.toLowerCase()).toContain('async');
  });

  it('does not require a phone number from the stakeholder contact', () => {
    const items = generateOnboardingChecklist(baseScope);
    const stakeholder = items.find((item) => item.id === 'stakeholder_contact');

    expect(stakeholder?.description.toLowerCase()).not.toContain('phone');
    expect(stakeholder?.placeholder?.toLowerCase()).not.toContain('phone');
  });
});

describe('isOnboardingChecklistComplete', () => {
  it('ignores payment milestones but requires every mandatory non-payment item', () => {
    const partial: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        brand_palette: 'Brand kit: https://example.com/brand',
        stakeholder_contact: 'Dana <dana@example.com>',
      },
    };
    expect(isOnboardingChecklistComplete(partial)).toBe(false);

    const complete: ClientScope = {
      ...partial,
      onboarding_checklist: {
        ...partial.onboarding_checklist,
        async_kickoff_brief: 'https://loom.com/share/abc',
      },
    };
    expect(isOnboardingChecklistComplete(complete)).toBe(true);
  });

  it('treats a legacy completed kickoff call as satisfying the async brief', () => {
    const legacy: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        brand_palette: 'Brand kit: https://example.com/brand',
        stakeholder_contact: 'Dana <dana@example.com>',
        kickoff_call: true,
      },
    };
    expect(isOnboardingChecklistComplete(legacy)).toBe(true);
  });
});
