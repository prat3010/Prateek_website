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
import { StagingPreviewModal } from '@/components/ClientDashboard/StagingPreviewModal';
import {
  ScopeEditorModal,
  getInitialEngine,
  getInitialFeatures,
  getInitialMaintenance,
  isQuickServiceScope,
} from '@/components/ClientDashboard/ScopeEditorModal';
import ClientProjectCopilot from '@/components/ClientDashboard/ClientProjectCopilot';
import type { ClientScope, InvoiceEntity, ScopeChangeOrderEntity } from '@/lib/clientOrder';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { email: 'client@example.com' },
    getAccessToken: vi.fn(async () => 'token-123'),
  }),
}));

vi.mock('@/components/ProjectFiles/ProjectFilesPanel', () => ({
  ProjectFilesPanel: () => null,
}));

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

  it('resolves Quick Service scopes in ScopeEditorModal without falling back to Multi-Page Engine, saves drafts, and computes CO deltas', async () => {
    const quickScope = makeScope({
      scope_code: 'SCOPE-QS-1',
      base_engine: 'Quick Service: AI Chatbot Widget',
      features: ['AI Chatbot Widget'],
      brand_asset: 'Not Applicable (Existing Site)',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 20000,
      total_cost_usd: 250,
      // Stale standard featureIds should not resurrect unrelated features when scope.features is populated
      metadata: { engineId: 'quick_service', featureIds: ['auth', 'chatbot'] },
    });

    expect(isQuickServiceScope(quickScope)).toBe(true);
    expect(getInitialEngine(quickScope)).toBe('quick_service');
    expect(getInitialFeatures(quickScope)).toEqual(['chatbot']);

    const onSaveDraft = vi.fn().mockResolvedValue(true);
    const { unmount } = render(
      <ScopeEditorModal
        scope={quickScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={onSaveDraft}
        onSubmitChangeOrder={vi.fn()}
        isSubmittingChangeOrder={false}
      />
    );

    expect(screen.getByText('Quick Service Sprint')).toBeDefined();
    expect(screen.getByText('2. Quick Service Sprint Modules')).toBeDefined();

    // Add Core Web Vitals & Speed Optimization (₹25,000) -> ₹45,000 total
    const speedCheckbox = screen.getByLabelText(/Core Web Vitals & Speed Optimization/i) as HTMLInputElement;
    expect(speedCheckbox.checked).toBe(false);
    fireEvent.click(speedCheckbox);

    fireEvent.click(screen.getByRole('button', { name: /Save Updated Architecture/i }));
    await waitFor(() => {
      expect(onSaveDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          scope_code: 'SCOPE-QS-1',
          total_cost_inr: 45000,
          features: expect.arrayContaining(['AI Chatbot Widget', 'Core Web Vitals & Speed Optimization']),
          metadata: expect.objectContaining({
            engineId: 'quick_service',
            quickServiceIds: expect.arrayContaining(['chatbot', 'speed_optimization']),
          }),
        })
      );
    });
    unmount();

    // Deposit-paid Quick Service Change Order computes delta accurately
    const paidQuickScope = makeScope({
      ...quickScope,
      deposit_paid: true,
    });
    const onSubmitCO = vi.fn().mockResolvedValue(undefined);
    render(
      <ScopeEditorModal
        scope={paidQuickScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={vi.fn()}
        onSubmitChangeOrder={onSubmitCO}
        isSubmittingChangeOrder={false}
      />
    );

    fireEvent.click(screen.getByLabelText(/Core Web Vitals & Speed Optimization/i));
    fireEvent.click(screen.getByRole('button', { name: /Submit Phase 2 Change Order/i }));
    await waitFor(() => {
      expect(onSubmitCO).toHaveBeenCalledWith(
        paidQuickScope,
        ['Core Web Vitals & Speed Optimization'],
        [],
        25000,
        350
      );
    });
  });

  it('prevents removing all Quick Service modules in Change Order mode and matches single-item features cleanly', () => {
    const partialScope = makeScope({
      scope_code: 'SCOPE-QS-PARTIAL',
      base_engine: 'Quick Service: Technical SEO Audit & Fix',
      features: ['Audit'],
    });
    expect(getInitialFeatures(partialScope)).toEqual(['seo_audit']);

    const paidSingleQuickScope = makeScope({
      scope_code: 'SCOPE-QS-MIN',
      base_engine: 'Quick Service: AI Chatbot Widget',
      features: ['AI Chatbot Widget'],
      deposit_paid: true,
    });
    const onSubmitCO = vi.fn();
    render(
      <ScopeEditorModal
        scope={paidSingleQuickScope}
        isOpen={true}
        onClose={vi.fn()}
        onSaveDraft={vi.fn()}
        onSubmitChangeOrder={onSubmitCO}
        isSubmittingChangeOrder={false}
      />
    );

    // Uncheck the only quick service module -> Submit must be disabled with warning copy
    fireEvent.click(screen.getByLabelText(/AI Chatbot Widget/i));
    expect(screen.getByText(/Keep at least one quick service sprint module selected/i)).toBeDefined();
    const submitBtn = screen.getByRole('button', { name: /Submit Phase 2 Change Order/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    fireEvent.click(submitBtn);
    expect(onSubmitCO).not.toHaveBeenCalled();
  });

  it('matches CO invoice by exact invoice_id first without prefix collision on milestone_name', () => {
    const co1: ScopeChangeOrderEntity = {
      id: 'co-exact-1',
      scope_id: 'scope-test-1',
      change_order_number: 'CO-1',
      requested_by_email: 'client@example.com',
      added_features: ['Feature A'],
      removed_features: [],
      price_delta_inr: 15000,
      price_delta_usd: 200,
      status: 'invoiced',
      created_at: '2026-12-01T00:00:00.000Z',
    };
    const inv10: InvoiceEntity = {
      id: 'inv-10',
      invoice_number: 'INV-10',
      scope_id: 'scope-test-1',
      milestone_name: 'Phase 2 Change Order: CO-10',
      amount: 30000,
      currency: 'INR',
      payment_status: 'pending',
      created_at: '2026-12-01T00:00:00.000Z',
    };

    render(
      <ScopeCard
        scope={makeScope({ deposit_paid: true })}
        changeOrders={[co1]}
        invoices={[inv10]}
        onPayInvoice={vi.fn()}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    // CO-1 must NOT falsely match CO-10 invoice via substring
    expect(screen.queryByRole('button', { name: /Pay Change Order/i })).toBeNull();
  });

  it('renders inline Pay Change Order button on ScopeCard only for payable CO invoices and forwards click', () => {
    const coInvoiced: ScopeChangeOrderEntity = {
      id: 'co-pay-1',
      scope_id: 'scope-test-1',
      change_order_number: 'CO-SCOPE-TEST-1-01',
      requested_by_email: 'client@example.com',
      added_features: ['Core Web Vitals'],
      removed_features: [],
      price_delta_inr: 25000,
      price_delta_usd: 350,
      status: 'invoiced',
      invoice_id: 'inv-co-pay-1',
      created_at: '2026-12-01T00:00:00.000Z',
    };
    const coPaid: ScopeChangeOrderEntity = {
      ...coInvoiced,
      id: 'co-pay-2',
      change_order_number: 'CO-SCOPE-TEST-1-02',
      status: 'paid',
      invoice_id: 'inv-co-pay-2',
    };
    const pendingInvoice: InvoiceEntity = {
      id: 'inv-co-pay-1',
      invoice_number: 'INV-SCOPE-TEST-1-CO01',
      scope_id: 'scope-test-1',
      milestone_name: 'Phase 2 Change Order: CO-SCOPE-TEST-1-01',
      amount: 25000,
      currency: 'INR',
      payment_status: 'pending',
      created_at: '2026-12-01T00:00:00.000Z',
    };
    const paidInvoice: InvoiceEntity = {
      ...pendingInvoice,
      id: 'inv-co-pay-2',
      invoice_number: 'INV-SCOPE-TEST-1-CO02',
      payment_status: 'paid',
    };

    const onPayInvoice = vi.fn();
    render(
      <ScopeCard
        scope={makeScope({ deposit_paid: true })}
        changeOrders={[coInvoiced, coPaid]}
        invoices={[pendingInvoice, paidInvoice]}
        onPayInvoice={onPayInvoice}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    const payBtns = screen.getAllByRole('button', { name: /Pay Change Order/i });
    expect(payBtns).toHaveLength(1);
    fireEvent.click(payBtns[0]);
    expect(onPayInvoice).toHaveBeenCalledWith(pendingInvoice);
  });

  it('allows switching active scope in ClientProjectCopilot for multi-scope clients', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          answer: 'Second scope details',
          scope_code: 'SCOPE-2',
          citations: [],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchSpy);

    const scope1 = makeScope({ id: 's1', scope_code: 'SCOPE-1', company_name: 'Alpha Ltd' });
    const scope2 = makeScope({ id: 's2', scope_code: 'SCOPE-2', company_name: 'Beta Ltd' });

    render(<ClientProjectCopilot scopes={[scope1, scope2]} />);
    fireEvent.click(screen.getByRole('button', { name: /Open Client Project Copilot/i }));

    const select = screen.getByLabelText(/Scope:/i) as HTMLSelectElement;
    expect(select.value).toBe('SCOPE-1');
    fireEvent.change(select, { target: { value: 'SCOPE-2' } });

    const input = screen.getByLabelText(/Ask Project Copilot/i);
    fireEvent.change(input, { target: { value: 'What is my timeline?' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message to Project Copilot/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/client/copilot',
        expect.objectContaining({
          body: JSON.stringify({ query: 'What is my timeline?', scopeCode: 'SCOPE-2' }),
        })
      );
    });

    vi.unstubAllGlobals();
  });
});

describe('ProjectOwnershipPanel & clean-exit handover surface', () => {
  it('renders architecture decisions, service registry badges, handover names, care-log summary, and tab navigation', () => {
    const onNavigateTab = vi.fn();
    const scope = makeScope({
      deposit_paid: true,
      architecture_decisions: [
        {
          layer: 'Frontend & Hosting',
          choice: 'Next.js on Vercel',
          rationale: 'Managed deploys with static-first rendering.',
          est_monthly_cost: '$0–$20/mo',
        },
      ],
      service_registry: [
        {
          service: 'Domain',
          provider: 'Cloudflare',
          owner_email: 'ops@acme.com',
          plan_tier: 'Free',
          access_status: 'client_owned',
        },
        {
          service: 'Database',
          provider: 'Supabase',
          owner_email: 'ops@acme.com',
          plan_tier: 'Pro ($25/mo)',
          access_status: 'pending_transfer',
        },
      ],
      handover_pack: {
        env_var_names: ['NEXT_PUBLIC_SUPABASE_URL', 'RETRIEVER_API_URL'],
        rotation_notes: 'Rotate Supabase service keys quarterly.',
        warranty_ends_at: '2027-01-31',
        go_live_checklist: { ssl_active: true, webhooks_live: true },
        care_log_summary: {
          last_backup_check: '2026-12-01',
          last_dependency_audit: '2026-12-05',
          uptime_note: 'No incidents this cycle.',
        },
      },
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
        onNavigateTab={onNavigateTab}
      />
    );

    expect(screen.getByText('Frontend & Hosting')).toBeDefined();
    expect(screen.getByText('Next.js on Vercel')).toBeDefined();
    expect(screen.getByText(/Managed deploys with static-first rendering/i)).toBeDefined();
    expect(screen.getByText('Cloudflare')).toBeDefined();
    expect(screen.getByText('Client Owned')).toBeDefined();
    expect(screen.getByText('Pending Transfer')).toBeDefined();
    expect(screen.getAllByText('ops@acme.com').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('NEXT_PUBLIC_SUPABASE_URL')).toBeDefined();
    expect(screen.getByText(/Rotate Supabase service keys quarterly/i)).toBeDefined();
    expect(screen.getByText('2027-01-31')).toBeDefined();
    expect(screen.getByText('2026-12-01')).toBeDefined();
    expect(screen.getByText(/No incidents this cycle/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /View build log & weekly updates/i }));
    expect(onNavigateTab).toHaveBeenCalledWith('updates', 'SCOPE-TEST-1');

    const runbookBtn = screen.getByRole('button', { name: /Download Handover Runbook/i }) as HTMLButtonElement;
    expect(runbookBtn.disabled).toBe(false);
  });

  it('renders empty ownership states when no blueprint has been published yet', () => {
    render(
      <ScopeCard
        scope={makeScope({ deposit_paid: true })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Architecture blueprint will be published here once sprint starts/i)
    ).toBeDefined();
    expect(
      screen.getByText(/Service ownership registry will appear here once accounts are provisioned/i)
    ).toBeDefined();
    expect(screen.queryByText(/View build log & weekly updates/i)).toBeNull();
  });

  it('hides the ownership panel until the scope is signed or deposited', () => {
    render(
      <ScopeCard
        scope={makeScope()}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.queryByText(/Architecture & Ownership/i)).toBeNull();
  });

  it('enables the runbook when only the go-live checklist has progress', () => {
    render(
      <ScopeCard
        scope={makeScope({
          deposit_paid: true,
          handover_pack: { go_live_checklist: { ssl_active: true } },
        })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    const runbookBtn = screen.getByRole('button', { name: /Download Handover Runbook/i }) as HTMLButtonElement;
    expect(runbookBtn.disabled).toBe(false);
    expect(screen.getByText('SSL certificate active')).toBeDefined();
    expect(screen.getByText('Analytics verified')).toBeDefined();
  });

  it('renders the external blocker banner when paused and hides it when clear', () => {
    const { rerender } = render(
      <ScopeCard
        scope={makeScope({
          blocker_status: {
            state: 'waiting_on_client',
            reason: 'Awaiting Cloudflare collaborator invite.',
            since: '2026-12-10T12:00:00.000Z',
          },
        })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.getByText(/Sprint Paused — Waiting on Client Action/i)).toBeDefined();
    expect(screen.getByText(/Awaiting Cloudflare collaborator invite/i)).toBeDefined();
    expect(screen.getByText(/Since /i)).toBeDefined();

    rerender(
      <ScopeCard
        scope={makeScope({ blocker_status: { state: 'clear' } })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.queryByText(/Sprint Paused/i)).toBeNull();
  });
});

describe('StagingPreviewModal QA revision queue', () => {
  it('loads revisions, submits a new QA item, and verifies or reopens fixed items', async () => {
    const initialRevisions = [
      {
        id: 'rev-fixed-1',
        scope_id: 'scope-test-1',
        reported_by_email: 'client@example.com',
        area: 'Navbar',
        description: 'Spacing off on mobile.',
        reference_url: 'https://staging.example.com',
        status: 'fixed',
        round_number: 1,
        admin_note: 'Adjusted flex gap.',
        client_note: '',
        created_at: '2026-12-13T10:00:00.000Z',
        updated_at: '2026-12-13T11:00:00.000Z',
      },
    ];

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/client/qa-revisions') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ revisions: initialRevisions }), { status: 200 });
      }
      if (url === '/api/client/qa-revisions' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            revision: {
              id: 'rev-new-2',
              scope_id: 'scope-test-1',
              reported_by_email: 'client@example.com',
              area: body.area,
              description: body.description,
              reference_url: body.referenceUrl || '',
              status: 'open',
              round_number: 2,
              admin_note: '',
              client_note: '',
              created_at: '2026-12-13T12:00:00.000Z',
              updated_at: '2026-12-13T12:00:00.000Z',
            },
          }),
          { status: 201 }
        );
      }
      if (url === '/api/client/qa-revisions' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            revision: {
              ...initialRevisions[0],
              status: body.status,
              client_note: body.clientNote || '',
            },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const getAccessToken = vi.fn().mockResolvedValue('token-qa-123');
    render(
      <StagingPreviewModal
        scope={makeScope({ deposit_paid: true })}
        isOpen={true}
        onClose={vi.fn()}
        getAccessToken={getAccessToken}
      />
    );

    expect(await screen.findByText(/Round #1/i)).toBeDefined();
    expect(screen.getByText(/Adjusted flex gap/i)).toBeDefined();

    fireEvent.change(screen.getByLabelText(/QA affected area/i), {
      target: { value: 'Footer CTA' },
    });
    fireEvent.change(screen.getByLabelText(/QA revision description/i), {
      target: { value: 'Contrast too low in dark mode.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log QA Item/i }));

    expect(await screen.findByText(/Round #2/i)).toBeDefined();
    expect(screen.getByText(/Footer CTA/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Verify Fix/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/client/qa-revisions',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ id: 'rev-fixed-1', status: 'verified' }),
        })
      );
    });

    vi.unstubAllGlobals();
  });

  it('requires a reason before reopening a fixed QA revision and submits clientNote on reopen', async () => {
    const fixedRev = {
      id: 'rev-reopen-1',
      scope_id: 'scope-test-1',
      reported_by_email: 'client@example.com',
      area: 'Header Logo',
      description: 'Blurred on Retina.',
      reference_url: '',
      status: 'fixed',
      round_number: 1,
      admin_note: 'Swapped to SVG.',
      client_note: '',
      created_at: '2026-12-13T10:00:00.000Z',
      updated_at: '2026-12-13T11:00:00.000Z',
    };

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/client/qa-revisions') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ revisions: [fixedRev] }), { status: 200 });
      }
      if (url === '/api/client/qa-revisions' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            revision: { ...fixedRev, status: body.status, client_note: body.clientNote || '' },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchSpy);

    render(
      <StagingPreviewModal
        scope={makeScope({ deposit_paid: true })}
        isOpen={true}
        onClose={vi.fn()}
        getAccessToken={vi.fn().mockResolvedValue('token-qa-123')}
      />
    );

    expect(await screen.findByText(/Header Logo/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Reopen/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/add a brief reason/i);

    fireEvent.change(screen.getByLabelText(/Reopen reason for Header Logo/i), {
      target: { value: 'Still clipped in Safari.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Reopen/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/client/qa-revisions',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            id: 'rev-reopen-1',
            status: 'open',
            clientNote: 'Still clipped in Safari.',
          }),
        })
      );
    });

    vi.unstubAllGlobals();
  });

  it('shows Valid until badge for unexpired unsigned quotes, replaces CTA on expired unsigned quotes, and ignores expiry once signed', () => {
    const futureDate = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
    const pastDate = new Date(Date.now() - 2 * 86400 * 1000).toISOString();

    const { rerender } = render(
      <ScopeCard
        scope={makeScope({ valid_until: futureDate, deposit_paid: false })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );
    expect(screen.getByText(/Valid until /i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Sign SOW & Pay Deposit/i })).toBeDefined();

    rerender(
      <ScopeCard
        scope={makeScope({ valid_until: pastDate, deposit_paid: false })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );
    expect(screen.queryByText(/Valid until /i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Sign SOW & Pay Deposit/i })).toBeNull();
    const refreshLink = screen.getByRole('link', { name: /Quote Expired — Request Refresh/i });
    expect(refreshLink.getAttribute('href')).toBe('/scoping');

    // Signed-but-unpaid scope ignores past valid_until
    rerender(
      <ScopeCard
        scope={makeScope({
          valid_until: pastDate,
          signed_at: '2026-12-01T10:00:00.000Z',
          sow_hash: 'hash-signed',
          deposit_paid: false,
        })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );
    expect(screen.queryByRole('link', { name: /Quote Expired — Request Refresh/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Sign SOW & Pay Deposit/i })).toBeDefined();
  });

  it('renders Refer a Founder / Partner Commission card only when delivery_stage is live and is_fully_paid is true', () => {
    const { rerender } = render(
      <ScopeCard
        scope={makeScope({ deposit_paid: true, delivery_stage: 'staging', is_fully_paid: false })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );
    expect(screen.queryByText(/Refer a Founder \/ Partner Commission/i)).toBeNull();

    rerender(
      <ScopeCard
        scope={makeScope({
          deposit_paid: true,
          balance_paid: true,
          is_fully_paid: true,
          delivery_stage: 'live',
        })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );
    expect(screen.getByText(/Refer a Founder \/ Partner Commission/i)).toBeDefined();
    expect(screen.getByRole('link', { name: /Open Scoping Lab/i }).getAttribute('href')).toBe('/scoping');
    expect(screen.getByRole('link', { name: /Partner Agreement \(PDF\)/i }).getAttribute('href')).toBe(
      '/Middleman_Partnership_Agreement.pdf'
    );
  });

  it('formats date-only valid_until in UTC calendar day rather than shifting across negative offsets', () => {
    const expectedUtcLabel = new Date('2027-01-15T00:00:00.000Z').toLocaleDateString(undefined, {
      timeZone: 'UTC',
    });

    render(
      <ScopeCard
        scope={makeScope({ valid_until: '2027-01-15T00:00:00.000Z', deposit_paid: false })}
        changeOrders={[]}
        onOpenCustomizer={vi.fn()}
        onOpenSignoff={vi.fn()}
        onOpenProposalSuite={vi.fn()}
        onOpenStagingPreview={vi.fn()}
        onDeleteScope={vi.fn()}
      />
    );

    expect(screen.getByText(`Valid until ${expectedUtcLabel}`)).toBeDefined();
  });

  it('keeps focus inside StagingPreviewModal when parent re-renders with a new onClose reference', async () => {
    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ revisions: [] }), { status: 200 })
    ) as unknown as typeof fetch;

    try {
      const scope = makeScope({
        deposit_paid: true,
        delivery_stage: 'staging',
        deliverables: {
          id: 'deliv-1',
          scope_id: 'scope-test-1',
          created_at: '2026-10-20T10:00:00.000Z',
          staging_url: 'https://staging.example.com',
        },
      });

      const { rerender } = render(
        <StagingPreviewModal scope={scope} isOpen={true} onClose={() => {}} />
      );

      // Let initial 50ms close-button focus settle before focusing a control inside the modal
      await new Promise((resolve) => setTimeout(resolve, 75));

      const mobileBtn = screen.getByRole('button', { name: /Mobile/i });
      mobileBtn.focus();
      expect(document.activeElement).toBe(mobileBtn);

      rerender(<StagingPreviewModal scope={scope} isOpen={true} onClose={() => {}} />);

      await new Promise((resolve) => setTimeout(resolve, 75));
      expect(document.activeElement).toBe(mobileBtn);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
