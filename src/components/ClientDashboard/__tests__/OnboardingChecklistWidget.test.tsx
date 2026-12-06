import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OnboardingChecklistWidget } from '@/components/ClientDashboard/OnboardingChecklistWidget';
import type { ClientScope } from '@/lib/clientOrder';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('OnboardingChecklistWidget', () => {
  it('renders async_kickoff_brief as checked and counted when legacy kickoff_call is true', () => {
    const legacyScope: ClientScope = {
      id: 'scope-legacy',
      scope_code: 'SCOPE-LEGACY',
      client_email: 'client@example.com',
      company_name: 'Legacy Co',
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
      onboarding_checklist: {
        kickoff_call: true,
      },
    };

    render(
      <OnboardingChecklistWidget
        scopes={[legacyScope]}
        activeScope={legacyScope}
        onUpdateScope={vi.fn()}
      />
    );

    const kickoffCheckbox = screen.getByRole('checkbox', {
      name: /Share the Async Kickoff Brief/i,
    }) as HTMLInputElement;
    expect(kickoffCheckbox.checked).toBe(true);
    expect(screen.getByText(/1 of \d+ Items Completed/i)).toBeDefined();
  });
});
