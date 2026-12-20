import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DiscoveryBriefPanel } from '../DiscoveryBriefPanel';
import type { ClientScope } from '@/lib/clientOrder';

function makeFdeScope(status: 'intake' | 'ready_for_review' | 'confirmed'): ClientScope {
  return {
    id: 'scope-1',
    scope_code: 'SCOPE-777',
    company_name: 'Acme Ops',
    base_engine: '48-Hour Problem Diagnosis',
    features: [],
    brand_asset: 'Not Applicable',
    maintenance_plan: 'Self-Managed (30-Day Warranty)',
    total_cost_inr: 20000,
    total_cost_usd: 300,
    currency: 'INR',
    timeline: '48 hours after fit review',
    status: 'Draft Proposal',
    deposit_paid: true,
    created_at: '2026-12-20T00:00:00Z',
    discovery: {
      mode: 'fde',
      phase: status === 'confirmed' ? 'pilot' : 'diagnosis',
      status,
      problem_statement: 'Sales spends two days building quotes manually from email threads.',
      current_workflow: 'AE collects info in email, copies to Sheets, formats in Word.',
      diagnosis_summary: status !== 'intake' ? 'Unstructured intake is the bottleneck.' : undefined,
      root_cause: status !== 'intake' ? 'Informal pricing rules.' : undefined,
      systems: [
        { name: 'HubSpot', kind: 'system_of_record', owner: 'Sales Ops', access_status: 'blocked', integration: 'REST API' },
      ],
      stakeholders: [{ name: 'Priya', role: 'VP Sales', authority: 'owner' }],
      success_metrics: [{ metric: 'Quote turnaround', baseline: '2 days', target: '< 2 hours' }],
      options: [{ label: 'Option A', approach: 'Structured form', effort: 'medium', risk: 'low' }],
      pilot_recommendation:
        status !== 'intake'
          ? { decision: 'pilot', summary: 'Automate quote drafts for top 20 SKUs.', estimated_duration: '3 weeks' }
          : undefined,
      unknowns: ['Check API rate limits'],
      assumptions: ['Read-only access suffices'],
      out_of_scope: ['Replacing HubSpot'],
    },
  };
}

describe('DiscoveryBriefPanel', () => {
  it('renders 5-step FDE stepper and confirms ready_for_review findings', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onNavOnboarding = vi.fn();
    render(
      <DiscoveryBriefPanel
        scope={makeFdeScope('ready_for_review')}
        onSaveDiscovery={onSave}
        onNavigateOnboarding={onNavOnboarding}
      />
    );

    expect(screen.getByText(/Diagnosis ready — review & confirm/i)).toBeDefined();
    expect(screen.getByText(/Diagnosis fee:/i)).toBeDefined();
    expect(screen.getByText(/Unstructured intake is the bottleneck/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Complete access in Onboarding/i }));
    expect(onNavOnboarding).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Confirm brief & findings/i }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'confirmed' }));
    });
  });

  it('allows append-only unknowns in confirmed state and hides mutation controls in readOnly mode', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { rerender } = render(
      <DiscoveryBriefPanel scope={makeFdeScope('confirmed')} onSaveDiscovery={onSave} />
    );

    const input = screen.getByLabelText(/Add Unknowns/i);
    fireEvent.change(input, { target: { value: 'Confirm DPA timing' } });
    fireEvent.click(input.parentElement!.querySelector('button')!);
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ unknowns: ['Check API rate limits', 'Confirm DPA timing'] })
      );
    });

    rerender(<DiscoveryBriefPanel scope={makeFdeScope('ready_for_review')} readOnly onSaveDiscovery={onSave} />);
    expect(screen.queryByRole('button', { name: /Confirm brief & findings/i })).toBeNull();
    expect(screen.queryByLabelText(/Add Unknowns/i)).toBeNull();
  });
});
