import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/components/ui/Portal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('lenis/react', () => ({
  useLenis: () => ({ stop: vi.fn(), start: vi.fn() }),
}));

vi.mock('@number-flow/react', () => ({
  default: ({ value, format }: { value: number; format?: { currency?: string } }) => (
    <span>
      {format?.currency === 'USD' ? `$${value}` : `₹${value}`}
    </span>
  ),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { ScopeCard, getMaintenanceMeta } from '@/components/ClientDashboard/ScopeCard';
import { ScopeEditorModal, getInitialMaintenance } from '@/components/ClientDashboard/ScopeEditorModal';
import type { ClientScope } from '@/lib/clientOrder';

function makeScope(overrides: Partial<ClientScope> = {}): ClientScope {
  return {
    id: 'scope-test-1',
    scope_code: 'SCOPE-TEST-1',
    client_email: 'client@example.com',
    company_name: 'Test Corp',
    base_engine: 'Landing Page Core Engine',
    features: [],
    brand_asset: 'I Have Everything Ready',
    maintenance_plan: 'Self-Managed (30-Day Warranty)',
    total_cost_inr: 30000,
    total_cost_usd: 400,
    currency: 'INR',
    timeline: '4-6 Weeks',
    payment_structure: '50/50',
    status: 'draft',
    deposit_paid: false,
    created_at: '2026-10-20T10:00:00.000Z',
    ...overrides,
  };
}

describe('ScopeCard & ScopeEditorModal self-managed care plan & signed-unpaid revision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves legacy "Self-Managed (30-Day Warranty)" to the ₹0/$0 self plan instead of Basic Care', () => {
    const meta = getMaintenanceMeta('Self-Managed (30-Day Warranty)', 'INR');
    expect(meta.id).toBe('self');
    expect(meta.hasPrice).toBe(false);
    expect(meta.planId).toBe('');
    expect(meta.price).toContain('0');

    expect(getInitialMaintenance(makeScope())).toBe('self');
  });

  it('renders ₹0 care retainer and Revise Signed Draft badge/action for signed-but-unpaid scopes', () => {
    const scope = makeScope({
      signed_at: '2026-10-20T10:30:00.000Z',
      sow_hash: 'abc123',
      deposit_paid: false,
    });

    render(
      <ScopeCard
        scope={scope}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.getByText(/SOW Signed/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Revise Signed Draft/i })).toBeDefined();
    expect(screen.queryByText(/₹5,000/)).toBeNull();
  });

  it('shows signature-void notice and passes resetSignature: true when saving a signed-but-unpaid draft', async () => {
    const onSaveDraft = vi.fn().mockResolvedValue(true);
    const onClose = vi.fn();
    const scope = makeScope({
      signed_at: '2026-10-20T10:30:00.000Z',
      sow_hash: 'abc123',
      deposit_paid: false,
      onboarding_checklist: {
        sow_accepted: true,
        signed_at: '2026-10-20T10:30:00.000Z',
        signed_by_email: 'client@example.com',
      },
    });

    render(
      <ScopeEditorModal
        scope={scope}
        isOpen={true}
        onClose={onClose}
        onSaveDraft={onSaveDraft}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    expect(screen.getByText(/SOW Signed \(Deposit Unpaid\)/i)).toBeDefined();
    const saveBtn = screen.getByRole('button', { name: /Void Signature & Save Revised Draft/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onSaveDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          scope_code: 'SCOPE-TEST-1',
          resetSignature: true,
          onboarding_checklist: expect.objectContaining({
            sow_accepted: false,
          }),
        })
      );
      const passedArg = onSaveDraft.mock.calls[0]?.[0];
      expect(passedArg?.onboarding_checklist?.signed_at).toBeUndefined();
      expect(onClose).toHaveBeenCalled();
    });
  });
});
