import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/components/ui/Portal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('lenis/react', () => ({
  useLenis: () => ({ stop: vi.fn(), start: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { SowSignoffModal } from '@/components/ClientDashboard/SowSignoffModal';
import type { ClientScope, DiscoveryBrief } from '@/lib/clientOrder';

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

const diagnosticScope = makeScope({
  scope_code: 'SCOPE-DIAG-1',
  base_engine: 'ai_strategy_audit',
  total_cost_inr: 20000,
  total_cost_usd: 300,
  payment_structure: '100%',
  discovery: { mode: 'fde', phase: 'diagnosis' } as DiscoveryBrief,
});

describe('SowSignoffModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('charges the full fee with no split selector for FDE diagnostic scopes', async () => {
    const onConfirmAndPay = vi.fn().mockResolvedValue(undefined);
    render(
      <SowSignoffModal
        scope={diagnosticScope}
        isOpen
        userEmail="client@example.com"
        onClose={vi.fn()}
        onConfirmAndPay={onConfirmAndPay}
      />
    );

    expect(screen.getByText(/Problem Diagnosis Sign-Off & Fee Authorization/i)).toBeInTheDocument();
    expect(screen.queryByText(/Select Payment Structure/i)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);

    // Full ₹20,000 diagnosis fee — never the 50% deposit.
    expect(screen.getByText(/Diagnosis Fee Due Now:/i)).toBeInTheDocument();
    expect(screen.getAllByText('₹20,000').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('₹10,000')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Pay Diagnosis Fee/i }));

    await waitFor(() => {
      expect(onConfirmAndPay).toHaveBeenCalledWith(diagnosticScope, '100%');
    });
  });

  it('keeps the 50/50 split selector and half deposit for standard scopes', async () => {
    const standardScope = makeScope({ total_cost_inr: 30000 });
    const onConfirmAndPay = vi.fn().mockResolvedValue(undefined);
    render(
      <SowSignoffModal
        scope={standardScope}
        isOpen
        userEmail="client@example.com"
        onClose={vi.fn()}
        onConfirmAndPay={onConfirmAndPay}
      />
    );

    expect(screen.getByText(/Digital SOW Proposal Sign-Off & Escrow Deposit/i)).toBeInTheDocument();
    expect(screen.getByText(/Select Payment Structure/i)).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByText('₹15,000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Pay Deposit/i }));

    await waitFor(() => {
      expect(onConfirmAndPay).toHaveBeenCalledWith(standardScope, '50/50');
    });
  });
});
