import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

  it('collects ownership details through plain text inputs with a collaborator-first security note', () => {
    const scope: ClientScope = {
      id: 'scope-ownership',
      scope_code: 'SCOPE-OWNERSHIP',
      client_email: 'client@example.com',
      company_name: 'Acme',
      base_engine: 'High-Converting Landing Page Engine',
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

    render(
      <OnboardingChecklistWidget
        scopes={[scope]}
        activeScope={scope}
        onUpdateScope={vi.fn()}
      />
    );

    const dnsInput = screen.getByLabelText(
      /Domain Name & Purchase \/ Registrar Details reference/i
    ) as HTMLInputElement;
    const ownershipInput = screen.getByLabelText(
      /Service Ownership Email & Collaborator Access reference/i
    ) as HTMLInputElement;

    expect(dnsInput.type).toBe('text');
    expect(ownershipInput.type).toBe('text');
    expect(screen.queryByText(/encrypted at rest/i)).toBeNull();
    expect(screen.queryByText(/show secret/i)).toBeNull();
    expect(screen.getAllByText(/Security rule: Never paste raw API keys or passwords/i).length).toBeGreaterThan(0);
  });

  it('lets clients mark content_copy_source as copy to follow in Week 1 via button click', () => {
    const onUpdateScope = vi.fn().mockResolvedValue(true);
    const scope: ClientScope = {
      id: 'scope-copy',
      scope_code: 'SCOPE-COPY',
      client_email: 'client@example.com',
      company_name: 'Acme',
      base_engine: 'High-Converting Landing Page Engine',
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

    render(
      <OnboardingChecklistWidget
        scopes={[scope]}
        activeScope={scope}
        onUpdateScope={onUpdateScope}
      />
    );

    const weekOneBtn = screen.getByRole('button', {
      name: /Will provide copy in Project Files during Week 1/i,
    });
    fireEvent.click(weekOneBtn);

    expect(onUpdateScope).toHaveBeenCalledWith(
      expect.objectContaining({
        scope_code: 'SCOPE-COPY',
        onboarding_checklist: expect.objectContaining({
          content_copy_source: true,
        }),
      })
    );
  });

  it('pre-fills taste_references from scope.inspiration_links when note is empty and mirrors saved value to inspiration_links without writing checklist.inspiration_links', async () => {
    const onUpdateScope = vi.fn().mockResolvedValue(true);
    const scope: ClientScope = {
      id: 'scope-taste',
      scope_code: 'SCOPE-TASTE',
      client_email: 'client@example.com',
      company_name: 'Taste Co',
      base_engine: 'High-Converting Landing Page Engine',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 100000,
      total_cost_usd: 1200,
      currency: 'INR',
      timeline: 'Standard Turnaround',
      status: 'Draft Proposal',
      deposit_paid: false,
      inspiration_links: 'https://linear.app, https://stripe.com',
      created_at: '2026-12-01T00:00:00.000Z',
      onboarding_checklist: {},
    };

    render(
      <OnboardingChecklistWidget
        scopes={[scope]}
        activeScope={scope}
        onUpdateScope={onUpdateScope}
      />
    );

    const tasteInput = screen.getByRole('textbox', {
      name: /Share 2–3 Websites\/Apps You Love & Visual Vibe/i,
    }) as HTMLInputElement;
    expect(tasteInput.value).toBe('https://linear.app, https://stripe.com');

    fireEvent.change(tasteInput, {
      target: { value: 'https://vercel.com — Minimal Bold Dark' },
    });

    const card = tasteInput.closest('div')?.parentElement?.parentElement;
    const saveBtn = card?.querySelector('button');
    expect(saveBtn).toBeDefined();
    fireEvent.click(saveBtn!);

    await waitFor(() => {
      expect(onUpdateScope).toHaveBeenCalledTimes(1);
      expect(saveBtn?.disabled).toBe(false);
    });
    const updatedArg = onUpdateScope.mock.calls[0][0] as ClientScope;
    expect(updatedArg.inspiration_links).toBe('https://vercel.com — Minimal Bold Dark');
    expect(updatedArg.onboarding_checklist?.taste_references_note).toBe(
      'https://vercel.com — Minimal Bold Dark'
    );
    expect(updatedArg.onboarding_checklist?.taste_references).toBe(true);
    expect(updatedArg.onboarding_checklist).not.toHaveProperty('inspiration_links');
  });

  it('checks milestone_beta when beta_paid is true and clears item completion when a saved note is emptied', async () => {
    const onUpdateScope = vi.fn().mockResolvedValue(true);
    const betaPaidScope: ClientScope = {
      id: 'scope-beta-clear',
      scope_code: 'SCOPE-BETA-CLEAR',
      client_email: 'client@example.com',
      company_name: 'Beta Clear Co',
      base_engine: 'Full-Stack SaaS MVP Core Engine',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 100000,
      total_cost_usd: 1200,
      currency: 'INR',
      timeline: 'Standard Turnaround',
      payment_structure: '40/30/30',
      status: 'Deposit Confirmed',
      delivery_stage: 'engineering',
      deposit_paid: true,
      beta_paid: true,
      created_at: '2026-12-01T00:00:00.000Z',
      onboarding_checklist: {
        dns_access: true,
        dns_access_note: 'Cloudflare ops@acme.com',
      },
    };

    render(
      <OnboardingChecklistWidget
        scopes={[betaPaidScope]}
        activeScope={betaPaidScope}
        onUpdateScope={onUpdateScope}
      />
    );

    const betaCheckbox = screen.getByRole('checkbox', {
      name: /Pay 30% Beta Milestone Balance/i,
    }) as HTMLInputElement;
    expect(betaCheckbox.checked).toBe(true);

    const dnsInput = screen.getByLabelText(
      /Domain Name & Purchase \/ Registrar Details reference/i
    ) as HTMLInputElement;
    fireEvent.change(dnsInput, { target: { value: '' } });

    const saveButtons = screen.getAllByRole('button', { name: /Save Link/i });
    fireEvent.click(saveButtons[0]);

    await waitFor(() => {
      expect(onUpdateScope).toHaveBeenCalledTimes(1);
    });
    const updatedArg = onUpdateScope.mock.calls[0][0] as ClientScope;
    expect(updatedArg.onboarding_checklist?.dns_access_note).toBe('');
    expect(updatedArg.onboarding_checklist?.dns_access).toBe(false);
  });

  it('does not show saved toast when onUpdateScope explicitly returns false', async () => {
    const { toast } = await import('sonner');
    vi.mocked(toast.success).mockClear();
    const onUpdateScope = vi.fn().mockResolvedValue(false);
    const scope: ClientScope = {
      id: 'scope-fail-save',
      scope_code: 'SCOPE-FAIL',
      client_email: 'client@example.com',
      company_name: 'Fail Co',
      base_engine: 'High-Converting Landing Page Engine',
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

    render(
      <OnboardingChecklistWidget
        scopes={[scope]}
        activeScope={scope}
        onUpdateScope={onUpdateScope}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Save Details/i }));
    await waitFor(() => {
      expect(onUpdateScope).toHaveBeenCalledTimes(1);
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('locks diagnostic_fee as a non-manual financial item and reflects deposit_paid', () => {
    const baseScope: ClientScope = {
      id: 'scope-fde-diag',
      scope_code: 'SCOPE-DIAG1',
      client_email: 'client@example.com',
      company_name: 'Ops Co',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      brand_asset: 'Not Applicable',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 20000,
      total_cost_usd: 300,
      currency: 'INR',
      timeline: '48 hours after fit review',
      status: 'Draft Proposal',
      deposit_paid: false,
      discovery: {
        mode: 'fde',
        phase: 'diagnosis',
        status: 'intake',
        problem_statement: 'Manual quoting slows sales deals down significantly.',
        current_workflow: 'Copy-pasting requirements from email to spreadsheets.',
        systems: [],
        stakeholders: [],
        success_metrics: [],
        unknowns: [],
        assumptions: [],
        out_of_scope: [],
      },
      created_at: '2026-12-20T00:00:00.000Z',
      onboarding_checklist: {},
    };

    const { rerender } = render(
      <OnboardingChecklistWidget
        scopes={[baseScope]}
        activeScope={baseScope}
        onUpdateScope={vi.fn()}
      />
    );

    const feeCheckbox = screen.getByRole('checkbox', {
      name: /Pay 100% Upfront Problem Diagnosis Fee/i,
    }) as HTMLInputElement;
    expect(feeCheckbox.disabled).toBe(true);
    expect(feeCheckbox.checked).toBe(false);
    expect(screen.getByText(/Milestone Payment Required/i)).toBeDefined();

    rerender(
      <OnboardingChecklistWidget
        scopes={[{ ...baseScope, deposit_paid: true }]}
        activeScope={{ ...baseScope, deposit_paid: true }}
        onUpdateScope={vi.fn()}
      />
    );
    const paidCheckbox = screen.getByRole('checkbox', {
      name: /Pay 100% Upfront Problem Diagnosis Fee/i,
    }) as HTMLInputElement;
    expect(paidCheckbox.checked).toBe(true);
    expect(screen.getByText(/Settled & Verified/i)).toBeDefined();
  });
});
