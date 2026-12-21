import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const {
  mockPush,
  mockReplace,
  mockGetAccessToken,
  mockLoginWithPassword,
  mockLoginWithMagicLink,
  mockUpdatePassword,
  authState,
} = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
  mockGetAccessToken: vi.fn(async () => 'test-token'),
  mockLoginWithPassword: vi.fn(async () => {}),
  mockLoginWithMagicLink: vi.fn(async () => {}),
  mockUpdatePassword: vi.fn(async () => {}),
  authState: {
    user: {
      email: 'client@example.com',
      user_metadata: { full_name: 'Client User' },
    } as { email: string; user_metadata?: { full_name?: string } } | null,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => (
    <span role="img" aria-label={String(props.alt || '')} />
  ),
}));

vi.mock('framer-motion', () => ({
  motion: {
    span: ({
      children,
      ...rest
    }: React.HTMLAttributes<HTMLSpanElement> & Record<string, unknown>) => {
      const cleanProps = { ...rest };
      delete cleanProps.layoutId;
      delete cleanProps.transition;
      return <span {...cleanProps}>{children}</span>;
    },
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: authState.user,
    loading: false,
    logout: vi.fn(),
    loginWithGoogle: vi.fn(),
    loginWithPassword: mockLoginWithPassword,
    loginWithMagicLink: mockLoginWithMagicLink,
    updatePassword: mockUpdatePassword,
    getAccessToken: mockGetAccessToken,
  }),
}));

vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'azure' }),
}));

vi.mock('@/components/ui/WorkspaceSwitcher', () => ({
  WorkspaceSwitcher: () => <div data-testid="workspace-switcher" />,
}));

vi.mock('@/components/ui/Portal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('lenis/react', () => ({
  useLenis: () => ({ stop: vi.fn(), start: vi.fn() }),
}));

vi.mock('@number-flow/react', () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
}));

vi.mock('@/components/ClientDashboard/ClientProjectCopilot', () => ({
  default: () => null,
}));

vi.mock('@/components/ProjectFiles/ProjectFilesPanel', () => ({
  ProjectFilesPanel: () => null,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import ClientDashboardPage from '@/app/dashboard/page';
import { ScopeCard } from '@/components/ClientDashboard/ScopeCard';
import { InvoiceLedgerTable } from '@/components/ClientDashboard/InvoiceLedgerTable';
import { ScopeEditorModal } from '@/components/ClientDashboard/ScopeEditorModal';
import { OnboardingChecklistWidget } from '@/components/ClientDashboard/OnboardingChecklistWidget';
import type { ClientScope, InvoiceEntity, ScopeChangeOrderEntity } from '@/lib/clientOrder';

function makeScope(overrides: Partial<ClientScope> = {}): ClientScope {
  return {
    id: 'scope-1',
    scope_code: 'SCOPE-UX-1',
    client_email: 'client@example.com',
    company_name: 'Lumen Labs',
    base_engine: 'Full-Stack SaaS MVP Core Engine',
    features: [],
    brand_asset: 'I Have Everything Ready',
    maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
    total_cost_inr: 150000,
    total_cost_usd: 1800,
    currency: 'INR',
    timeline: '4-6 Weeks',
    payment_structure: '50/50',
    status: 'draft',
    delivery_stage: 'staging',
    deposit_paid: true,
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<InvoiceEntity> = {}): InvoiceEntity {
  return {
    id: 'inv-1',
    invoice_number: 'INV-2026-001',
    customer_name: 'Lumen Labs',
    customer_email: 'client@example.com',
    milestone_name: '50% Deposit',
    currency: 'INR',
    amount: 75000,
    line_items: [{ name: '50% Deposit', rate: 75000, quantity: 1, subtotal: 75000, tax_amount: 0, total: 75000 }],
    payment_status: 'paid',
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Client Dashboard UI/UX improvements', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/dashboard');
  });

  it('renders delivery pipeline stages, empty feature baseline message, and accessible delete button on ScopeCard', () => {
    const draftScope = makeScope({ deposit_paid: false, delivery_stage: 'architecture', features: [] });
    render(
      <ScopeCard
        scope={draftScope}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.getByText(/Delivery Pipeline/i)).toBeDefined();
    expect(screen.getByText('Architecture')).toBeDefined();
    expect(screen.getByText('Engineering')).toBeDefined();
    expect(screen.getByText('Staging & QA')).toBeDefined();
    expect(screen.getByText('Live Launch')).toBeDefined();
    expect(screen.getByText(/Core engine baseline only/i)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Delete Draft' })).toBeDefined();
  });

  it('renders invoice ledger summary strip and filters paid vs pending invoices', () => {
    const invoices = [
      makeInvoice({ id: 'inv-1', invoice_number: 'INV-001', amount: 50000, payment_status: 'paid' }),
      makeInvoice({ id: 'inv-2', invoice_number: 'INV-002', amount: 50000, payment_status: 'pending' }),
    ];

    render(
      <InvoiceLedgerTable
        invoices={invoices}
        isLoading={false}
        onDownloadPdf={vi.fn()}
        onPayInvoice={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByText(/Total Invoices/i)).toBeDefined();
    expect(screen.getByText(/Settled \(INR\)/i)).toBeDefined();
    expect(screen.getByText(/Pending \(INR\)/i)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Refresh Invoices' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Pending \/ Unpaid \(1\)/i }));
    expect(screen.queryByText('INV-001')).toBeNull();
    expect(screen.getByText('INV-002')).toBeDefined();
  });

  it('renders USD promo discount row in ScopeEditorModal when currency is USD', () => {
    const usdScope = makeScope({
      currency: 'USD',
      deposit_paid: false,
      metadata: {
        promoCode: {
          code: 'VIP100',
          discountType: 'fixed',
          discountValue: 100,
          discountAmountINR: 0,
          discountAmountUSD: 100,
        },
      },
    });

    render(
      <ScopeEditorModal
        scope={usdScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={vi.fn()}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    expect(screen.getByText(/Promo Discount \(VIP100\)/i)).toBeDefined();
  });

  it('supports overview strip navigation and WAI-ARIA keyboard tab switching on ClientDashboardPage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/profile')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(JSON.stringify({ scopes: [makeScope()] }), { status: 200 });
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [makeInvoice()] }), { status: 200 });
        }
        if (url.startsWith('/api/client/change-orders')) {
          return new Response(JSON.stringify({ changeOrders: [] }), { status: 200 });
        }
        if (url.startsWith('/api/notification-preferences')) {
          return new Response(
            JSON.stringify({
              preferences: {
                client_email: 'client@example.com',
                message_email: true,
                milestone_email: true,
                digest_email: true,
                updated_at: null,
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    // Overview strip renders read-only summary cards (no duplicate tab buttons)
    const overviewStrip = screen.getByLabelText('Workspace summary');
    expect(overviewStrip).toBeDefined();
    expect(overviewStrip.querySelectorAll('button').length).toBe(0);
    expect(screen.getByText(/Kickoff Readiness/i)).toBeDefined();

    const scopesTab = screen.getByRole('tab', { name: /Project Scopes/i });
    const onboardingTab = screen.getByRole('tab', { name: /Onboarding/i });
    const settingsTab = screen.getByRole('tab', { name: /Settings/i });

    expect(scopesTab.getAttribute('aria-selected')).toBe('true');

    // Keyboard navigation: ArrowRight moves to Onboarding
    fireEvent.keyDown(scopesTab, { key: 'ArrowRight' });
    expect(onboardingTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel')).toBeDefined();

    // End jumps to Settings
    await act(async () => {
      fireEvent.keyDown(onboardingTab, { key: 'End' });
    });
    expect(settingsTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/Profile & Subscription Settings/i)).toBeDefined();

    // Header should not duplicate Navbar's Sign Out button or WorkspaceSwitcher links
    expect(screen.queryByRole('button', { name: /Sign Out/i })).toBeNull();
    expect(screen.queryByTestId('workspace-switcher')).toBeNull();
    expect(screen.getByRole('link', { name: /New Scope/i })).toBeDefined();
  });

  it('renders clean empty state when user has no project scopes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(JSON.stringify({ scopes: [] }), { status: 200 });
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    expect(screen.getByText(/No Project Scopes Found/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Go to Scoping Lab/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Open Retriever AI Studio/i })).toBeDefined();
  });

  it('aggregates mixed-currency (INR + USD) invoices accurately in overview strip and InvoiceLedgerTable and excludes cancelled invoices from Pending', async () => {
    const invoices: InvoiceEntity[] = [
      makeInvoice({ id: 'inv-1', invoice_number: 'INV-INR-1', currency: 'INR', amount: 50000, payment_status: 'paid' }),
      makeInvoice({ id: 'inv-2', invoice_number: 'INV-USD-1', currency: 'USD', amount: 600, payment_status: 'issued' }),
      makeInvoice({ id: 'inv-3', invoice_number: 'INV-CANC-1', currency: 'USD', amount: 900, payment_status: 'cancelled' }),
    ];

    render(
      <InvoiceLedgerTable
        invoices={invoices}
        isLoading={false}
        onDownloadPdf={vi.fn()}
        onPayInvoice={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getAllByText('₹50,000').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('$600.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('CANCELLED')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Pending \/ Unpaid \(1\)/i }));
    expect(screen.queryByText('INV-INR-1')).toBeNull();
    expect(screen.queryByText('INV-CANC-1')).toBeNull();
    expect(screen.getByText('INV-USD-1')).toBeDefined();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(
            JSON.stringify({
              scopes: [
                makeScope({ scope_code: 'SCOPE-USD', currency: 'USD' }),
                makeScope({ id: 'scope-2', scope_code: 'SCOPE-INR', currency: 'INR' }),
              ],
            }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    const summary = screen.getByLabelText('Workspace summary');
    expect(summary.textContent).toContain('₹50,000');
    expect(summary.textContent).toContain('$600');
    expect(summary.textContent).toContain('#SCOPE-USD');
  });

  it('renders roving tabIndex on dashboard tabs, change order removed features, and cancelled retainer state', async () => {
    const changeOrder: ScopeChangeOrderEntity = {
      id: 'co-1',
      scope_id: 'scope-1',
      change_order_number: 'CO-01',
      requested_by_email: 'client@example.com',
      added_features: ['AI Search'],
      removed_features: ['Legacy Blog'],
      price_delta_inr: 15000,
      price_delta_usd: 200,
      status: 'rejected',
      created_at: '2026-12-02T00:00:00.000Z',
    };

    const { container } = render(
      <ScopeCard
        scope={makeScope({ delivery_stage: 'staging', maintenance_status: 'cancelled' })}
        changeOrders={[changeOrder]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.getByText('Retainer Cancelled')).toBeDefined();
    expect(screen.getByText('+AI Search')).toBeDefined();
    expect(screen.getByText('-Legacy Blog')).toBeDefined();
    expect(screen.getByText('REJECTED')).toBeDefined();

    const track = container.querySelector('[class*="pipelineTrackProgress"]') as HTMLElement | null;
    expect(track?.style.width).toBe('50%');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(JSON.stringify({ scopes: [makeScope()] }), { status: 200 });
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    const scopesTab = screen.getByRole('tab', { name: /Project Scopes/i });
    const onboardingTab = screen.getByRole('tab', { name: /Onboarding/i });
    expect(scopesTab.getAttribute('tabindex')).toBe('0');
    expect(onboardingTab.getAttribute('tabindex')).toBe('-1');
  });

  it('disables empty paid-scope Change Order submission and enables with delta when features change', () => {
    const paidScope = makeScope({ deposit_paid: true, features: [] });
    render(
      <ScopeEditorModal
        scope={paidScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={vi.fn()}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /Submit Phase 2 Change Order/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const firstCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.click(firstCheckbox);

    expect(submitBtn.disabled).toBe(false);
    expect(screen.getByText(/Change Order Net Delta/i)).toBeDefined();
  });

  it('exposes accessible progressbar attributes on OnboardingChecklistWidget and traps Tab inside ClientProjectCopilot even when Send is disabled', async () => {
    const scope = makeScope({ deposit_paid: false, features: [] });
    render(
      <OnboardingChecklistWidget
        scopes={[scope]}
        activeScope={scope}
        onUpdateScope={vi.fn()}
      />
    );

    const progress = screen.getByRole('progressbar', { name: /Onboarding readiness/i });
    expect(progress.getAttribute('aria-valuemin')).toBe('0');
    expect(progress.getAttribute('aria-valuemax')).toBe('100');

    // Also test ClientProjectCopilot focus trap when Send button is disabled (empty input)
    const ActualCopilotModule = await vi.importActual<typeof import('@/components/ClientDashboard/ClientProjectCopilot')>(
      '@/components/ClientDashboard/ClientProjectCopilot'
    );
    const RealCopilot = ActualCopilotModule.default;
    render(<RealCopilot />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Client Project Copilot' }));
    const closeBtn = screen.getByRole('button', { name: 'Close Project Copilot' });
    const input = screen.getByLabelText(/Ask Project Copilot/i);
    const sendBtn = screen.getByRole('button', { name: 'Send message to Project Copilot' }) as HTMLButtonElement;

    expect(sendBtn.disabled).toBe(true);
    input.focus();
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
  });

  it('scopes transparent section rule in globals.css to portfolio sections and keeps WorkspaceSwitcher inline without duplicate email badge', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const globalsCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );
    expect(globalsCss).not.toMatch(/^main section,\s*\nfooter\s*\{/m);
    expect(globalsCss).toContain(
      'main section:is(#home, #about, #capabilities, #deployments, #resume, #playground, #blog, #contact)'
    );

    const ActualSwitcherModule = await vi.importActual<typeof import('@/components/ui/WorkspaceSwitcher')>(
      '@/components/ui/WorkspaceSwitcher'
    );
    const RealWorkspaceSwitcher = ActualSwitcherModule.WorkspaceSwitcher;
    render(<RealWorkspaceSwitcher active="dashboard" variant="inline" />);
    expect(screen.getByRole('link', { name: /Client Portal/i })).toBeDefined();
    expect(screen.getByRole('link', { name: /Retriever Studio/i })).toBeDefined();
    expect(screen.queryByText('client@example.com')).toBeNull();
  });

  it('keeps NotificationPreferencesPanel toggle contrast-safe in Noir, Copilot badges AA-compliant, Lenis isolated on scrollable panels, and /rag/app switcher inline', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const notifCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ClientDashboard/NotificationPreferencesPanel.module.css'),
      'utf8'
    );
    expect(notifCss).toContain('background: var(--border-muted);');
    expect(notifCss).toContain('background: var(--app-btn-primary-text);');
    expect(notifCss).not.toContain('background: var(--color-border);');

    const copilotCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ClientDashboard/ClientProjectCopilot.module.css'),
      'utf8'
    );
    expect(copilotCss).toContain('color: var(--badge-active-text);');
    expect(copilotCss).not.toMatch(/\.citationBadge\s*\{[^}]*color:\s*var\(--color-primary\)/);

    const ragAppSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/rag/app/page.tsx'),
      'utf8'
    );
    expect(ragAppSource).toContain('<WorkspaceSwitcher active="rag" variant="inline" />');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            messages: [],
            files: [
              {
                id: 'file-1',
                file_name: 'brand-kit.pdf',
                mime_type: 'application/pdf',
                size_bytes: 2048,
                uploaded_by_role: 'client',
                uploaded_by_email: 'client@example.com',
                created_at: '2026-12-01T00:00:00.000Z',
                signed_url: 'https://example.com/signed.pdf',
              },
            ],
            events: [],
            approvals: [],
          }),
          { status: 200 }
        )
      )
    );

    const { ProjectMessagesPanel } = await import('@/components/ClientDashboard/ProjectMessagesPanel');
    const { ProjectFilesPanel } = await vi.importActual<typeof import('@/components/ProjectFiles/ProjectFilesPanel')>(
      '@/components/ProjectFiles/ProjectFilesPanel'
    );
    const { ProjectUpdatesPanel } = await import('@/components/ClientDashboard/ProjectUpdatesPanel');

    const scopeA = makeScope({ scope_code: 'SCOPE-A', company_name: 'Alpha Co' });
    const scopeB = makeScope({ id: 'scope-2', scope_code: 'SCOPE-B', company_name: 'Beta Co' });

    let msgContainer!: HTMLElement;
    await act(async () => {
      ({ container: msgContainer } = render(
        <ProjectMessagesPanel scopes={[scopeA]} getAccessToken={mockGetAccessToken} />
      ));
    });
    expect(msgContainer.querySelector('[role="log"]')?.hasAttribute('data-lenis-prevent')).toBe(true);

    let filesContainer!: HTMLElement;
    await act(async () => {
      ({ container: filesContainer } = render(
        <ProjectFilesPanel scopeCode="SCOPE-A" getAccessToken={mockGetAccessToken} />
      ));
    });
    expect(filesContainer.querySelector('ul')?.hasAttribute('data-lenis-prevent')).toBe(true);

    const { rerender } = render(
      <ProjectUpdatesPanel scopes={[scopeA, scopeB]} getAccessToken={mockGetAccessToken} />
    );
    const select = screen.getByLabelText('Project') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'SCOPE-B' } });
    const firstBox = screen.getAllByRole('checkbox')[0] as HTMLInputElement;
    fireEvent.click(firstBox);
    expect(firstBox.checked).toBe(true);

    // If SCOPE-B is removed and falls back to SCOPE-A, checklist state must reset
    await act(async () => {
      rerender(<ProjectUpdatesPanel scopes={[scopeA]} getAccessToken={mockGetAccessToken} />);
    });
    expect((screen.getAllByRole('checkbox')[0] as HTMLInputElement).checked).toBe(false);
  });

  it('supports removing promos on unpaid drafts, locks promos after deposit_paid, and shows promo badge on ScopeCard', async () => {
    const unpaidPromoScope = makeScope({
      deposit_paid: false,
      currency: 'INR',
      metadata: {
        promoCode: {
          code: 'TESTFIVE',
          discountType: 'fixed_price',
          discountValue: 5,
          discountAmountINR: 149995,
          discountAmountUSD: 0,
          promoCurrency: 'INR',
        },
      },
    });
    const onSaveDraft = vi.fn().mockResolvedValue(true);

    const { unmount } = render(
      <ScopeEditorModal
        scope={unpaidPromoScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={onSaveDraft}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    expect(screen.getAllByText(/TESTFIVE/i).length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: /Remove Promo/i }));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Updated Architecture/i }));
    });

    expect(onSaveDraft).toHaveBeenCalledTimes(1);
    const savedPayload = onSaveDraft.mock.calls[0][0];
    expect(savedPayload.metadata).not.toHaveProperty('promoCode');
    expect(savedPayload.metadata).not.toHaveProperty('appliedPromoCode');
    unmount();

    // Paid scope must lock promo editing cleanly
    const paidPromoScope = makeScope({
      deposit_paid: true,
      currency: 'INR',
      total_cost_inr: 5,
      metadata: unpaidPromoScope.metadata,
    });

    const { unmount: unmountPaid } = render(
      <ScopeEditorModal
        scope={paidPromoScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={vi.fn()}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    expect(screen.getByText(/Contracted Promo: TESTFIVE \(Fixed total ₹5\)/i)).toBeDefined();
    expect(screen.queryByRole('button', { name: /Apply Code/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove Promo/i })).toBeNull();
    unmountPaid();

    // ScopeCard renders applied promo pill
    render(
      <ScopeCard
        scope={paidPromoScope}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );
    expect(screen.getByText(/Promo: TESTFIVE \(Fixed total ₹5\)/i)).toBeDefined();
  });

  it('renders Google, Email + Password, Magic Link, and fallback copy on dashboard login gate', () => {
    authState.user = null;
    try {
      render(<ClientDashboardPage />);

      expect(screen.getByRole('button', { name: /Sign in with Google/i })).toBeDefined();
      expect(screen.getByLabelText(/Work or Personal Email/i)).toBeDefined();
      expect(screen.getByLabelText(/^Password$/i)).toBeDefined();
      expect(screen.getByRole('button', { name: /Sign In with Password/i })).toBeDefined();
      expect(screen.getByRole('button', { name: /Send Magic Link/i })).toBeDefined();
      expect(
        screen.getByText(/Link expired\? Request a fresh Magic Link or set a password\./i)
      ).toBeDefined();
    } finally {
      authState.user = {
        email: 'client@example.com',
        user_metadata: { full_name: 'Client User' },
      };
    }
  });

  it('shows optional password setup banner when ?setup_password=1 is present and saves password', async () => {
    const prevUrl = window.location.href;
    window.history.replaceState({}, '', '/dashboard?setup_password=1');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ scopes: [], invoices: [] }),
    });

    try {
      render(<ClientDashboardPage />);

      const pwInput = await screen.findByLabelText(/New workspace password/i);
      fireEvent.change(pwInput, { target: { value: 'StrongPass123!' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Set Password/i }));
      });

      expect(mockUpdatePassword).toHaveBeenCalledWith('StrongPass123!');
    } finally {
      window.history.replaceState({}, '', prevUrl);
    }
  });

  it('aborts SOW checkout before calling create-razorpay-order when save-scope fails, and reads error_description on /dashboard', async () => {
    const { toast } = await import('sonner');
    const prevUrl = window.location.href;
    window.history.replaceState({}, '', '/dashboard?error=access_denied&error_description=Magic+link+expired');

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/client/get-scopes') {
        return {
          ok: true,
          json: async () => ({
            scopes: [
              makeScope({
                scope_code: 'SCOPE-EXP-UI',
                deposit_paid: false,
                signed_at: undefined,
                sow_hash: undefined,
                valid_until: '2099-01-01T00:00:00.000Z',
              }),
            ],
          }),
        };
      }
      if (url === '/api/client/save-scope') {
        return {
          ok: false,
          status: 410,
          json: async () => ({ code: 'QUOTE_EXPIRED', error: 'Quote expired server-side.' }),
        };
      }
      if (url === '/api/client/get-invoices') {
        return { ok: true, json: async () => ({ invoices: [] }) };
      }
      if (url.startsWith('/api/client/change-orders')) {
        return { ok: true, json: async () => ({ changeOrders: [] }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    global.fetch = fetchMock;

    try {
      render(<ClientDashboardPage />);

      await act(async () => {});

      expect(toast.error).toHaveBeenCalledWith('Authentication Notice: Magic link expired');
      expect(window.location.search).toBe('');

      const signBtn = await screen.findByRole('button', { name: /Sign SOW & Pay Deposit/i });
      fireEvent.click(signBtn);

      const checkbox = screen.getByRole('checkbox', { name: /confirm acceptance/i });
      fireEvent.click(checkbox);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Confirm & Pay Deposit/i }));
      });

      expect(fetchMock).toHaveBeenCalledWith('/api/client/save-scope', expect.anything());
      expect(fetchMock).not.toHaveBeenCalledWith('/api/client/create-razorpay-order', expect.anything());
      expect(toast.error).toHaveBeenCalledWith('Quote expired server-side.');
    } finally {
      window.history.replaceState({}, '', prevUrl);
    }
  });

  it('enforces client vs admin delete permissions in ProjectFilesPanel and embeds it in OnboardingChecklistWidget', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        return new Response(JSON.stringify({ deleted: true, id: 'f-client' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          files: [
            {
              id: 'f-client',
              file_name: 'client-logo.png',
              mime_type: 'image/png',
              size_bytes: 1024,
              uploaded_by_role: 'client',
              uploaded_by_email: 'client@example.com',
              created_at: '2026-12-10T00:00:00.000Z',
              signed_url: 'https://example.com/client-logo.png',
            },
            {
              id: 'f-admin',
              file_name: 'final-handover.zip',
              mime_type: 'application/zip',
              size_bytes: 2048,
              uploaded_by_role: 'admin',
              uploaded_by_email: 'prateeqsharma@gmail.com',
              created_at: '2026-12-11T00:00:00.000Z',
              signed_url: 'https://example.com/final-handover.zip',
            },
          ],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { ProjectFilesPanel } = await vi.importActual<typeof import('@/components/ProjectFiles/ProjectFilesPanel')>(
      '@/components/ProjectFiles/ProjectFilesPanel'
    );

    let unmount!: () => void;
    await act(async () => {
      ({ unmount } = render(
        <ProjectFilesPanel scopeCode="SCOPE-DEL" getAccessToken={mockGetAccessToken} viewerRole="client" />
      ));
    });

    expect(await screen.findByLabelText('Delete client-logo.png')).toBeInTheDocument();
    expect(screen.queryByLabelText('Delete final-handover.zip')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Delete client-logo.png'));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/files?fileId=f-client',
      expect.objectContaining({ method: 'DELETE' })
    );
    await waitFor(() => {
      expect(screen.queryByText('client-logo.png')).not.toBeInTheDocument();
    });
    unmount();

    await act(async () => {
      render(<ProjectFilesPanel scopeCode="SCOPE-DEL" getAccessToken={mockGetAccessToken} viewerRole="admin" />);
    });
    expect(await screen.findByLabelText('Delete client-logo.png')).toBeInTheDocument();
    expect(screen.getByLabelText('Delete final-handover.zip')).toBeInTheDocument();

    // Note: OnboardingChecklistWidget renders ProjectFilesPanel (mocked at top of this file) when getAccessToken is passed.
    const fs = await import('node:fs');
    const path = await import('node:path');
    const onboardingSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ClientDashboard/OnboardingChecklistWidget.tsx'),
      'utf8'
    );
    expect(onboardingSource).toContain('<ProjectFilesPanel');
    expect(onboardingSource).toContain('getAccessToken');
  });

  it('supports ?tab= deep-linking, unread Messages tab badge clearing on read, and semantic coBadge tokens', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dashboardCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/dashboard/dashboard.module.css'),
      'utf8'
    );
    expect(dashboardCss).toContain('.tabBadgeUnread');
    expect(dashboardCss).not.toContain('color: #d97706;');
    expect(dashboardCss).not.toContain('color: #2563eb;');

    const prevUrl = window.location.href;
    window.history.replaceState({}, '', '/dashboard?tab=invoices');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(
            JSON.stringify({
              scopes: [makeScope({ scope_code: 'SCOPE-UX-1' })],
            }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
        }
        if (url === '/api/messages?unread=true') {
          return new Response(
            JSON.stringify({ unreadCount: 2, byScope: { 'SCOPE-UX-1': 2 } }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/messages?scopeCode=')) {
          return new Response(JSON.stringify({ messages: [] }), { status: 200 });
        }
        if (url === '/api/messages' && init?.method === 'PATCH') {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    try {
      await act(async () => {
        render(<ClientDashboardPage />);
      });

      const invoicesTab = screen.getByRole('tab', { name: /Invoices/i });
      expect(invoicesTab.getAttribute('aria-selected')).toBe('true');

      const unreadBadge = await screen.findByLabelText('2 unread');
      expect(unreadBadge).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('tab', { name: /Messages/i }));
      });

      await waitFor(() => {
        expect(screen.queryByLabelText('2 unread')).not.toBeInTheDocument();
      });
    } finally {
      window.history.replaceState({}, '', prevUrl);
    }
  });

  it('renders ActionRequiredBanner, Warranty Countdown, Team Access, 1-click Quote Refresh, and Change Order visual diff', async () => {
    const expiredWarrantyScope = makeScope({
      scope_code: 'SCOPE-WAR',
      delivery_stage: 'live',
      deposit_paid: true,
      balance_paid: true,
      is_fully_paid: true,
      handover_pack: {
        warranty_ends_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      },
    });
    const expiredQuoteScope = makeScope({
      id: 'scope-exp-1',
      scope_code: 'SCOPE-EXP',
      deposit_paid: false,
      delivery_stage: 'architecture',
      valid_until: '2026-01-01T00:00:00.000Z',
    });
    const onRequestRefresh = vi.fn();
    const onOpenCollab = vi.fn();

    const { unmount } = render(
      <>
        <ScopeCard
          scope={expiredWarrantyScope}
          changeOrders={[]}
          onOpenCustomizer={vi.fn()}
          onOpenSignoff={vi.fn()}
          onOpenProposalSuite={vi.fn()}
          onOpenStagingPreview={vi.fn()}
          onDeleteScope={vi.fn()}
          onOpenCollaborators={onOpenCollab}
        />
        <ScopeCard
          scope={expiredQuoteScope}
          changeOrders={[]}
          onOpenCustomizer={vi.fn()}
          onOpenSignoff={vi.fn()}
          onOpenProposalSuite={vi.fn()}
          onOpenStagingPreview={vi.fn()}
          onDeleteScope={vi.fn()}
          onRequestQuoteRefresh={onRequestRefresh}
        />
      </>
    );

    expect(screen.getByText(/Warranty Expiring in/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Handover Bundle \(\.zip\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Team Access/i }));
    expect(onOpenCollab).toHaveBeenCalledWith(expiredWarrantyScope);

    fireEvent.click(screen.getByRole('button', { name: /Request Quote Refresh/i }));
    expect(onRequestRefresh).toHaveBeenCalledWith(expiredQuoteScope);
    unmount();

    // Verify Change Order visual diff comparison card in ScopeEditorModal
    render(
      <ScopeEditorModal
        scope={makeScope({ deposit_paid: true, features: [] })}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={vi.fn()}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    const firstCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.click(firstCheckbox);
    expect(screen.getByLabelText(/Change order scope comparison/i)).toBeInTheDocument();
    expect(screen.getByText(/Contracted Baseline/i)).toBeInTheDocument();
    expect(screen.getByText(/Proposed Stack/i)).toBeInTheDocument();
  });

  it('syncs ?tab= and ?scope= to URL, lifts selectedScopeCode across tabs, and opens Messages files shortcut from ScopeCard', async () => {
    const scopeA = makeScope({ id: 's-a', scope_code: 'SCOPE-ALPHA', company_name: 'Alpha Co' });
    const scopeB = makeScope({ id: 's-b', scope_code: 'SCOPE-BETA', company_name: 'Beta Co' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(JSON.stringify({ scopes: [scopeA, scopeB] }), { status: 200 });
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
        }
        if (url.startsWith('/api/client/change-orders')) {
          return new Response(JSON.stringify({ changeOrders: [] }), { status: 200 });
        }
        if (url === '/api/messages?unread=true') {
          return new Response(JSON.stringify({ unreadCount: 0, byScope: {} }), { status: 200 });
        }
        return new Response(JSON.stringify({ messages: [], events: [], approvals: [] }), { status: 200 });
      })
    );

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    // Click the ScopeCard files shortcut on the second scope (SCOPE-BETA)
    const fileShortcuts = screen.getAllByRole('button', { name: /Open project files & attachments/i });
    expect(fileShortcuts).toHaveLength(2);
    await act(async () => {
      fireEvent.click(fileShortcuts[1]);
    });

    expect(window.location.search).toContain('tab=messages');
    expect(window.location.search).toContain('scope=SCOPE-BETA');
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('SCOPE-BETA');

    // Switch to Onboarding tab — lifted selectedScopeCode carries over
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: /Onboarding/i }));
    });
    expect(window.location.search).toContain('tab=onboarding');
    expect((screen.getByLabelText(/Select project scope/i) as HTMLSelectElement).value).toBe('SCOPE-BETA');

    // Switch to Build Log tab — lifted selectedScopeCode carries over
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: /Build Log/i }));
    });
    expect(window.location.search).toContain('tab=updates');
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('SCOPE-BETA');
  });

  it('uses a themed confirmation modal (not window.confirm) to cancel an active subscription', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const activeSubScope = makeScope({
      scope_code: 'SCOPE-SUB-1',
      maintenance_plan: 'Standard Care',
      maintenance_status: 'active',
      maintenance_subscription_id: 'sub_123',
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/client/get-scopes')) {
        return new Response(JSON.stringify({ scopes: [activeSubScope] }), { status: 200 });
      }
      if (url.startsWith('/api/client/get-invoices')) {
        return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
      }
      if (url === '/api/client/cancel-razorpay-subscription') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/dashboard?tab=settings');

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    fireEvent.click(screen.getByRole('button', { name: /Cancel Subscription/i }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Cancel Recurring Subscription\?/i)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Confirm Cancellation/i }));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/client/cancel-razorpay-subscription',
        expect.objectContaining({ method: 'POST' })
      );
    });
    confirmSpy.mockRestore();
  });

  it('auto-collapses Onboarding profile form when company and phone exist and renders compact unpaid draft retainer on ScopeCard', () => {
    const filledScope = makeScope({
      company_name: 'Filled Corp',
      client_phone: '+91 98765 43210',
      deposit_paid: false,
      delivery_stage: 'architecture',
    });

    const { unmount } = render(
      <OnboardingChecklistWidget
        scopes={[filledScope]}
        activeScope={filledScope}
        onUpdateScope={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /Save Details/i })).toBeNull();
    expect(screen.getByText(/Filled Corp/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Edit details/i }));
    expect(screen.getByRole('button', { name: /Save Details/i })).toBeInTheDocument();
    unmount();

    render(
      <ScopeCard
        scope={filledScope}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    // Stage badge appears once (not duplicated in Delivery Pipeline header)
    expect(screen.getAllByText('Phase 1: Architecture Blueprint')).toHaveLength(1);
    // Unpaid draft renders compact retainer row instead of full SLA grid
    expect(screen.queryByText(/Monthly Maintenance & SLA Retainer/i)).toBeNull();
    expect(screen.getByText(/Care Retainer:/i)).toBeInTheDocument();
  });

  it('passes scope_code on ScopeCard updates navigation and keeps cancel modal focused while request is in flight', async () => {
    const onNavigateTab = vi.fn();
    const activeScope = makeScope({
      scope_code: 'SCOPE-FOCUS-2',
      deposit_paid: true,
      maintenance_status: 'active',
      maintenance_subscription_id: 'sub_focus_2',
    });

    const { unmount } = render(
      <ScopeCard
        scope={activeScope}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
        onNavigateTab={onNavigateTab}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /View build log & weekly updates/i }));
    expect(onNavigateTab).toHaveBeenCalledWith('updates', 'SCOPE-FOCUS-2');
    unmount();

    let resolveCancel!: (res: Response) => void;
    const cancelPromise = new Promise<Response>((r) => {
      resolveCancel = r;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/client/get-scopes')) {
          return new Response(JSON.stringify({ scopes: [activeScope] }), { status: 200 });
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
        }
        if (url === '/api/client/cancel-razorpay-subscription') {
          return cancelPromise;
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );
    window.history.replaceState({}, '', '/dashboard?tab=settings');

    await act(async () => {
      render(<ClientDashboardPage />);
    });

    const openBtn = screen.getByRole('button', { name: /Cancel Subscription/i });
    openBtn.focus();
    fireEvent.click(openBtn);

    const dialog = screen.getByRole('dialog');
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });
    const confirmBtn = screen.getByRole('button', { name: /Confirm Cancellation/i });
    confirmBtn.focus();
    fireEvent.click(confirmBtn);

    // While in flight, Escape must NOT dismiss and focus must NOT be yanked back to openBtn
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.activeElement).not.toBe(openBtn);
    expect(dialog.contains(document.activeElement)).toBe(true);

    await act(async () => {
      resolveCancel(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
