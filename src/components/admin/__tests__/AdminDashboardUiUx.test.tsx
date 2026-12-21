import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';

const { mockLenisStop, mockLenisStart } = vi.hoisted(() => ({
  mockLenisStop: vi.fn(),
  mockLenisStart: vi.fn(),
}));

vi.mock('lenis/react', () => ({
  useLenis: () => ({ stop: mockLenisStop, start: mockLenisStart }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { email: 'prateeqsharma@gmail.com', user_metadata: { full_name: 'Prateek Sharma' } },
    loading: false,
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
    getAccessToken: vi.fn().mockResolvedValue('mock-admin-token'),
  }),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: (email?: string | null) => email === 'prateeqsharma@gmail.com',
}));

vi.mock('@/components/ui/Portal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('framer-motion', () => ({
  m: {
    span: ({ children, ...props }: React.HTMLAttributes<HTMLSpanElement>) => (
      <span {...props}>{children}</span>
    ),
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import AdminControlCenter from '@/app/admin/page';
import { ClientsLedgerTab } from '@/components/admin/ClientsLedgerTab';
import { MessagesInboxTab } from '@/components/admin/MessagesInboxTab';
import { OutreachQueueTab } from '@/components/admin/OutreachQueueTab';
import { IntakeLeadsTab } from '@/components/admin/IntakeLeadsTab';
import { SubscribersTab } from '@/components/admin/SubscribersTab';

describe('Admin Dashboard UI/UX audit regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/admin');
  });

  it('defines all referenced classes and semantic tokens without dark-only hexes or undefined vars', () => {
    const adminCss = fs.readFileSync(path.resolve('src/app/admin/admin.module.css'), 'utf8');
    expect(adminCss).toContain('.clientCard');
    expect(adminCss).toContain('.emptyIcon');
    expect(adminCss).toContain('.emptyTitle');
    expect(adminCss).toContain('.emptySubtitle');
    expect(adminCss).toContain(':focus-visible');
    expect(adminCss).toContain('padding: 5.5rem 1.5rem 4rem;');
    expect(adminCss).not.toContain('background-color: var(--badge-success-text)');
    expect(adminCss).not.toContain('#00E676');

    const clientsTsx = fs.readFileSync(
      path.resolve('src/components/admin/ClientsLedgerTab.tsx'),
      'utf8'
    );
    const intakeTsx = fs.readFileSync(
      path.resolve('src/components/admin/IntakeLeadsTab.tsx'),
      'utf8'
    );
    expect(clientsTsx).not.toContain('var(--color-accent)');
    expect(clientsTsx).not.toContain('var(--border-color)');
    expect(intakeTsx).not.toContain('var(--border-color)');
    expect(intakeTsx).not.toContain('#cbd5e1');
  });

  it('supports WAI-ARIA tablist roles, roving tabIndex, and ArrowRight navigation', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ leads: [], scopes: [], allInvoices: [], subscribers: [], traces: [] }),
    });

    render(<AdminControlCenter />);

    const tablist = await screen.findByRole('tablist', { name: /admin sections/i });
    expect(tablist).toBeInTheDocument();

    const prospectsTab = screen.getByRole('tab', { name: /^outreach/i });
    const clientsTab = screen.getByRole('tab', { name: /client scopes/i });
    expect(prospectsTab).toHaveAttribute('tabindex', '0');
    expect(clientsTab).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(prospectsTab, { key: 'ArrowRight' });
    expect(clientsTab).toHaveAttribute('aria-selected', 'true');
    expect(clientsTab).toHaveAttribute('tabindex', '0');
    expect(prospectsTab).toHaveAttribute('tabindex', '-1');
  });

  it('renders removed_features, negative price deltas, and <th scope="col"> in ClientsLedgerTab', () => {
    const clients = [
      {
        id: 'scope-1',
        scope_code: 'SCOPE-101',
        company_name: 'Acme Corp',
        currency: 'USD',
        total_cost_usd: 4500,
        delivery_stage: 'engineering',
        deposit_paid: true,
        change_orders: [
          {
            id: 'co-1',
            scope_id: 'scope-1',
            change_order_number: 'CO-01',
            requested_by_email: 'client@acme.com',
            added_features: ['Analytics'],
            removed_features: ['Legacy Blog'],
            price_delta_inr: -16000,
            price_delta_usd: -200,
            status: 'pending',
            created_at: '2026-12-01T00:00:00Z',
          },
        ],
      },
    ];
    const allInvoices = [
      {
        id: 'inv-1',
        invoice_number: 'INV-101',
        amount: 2250,
        currency: 'USD',
        payment_status: 'paid',
        milestone_name: 'Deposit',
        customer_email: 'client@acme.com',
        created_at: '2026-12-01T00:00:00Z',
      },
    ];

    render(
      <ClientsLedgerTab
        fetchClientScopes={vi.fn()}
        clients={clients}
        allInvoices={allInvoices}
        stageEdits={{}}
        setStageEdits={vi.fn()}
        paymentEdits={{}}
        setPaymentEdits={vi.fn()}
        maintenanceEdits={{}}
        setMaintenanceEdits={vi.fn()}
        deliverableEdits={{}}
        setDeliverableEdits={vi.fn()}
        ownershipEdits={{}}
        setOwnershipEdits={vi.fn()}
        allotEdits={{}}
        setAllotEdits={vi.fn()}
        allottingScopeCode={null}
        handleAllotScope={vi.fn()}
        qaRevisions={{}}
        setQaRevisions={vi.fn()}
        qaLoadingScopeCode={null}
        qaSavingId={null}
        fetchQaRevisions={vi.fn()}
        handleUpdateQaRevision={vi.fn()}
        savingScopeCode={null}
        handleSaveScopeAdmin={vi.fn()}
        actionLoadingCoId={null}
        handleChangeOrderAction={vi.fn()}
      />
    );

    expect(screen.getByText(/\+Analytics/)).toBeInTheDocument();
    expect(screen.getByText(/-Legacy Blog/)).toBeInTheDocument();
    expect(screen.getByText('-$200')).toBeInTheDocument();

    const headers = screen.getAllByRole('columnheader');
    expect(headers.length).toBe(6);
    headers.forEach((th) => expect(th).toHaveAttribute('scope', 'col'));
  });

  it('renders the Ownership, Architecture & Go-Live editor with inline JSON validation', () => {
    function OwnershipEditorHarness() {
      const [edits, setEdits] = React.useState<Record<string, unknown>>({});
      return (
        <ClientsLedgerTab
          fetchClientScopes={vi.fn()}
          clients={[client]}
          allInvoices={[]}
          stageEdits={{}}
          setStageEdits={vi.fn()}
          paymentEdits={{}}
          setPaymentEdits={vi.fn()}
          maintenanceEdits={{}}
          setMaintenanceEdits={vi.fn()}
          deliverableEdits={{}}
          setDeliverableEdits={vi.fn()}
          ownershipEdits={edits}
          setOwnershipEdits={setEdits}
          allotEdits={{}}
          setAllotEdits={vi.fn()}
          allottingScopeCode={null}
          handleAllotScope={vi.fn()}
          qaRevisions={{}}
          setQaRevisions={vi.fn()}
          qaLoadingScopeCode={null}
          qaSavingId={null}
          fetchQaRevisions={vi.fn()}
          handleUpdateQaRevision={vi.fn()}
          savingScopeCode={null}
          handleSaveScopeAdmin={vi.fn()}
          actionLoadingCoId={null}
          handleChangeOrderAction={vi.fn()}
        />
      );
    }

    const client = {
      id: 'scope-ownership-1',
      scope_code: 'SCOPE-OWN-1',
      company_name: 'Acme Ownership',
      currency: 'INR',
      total_cost_inr: 100000,
      architecture_decisions: [
        {
          layer: 'Frontend & Hosting',
          choice: 'Next.js on Vercel',
          rationale: 'Managed deploys with static-first rendering.',
          est_monthly_cost: '$0–$20/mo',
        },
      ],
      service_registry: [],
      handover_pack: {
        env_var_names: ['NEXT_PUBLIC_SUPABASE_URL'],
        go_live_checklist: { ssl_active: true },
      },
      valid_until: '2027-01-31T00:00:00.000Z',
      created_at: '2026-12-01T00:00:00Z',
    };

    render(<OwnershipEditorHarness />);

    fireEvent.click(screen.getByText(/Ownership, Architecture & Go-Live/i));

    expect(screen.getByLabelText(/Architecture decisions \(JSON array\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Service & ownership registry \(JSON array\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Environment variable names \(one per line/i)).toHaveValue(
      'NEXT_PUBLIC_SUPABASE_URL'
    );
    expect(screen.getByLabelText(/Quote valid until/i)).toHaveValue('2027-01-31');
    expect(screen.getByLabelText(/SSL certificate active/i)).toBeChecked();

    fireEvent.change(screen.getByLabelText(/Architecture decisions \(JSON array\)/i), {
      target: { value: '{not json' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/Architecture decisions is not valid JSON/i);
  });

  it('renders blocker status controls and QA revision triage actions in ClientsLedgerTab', () => {
    function TriageHarness() {
      const [edits, setEdits] = React.useState<Record<string, unknown>>({});
      return (
        <ClientsLedgerTab
          fetchClientScopes={vi.fn()}
          clients={[
            {
              id: 'scope-qa-1',
              scope_code: 'SCOPE-QA-1',
              company_name: 'QA Corp',
              currency: 'INR',
              total_cost_inr: 50000,
              blocker_status: { state: 'waiting_on_client', reason: 'Awaiting DNS' },
              created_at: '2026-12-01T00:00:00Z',
            },
          ]}
          allInvoices={[]}
          stageEdits={{}}
          setStageEdits={vi.fn()}
          paymentEdits={{}}
          setPaymentEdits={vi.fn()}
          maintenanceEdits={{}}
          setMaintenanceEdits={vi.fn()}
          deliverableEdits={{}}
          setDeliverableEdits={vi.fn()}
          ownershipEdits={edits}
          setOwnershipEdits={setEdits}
          allotEdits={{}}
          setAllotEdits={vi.fn()}
          allottingScopeCode={null}
          handleAllotScope={vi.fn()}
          qaRevisions={{
            'SCOPE-QA-1': [
              {
                id: 'rev-admin-1',
                scope_id: 'scope-qa-1',
                reported_by_email: 'client@qa.com',
                area: 'Pricing Grid',
                description: 'Misaligned button',
                reference_url: 'https://staging.qa.com',
                status: 'open',
                round_number: 1,
                admin_note: '',
                client_note: '',
                created_at: '2026-12-13T10:00:00Z',
                updated_at: '2026-12-13T10:00:00Z',
              },
            ],
          }}
          setQaRevisions={vi.fn()}
          qaLoadingScopeCode={null}
          qaSavingId={null}
          fetchQaRevisions={fetchQaRevisions}
          handleUpdateQaRevision={handleUpdateQaRevision}
          savingScopeCode={null}
          handleSaveScopeAdmin={vi.fn()}
          actionLoadingCoId={null}
          handleChangeOrderAction={vi.fn()}
        />
      );
    }

    const fetchQaRevisions = vi.fn();
    const handleUpdateQaRevision = vi.fn();
    render(<TriageHarness />);

    expect(screen.getByLabelText(/Sprint blocker status/i)).toHaveValue('waiting_on_client');
    expect(screen.getByLabelText(/Blocker reason/i)).toHaveValue('Awaiting DNS');

    fireEvent.click(screen.getByText(/Staging QA & Revisions/i));
    fireEvent.change(screen.getByLabelText(/Developer admin note/i), {
      target: { value: 'Fixed padding in grid' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Mark Fixed/i }));

    expect(handleUpdateQaRevision).toHaveBeenCalledWith(
      'SCOPE-QA-1',
      'rev-admin-1',
      'fixed',
      'Fixed padding in grid'
    );
  });

  it('renders Allot / Send Invite inline form and triggers handleAllotScope for draft scopes', () => {
    const handleAllotScope = vi.fn();
    function AllotHarness() {
      const [allotEdits, setAllotEdits] = React.useState<
        Record<string, { targetEmail: string; validUntil: string }>
      >({});
      return (
        <ClientsLedgerTab
          fetchClientScopes={vi.fn()}
          clients={[
            {
              id: 'scope-draft-1',
              scope_code: 'SCOPE-DRAFT-1',
              company_name: 'Draft Startup',
              currency: 'USD',
              total_cost_usd: 2500,
              deposit_paid: false,
              created_at: '2026-12-01T00:00:00Z',
            },
          ]}
          allInvoices={[]}
          stageEdits={{}}
          setStageEdits={vi.fn()}
          paymentEdits={{}}
          setPaymentEdits={vi.fn()}
          maintenanceEdits={{}}
          setMaintenanceEdits={vi.fn()}
          deliverableEdits={{}}
          setDeliverableEdits={vi.fn()}
          ownershipEdits={{}}
          setOwnershipEdits={vi.fn()}
          allotEdits={allotEdits}
          setAllotEdits={setAllotEdits}
          allottingScopeCode={null}
          handleAllotScope={handleAllotScope}
          qaRevisions={{}}
          setQaRevisions={vi.fn()}
          qaLoadingScopeCode={null}
          qaSavingId={null}
          fetchQaRevisions={vi.fn()}
          handleUpdateQaRevision={vi.fn()}
          savingScopeCode={null}
          handleSaveScopeAdmin={vi.fn()}
          actionLoadingCoId={null}
          handleChangeOrderAction={vi.fn()}
        />
      );
    }

    render(<AllotHarness />);

    fireEvent.change(screen.getByLabelText(/Allot target email/i), {
      target: { value: 'founder@draft.io' },
    });
    fireEvent.change(screen.getByLabelText(/Allotment valid until/i), {
      target: { value: '2027-02-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Allot \/ Send Invite/i }));

    expect(handleAllotScope).toHaveBeenCalledWith(
      expect.objectContaining({ scope_code: 'SCOPE-DRAFT-1' })
    );
  });

  it('adds data-lenis-prevent to MessagesInboxTab scrollable regions', async () => {    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('all=true')) {
        return {
          ok: true,
          json: async () => ({
            threads: [
              {
                scopeCode: 'SCOPE-202',
                companyName: 'Beta LLC',
                clientEmail: 'beta@example.com',
                lastMessage: 'Hello',
                lastMessageAt: '2026-12-01T00:00:00Z',
                unreadCount: 1,
              },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ messages: [], files: [], events: [] }) };
    });

    const { container } = render(
      <MessagesInboxTab getAccessToken={vi.fn().mockResolvedValue('mock-token')} />
    );

    const aside = await screen.findByLabelText('Conversations');
    expect(aside).toHaveAttribute('data-lenis-prevent');
    await waitFor(() => {
      const lenisPreventNodes = container.querySelectorAll('[data-lenis-prevent]');
      expect(lenisPreventNodes.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('locks Lenis and traps Escape/Tab inside the Lead Transcript Drawer', async () => {
    const sampleLead = {
      id: 'lead-1',
      draft_token: 'tok-1',
      scope_code: 'LEAD-1',
      company_name: 'Gamma Inc',
      contact_email: 'gamma@example.com',
      base_engine_id: 'saas',
      base_engine_title: 'SaaS Core',
      selected_features: ['Auth'],
      total_cost_inr: 100000,
      total_cost_usd: 1200,
      status: 'draft',
      chat_transcript: [{ role: 'user', content: 'Need a SaaS MVP' }],
      created_at: '2026-12-01T00:00:00Z',
    };

    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/api/admin/intake-leads')) {
        return { ok: true, json: async () => ({ leads: [sampleLead], traces: [] }) };
      }
      return {
        ok: true,
        json: async () => ({ leads: [], scopes: [], allInvoices: [], subscribers: [] }),
      };
    });

    render(<AdminControlCenter />);

    const leadsTab = await screen.findByRole('tab', { name: /scoping leads/i });
    fireEvent.click(leadsTab);

    const openBtn = await screen.findByRole('button', { name: /view copilot chat/i });
    fireEvent.click(openBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(mockLenisStop).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockLenisStart).toHaveBeenCalled();
  });

  it('sends validUntil: null from AdminControlCenter when admin clears an existing allotment expiry date', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/api/admin/allot-scope')) {
        return {
          ok: true,
          json: async () => ({ success: true, inviteSent: true }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          leads: [],
          scopes: [
            {
              id: 'scope-clear-exp',
              scope_code: 'SCOPE-CLEAR-1',
              company_name: 'Clear Expiry Co',
              client_email: 'founder@clearexp.io',
              currency: 'USD',
              total_cost_usd: 2000,
              deposit_paid: false,
              valid_until: '2027-02-01T00:00:00.000Z',
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
          allInvoices: [],
          subscribers: [],
        }),
      };
    });
    global.fetch = fetchMock;

    render(<AdminControlCenter />);

    const clientsTab = await screen.findByRole('tab', { name: /client scopes/i });
    fireEvent.click(clientsTab);

    const expiryInput = await screen.findByLabelText(/Allotment valid until/i);
    expect((expiryInput as HTMLInputElement).value).toBe('2027-02-01');
    fireEvent.change(expiryInput, { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: /Allot \/ Send Invite/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/allot-scope',
        expect.objectContaining({
          method: 'POST',
        })
      );
    });
    const allotCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/api/admin/allot-scope'));
    expect(JSON.parse(String(allotCall?.[1]?.body))).toEqual(
      expect.objectContaining({
        scopeCode: 'SCOPE-CLEAR-1',
        targetEmail: 'founder@clearexp.io',
        validUntil: null,
      })
    );
  });

  it('uses semantic admin.module.css classes rather than hardcoded hex/rgba colors on Change Order buttons', () => {
    const ledgerSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/admin/ClientsLedgerTab.tsx'),
      'utf8'
    );
    expect(ledgerSrc).not.toMatch(/#38bdf8|#22c55e|#ef4444|rgba\(239,\s*68,\s*68/i);

    const mockClientWithChangeOrders = {
      id: 'scope-co-1',
      scope_code: 'SCOPE-CO-1',
      company_name: 'Delta Co',
      client_email: 'delta@acme.io',
      currency: 'INR',
      total_cost_inr: 50000,
      delivery_stage: 'building',
      change_orders: [
        {
          id: 'co-pending-1',
          description: 'Add SSO login',
          cost_inr: 10000,
          cost_usd: 150,
          status: 'pending',
        },
        {
          id: 'co-approved-1',
          description: 'Add billing exports',
          cost_inr: 15000,
          cost_usd: 200,
          status: 'approved',
        },
      ],
    };

    const actionSpy = vi.fn();
    render(
      <ClientsLedgerTab
        fetchClientScopes={vi.fn()}
        clients={[mockClientWithChangeOrders]}
        allInvoices={[]}
        stageEdits={{}}
        setStageEdits={vi.fn()}
        paymentEdits={{}}
        setPaymentEdits={vi.fn()}
        maintenanceEdits={{}}
        setMaintenanceEdits={vi.fn()}
        deliverableEdits={{}}
        setDeliverableEdits={vi.fn()}
        ownershipEdits={{}}
        setOwnershipEdits={vi.fn()}
        allotEdits={{}}
        setAllotEdits={vi.fn()}
        allottingScopeCode={null}
        handleAllotScope={vi.fn()}
        qaRevisions={{}}
        qaLoadingScopeCode={null}
        qaSavingId={null}
        fetchQaRevisions={vi.fn()}
        handleUpdateQaRevision={vi.fn()}
        savingScopeCode={null}
        handleSaveScopeAdmin={vi.fn()}
        actionLoadingCoId={null}
        handleChangeOrderAction={actionSpy}
      />
    );

    const approveBtn = screen.getByRole('button', { name: /Approve/i });
    const rejectBtn = screen.getByRole('button', { name: /Reject/i });
    const settleBtns = screen.getAllByRole('button', { name: /Mark Settled/i });

    expect(approveBtn.className).toContain('coApproveBtn');
    expect(rejectBtn.className).toContain('coRejectBtn');
    expect(settleBtns[0].className).toContain('coSettleBtn');

    fireEvent.click(approveBtn);
    expect(actionSpy).toHaveBeenCalledWith('co-pending-1', 'approve');
  });

  it('omits signoff_pdf_url on admin scope save when absent in client state so save-scope preserves DB value', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/client/save-scope') {
        return { ok: true, json: async () => ({ success: true }) };
      }
      return {
        ok: true,
        json: async () => ({
          leads: [],
          scopes: [
            {
              id: 'scope-deliv-1',
              scope_code: 'SCOPE-DELIV-1',
              company_name: 'Deliv Co',
              client_email: 'deliv@acme.io',
              currency: 'USD',
              total_cost_usd: 3000,
              deliverables: {
                staging_url: 'https://old-staging.acme.io',
                production_url: '',
                github_repo: '',
                figma_url: '',
              },
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
          allInvoices: [],
          subscribers: [],
        }),
      };
    });
    global.fetch = fetchMock;

    render(<AdminControlCenter />);

    const clientsTab = await screen.findByRole('tab', { name: /client scopes/i });
    fireEvent.click(clientsTab);

    const stagingInput = await screen.findByPlaceholderText(/Staging Preview URL/i);
    fireEvent.change(stagingInput, { target: { value: 'https://new-staging.acme.io' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Stage & Deliverables/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/client/save-scope', expect.anything());
    });
    const saveCall = fetchMock.mock.calls.find(([u]) => u === '/api/client/save-scope');
    const body = JSON.parse(String(saveCall?.[1]?.body)) as { deliverables?: Record<string, unknown> };
    expect(body.deliverables?.staging_url).toBe('https://new-staging.acme.io');
    expect(body.deliverables).not.toHaveProperty('signoff_pdf_url');
  });

  it('supports deep-linking to ?tab=messages&scope=... and displays file count badges + lazy Client Files in ClientsLedgerTab', async () => {
    window.history.replaceState({}, '', '/admin?tab=messages&scope=SCOPE-FILE');
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/messages?all=true') {
        return {
          ok: true,
          json: async () => ({
            threads: [
              {
                scopeCode: 'SCOPE-EMPTY',
                companyName: 'Empty Co',
                clientEmail: 'empty@acme.io',
                lastMessage: '',
                lastMessageAt: null,
                unreadCount: 0,
                fileCount: 0,
              },
              {
                scopeCode: 'SCOPE-FILE',
                companyName: 'File Co',
                clientEmail: 'files@acme.io',
                lastMessage: '',
                lastMessageAt: null,
                unreadCount: 0,
                fileCount: 2,
              },
            ],
          }),
        };
      }
      if (url.startsWith('/api/messages?scopeCode=')) {
        return { ok: true, json: async () => ({ messages: [] }) };
      }
      if (url.startsWith('/api/files?scopeCode=')) {
        return { ok: true, json: async () => ({ files: [] }) };
      }
      return { ok: true, json: async () => ({ leads: [], scopes: [], allInvoices: [], subscribers: [], traces: [] }) };
    });
    global.fetch = fetchMock;

    render(<AdminControlCenter />);

    const messagesTab = await screen.findByRole('tab', { name: /^messages$/i });
    await waitFor(() => {
      expect(messagesTab).toHaveAttribute('aria-selected', 'true');
    });
    expect(await screen.findByText('2 files')).toBeInTheDocument();
    expect(screen.getByText('Files uploaded · No messages yet')).toBeInTheDocument();

    window.history.replaceState({}, '', '/admin');

    // Verify lazy Client Files details section in ClientsLedgerTab
    render(
      <ClientsLedgerTab
        fetchClientScopes={vi.fn()}
        clients={[
          {
            id: 'scope-file-1',
            scope_code: 'SCOPE-FILE',
            company_name: 'File Co',
            client_email: 'files@acme.io',
            currency: 'USD',
            total_cost_usd: 2500,
            file_count: 2,
          },
        ]}
        allInvoices={[]}
        stageEdits={{}}
        setStageEdits={vi.fn()}
        paymentEdits={{}}
        setPaymentEdits={vi.fn()}
        maintenanceEdits={{}}
        setMaintenanceEdits={vi.fn()}
        deliverableEdits={{}}
        setDeliverableEdits={vi.fn()}
        ownershipEdits={{}}
        setOwnershipEdits={vi.fn()}
        allotEdits={{}}
        setAllotEdits={vi.fn()}
        allottingScopeCode={null}
        handleAllotScope={vi.fn()}
        qaRevisions={{}}
        qaLoadingScopeCode={null}
        qaSavingId={null}
        fetchQaRevisions={vi.fn()}
        handleUpdateQaRevision={vi.fn()}
        savingScopeCode={null}
        handleSaveScopeAdmin={vi.fn()}
        actionLoadingCoId={null}
        handleChangeOrderAction={vi.fn()}
        getAccessToken={vi.fn().mockResolvedValue('mock-admin-token')}
      />
    );
    const summary = screen.getByText('Client Files (2)');
    expect(summary).toBeInTheDocument();
    const detailsEl = summary.closest('details') as HTMLDetailsElement;
    detailsEl.open = true;
    fireEvent(detailsEl, new Event('toggle'));
    expect(await screen.findByText('Client Files & Deliverables')).toBeInTheDocument();
  });

  it('keeps KPI overview strip read-only, avoids duplicate header Sign Out, and filters client scopes with unsaved-edit indicators', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        leads: [{ id: 'l-1', lead_name: 'Ada', company: 'Ada AI', role: 'CTO', email: null, source_url: '', ai_generated_pitch: 'Hi', status: 'pending', created_at: '2026-12-01T00:00:00Z' }],
        scopes: [
          {
            id: 's-1',
            scope_code: 'SCOPE-LIVE',
            company_name: 'Live Corp',
            client_email: 'live@corp.com',
            currency: 'USD',
            total_cost_usd: 5000,
            deposit_paid: true,
            delivery_stage: 'live',
            created_at: '2026-12-01T00:00:00Z',
          },
          {
            id: 's-2',
            scope_code: 'SCOPE-DEP',
            company_name: 'Deposit Pending LLC',
            client_email: 'dep@llc.com',
            currency: 'INR',
            total_cost_inr: 45000,
            deposit_paid: false,
            delivery_stage: 'architecture',
            created_at: '2026-12-02T00:00:00Z',
          },
        ],
        allInvoices: [],
        subscribers: [],
        traces: [],
      }),
    });

    render(<AdminControlCenter />);

    const kpiRegion = await screen.findByLabelText(/Workspace overview metrics/i);
    expect(kpiRegion).toBeInTheDocument();
    expect(kpiRegion.querySelectorAll('button')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Sign out/i })).not.toBeInTheDocument();

    const clientsTab = screen.getByRole('tab', { name: /client scopes/i });
    fireEvent.click(clientsTab);

    expect(await screen.findByText(/#SCOPE-LIVE — Live Corp/)).toBeInTheDocument();
    expect(screen.getByText(/#SCOPE-DEP — Deposit Pending LLC/)).toBeInTheDocument();

    // Filter to Live scopes only
    fireEvent.click(screen.getByRole('button', { name: /^Live$/i }));
    expect(screen.getByText(/#SCOPE-LIVE — Live Corp/)).toBeInTheDocument();
    expect(screen.queryByText(/#SCOPE-DEP — Deposit Pending LLC/)).not.toBeInTheDocument();

    // Reset filter and test search + unsaved edits badge
    fireEvent.click(screen.getByRole('button', { name: /^All \(2\)$/i }));
    fireEvent.change(screen.getByLabelText(/Search client scopes/i), {
      target: { value: 'Deposit Pending' },
    });
    expect(screen.queryByText(/#SCOPE-LIVE — Live Corp/)).not.toBeInTheDocument();
    expect(screen.getByText(/#SCOPE-DEP — Deposit Pending LLC/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Staging Preview URL/i), {
      target: { value: 'https://staging.dep.llc' },
    });
    expect(screen.getByText('Unsaved Edits')).toBeInTheDocument();

    // Jump straight to Messages tab with that scope selected
    fireEvent.click(screen.getByRole('button', { name: /^Messages$/i }));
    const messagesTab = screen.getByRole('tab', { name: /^messages$/i });
    expect(messagesTab).toHaveAttribute('aria-selected', 'true');
  });

  it('filters OutreachQueueTab, IntakeLeadsTab, and MessagesInboxTab cleanly', async () => {
    render(
      <OutreachQueueTab
        handleGenerateProspects={vi.fn()}
        loadingLeads={false}
        fetchLeads={vi.fn()}
        pendingLeads={[
          {
            id: 'p-1',
            lead_name: 'Founder One',
            company: 'Alpha Corp',
            role: 'Founder',
            email: 'founder@alpha.io',
            source_url: 'https://alpha.io',
            ai_generated_pitch: 'Hello Alpha',
            status: 'pending',
            created_at: '2026-12-01T00:00:00Z',
          },
          {
            id: 'p-2',
            lead_name: 'Hiring Lead',
            company: 'Beta Labs',
            role: 'VP Eng',
            email: null,
            source_url: 'https://beta.io',
            ai_generated_pitch: 'Hello Beta',
            status: 'pending',
            created_at: '2026-12-01T00:00:00Z',
          },
        ]}
        approvedLeads={[]}
        parsePitchFormats={(raw: string) => ({ email: raw })}
        editingPitchId={null}
        setEditingPitchId={vi.fn()}
        editedPitchText=""
        setEditedPitchText={vi.fn()}
        handleDispatch={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Direct Email/i }));
    expect(screen.getByText('Founder One')).toBeInTheDocument();
    expect(screen.queryByText('Hiring Lead')).not.toBeInTheDocument();

    const longResponse = 'A'.repeat(240);
    render(
      <IntakeLeadsTab
        fetchIntakeLeads={vi.fn()}
        loadingIntakeLeads={false}
        intakeLeads={[]}
        scopingTraces={[
          {
            id: 'tr-1',
            session_id: 'sess-123456789012',
            turn_index: 1,
            user_query: 'Build SaaS',
            assistant_response: longResponse,
            created_at: '2026-12-01T00:00:00Z',
          },
        ]}
        setSelectedLeadForDrawer={vi.fn()}
        setLeadPitchDraft={vi.fn()}
      />
    );

    const showFullBtn = screen.getByRole('button', { name: /Show full/i });
    fireEvent.click(showFullBtn);
    expect(screen.getByRole('button', { name: /Show less/i })).toBeInTheDocument();

    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/messages?all=true') {
        return {
          ok: true,
          json: async () => ({
            threads: [
              {
                scopeCode: 'SCOPE-UNREAD',
                companyName: 'Unread Co',
                clientEmail: 'u@co.com',
                lastMessage: 'Ping',
                lastMessageAt: '2026-12-01T00:00:00Z',
                unreadCount: 2,
              },
              {
                scopeCode: 'SCOPE-READ',
                companyName: 'Read Co',
                clientEmail: 'r@co.com',
                lastMessage: 'Done',
                lastMessageAt: '2026-12-01T00:00:00Z',
                unreadCount: 0,
              },
              {
                scopeCode: 'SCOPE-UNREAD-2',
                companyName: 'Unread Two',
                clientEmail: 'u2@co.com',
                lastMessage: 'Waiting',
                lastMessageAt: '2026-12-01T00:00:00Z',
                unreadCount: 3,
              },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ messages: [], files: [], events: [] }) };
    });

    render(<MessagesInboxTab getAccessToken={vi.fn().mockResolvedValue('mock-token')} />);
    expect(await screen.findByText('Read Co')).toBeInTheDocument();
    const conversationList = screen.getByRole('complementary', { name: 'Conversations' });

    // Select the already-read thread so the unread thread remains unread for the filter check.
    fireEvent.click(within(conversationList).getByRole('button', { name: /^Read Co/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 3, name: /^Read Co/i })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Unread Only/i }));
    // Unread Two stays unread because Read Co is the selected thread, which marks it read.
    expect(within(conversationList).getByText('Unread Two')).toBeInTheDocument();
    expect(within(conversationList).queryByText('Read Co')).not.toBeInTheDocument();
  });

  it('syncs ?tab=, gates initial empty states, shows Messages unread badge, and uses sonner toasts in AdminControlCenter', async () => {
    let resolveLoad!: () => void;
    const gate = new Promise<void>((r) => {
      resolveLoad = r;
    });
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      await gate;
      if (url === '/api/messages?all=true') {
        return {
          ok: true,
          json: async () => ({
            threads: [
              {
                scopeCode: 'SCOPE-MSG',
                companyName: 'Msg Co',
                clientEmail: 'msg@co.com',
                lastMessage: 'Need update',
                lastMessageAt: '2026-12-01T00:00:00Z',
                unreadCount: 3,
              },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ leads: [], scopes: [], allInvoices: [], subscribers: [], traces: [] }) };
    });

    render(<AdminControlCenter />);

    // Initial load shows loading panel instead of flashing empty state
    expect(screen.getByText(/Loading outreach queue/i)).toBeInTheDocument();
    expect(screen.queryByText(/No pending outreach/i)).not.toBeInTheDocument();

    resolveLoad();
    expect(await screen.findByLabelText('3 unread')).toBeInTheDocument();

    // Switching tabs syncs ?tab= to URL
    fireEvent.click(screen.getByRole('tab', { name: /subscribers/i }));
    expect(window.location.search).toContain('tab=subscribers');
  });

  it('collapses locked allotment on paid scopes, filters Master Invoice Ledger, supports Discard, and renders SubscribersTab', () => {
    const discardSpy = vi.fn();
    render(
      <ClientsLedgerTab
        fetchClientScopes={vi.fn()}
        loadingClients={false}
        clients={[
          {
            id: 's-paid',
            scope_code: 'SCOPE-PAID',
            company_name: 'Paid Co',
            client_email: 'paid@co.com',
            currency: 'USD',
            total_cost_usd: 4000,
            deposit_paid: true,
            delivery_stage: 'live',
            invoices: [
              {
                id: 'inv-p',
                invoice_number: 'INV-PAID-1',
                amount: 4000,
                currency: 'USD',
                payment_status: 'paid',
                milestone_name: 'Full',
                created_at: '2026-12-01T00:00:00Z',
              },
            ],
          },
          {
            id: 's-draft',
            scope_code: 'SCOPE-DRAFT',
            company_name: 'Draft Co',
            client_email: 'draft@co.com',
            currency: 'USD',
            total_cost_usd: 1500,
            deposit_paid: false,
            delivery_stage: 'architecture',
          },
        ]}
        allInvoices={[
          {
            id: 'inv-p',
            scope_id: 's-paid',
            invoice_number: 'INV-PAID-1',
            amount: 4000,
            currency: 'USD',
            payment_status: 'paid',
            milestone_name: 'Full',
            customer_email: 'paid@co.com',
            created_at: '2026-12-01T00:00:00Z',
          },
          {
            id: 'inv-d',
            scope_id: 's-draft',
            invoice_number: 'INV-DRAFT-1',
            amount: 750,
            currency: 'USD',
            payment_status: 'pending',
            milestone_name: 'Deposit',
            customer_email: 'draft@co.com',
            created_at: '2026-12-02T00:00:00Z',
          },
        ]}
        stageEdits={{ 'SCOPE-PAID': 'staging' }}
        setStageEdits={vi.fn()}
        paymentEdits={{}}
        setPaymentEdits={vi.fn()}
        maintenanceEdits={{}}
        setMaintenanceEdits={vi.fn()}
        deliverableEdits={{}}
        setDeliverableEdits={vi.fn()}
        ownershipEdits={{}}
        setOwnershipEdits={vi.fn()}
        allotEdits={{}}
        setAllotEdits={vi.fn()}
        allottingScopeCode={null}
        handleAllotScope={vi.fn()}
        qaRevisions={{}}
        qaLoadingScopeCode={null}
        qaSavingId={null}
        fetchQaRevisions={vi.fn()}
        handleUpdateQaRevision={vi.fn()}
        savingScopeCode={null}
        handleSaveScopeAdmin={vi.fn()}
        handleDiscardScopeEdits={discardSpy}
        actionLoadingCoId={null}
        handleChangeOrderAction={vi.fn()}
      />
    );

    // Locked paid scope collapses allotment form to compact status bar
    expect(screen.getByText(/Allotment locked/i)).toBeInTheDocument();
    // Issued invoices mini-list replaced by jump link to Master Ledger
    expect(screen.getByRole('link', { name: /View in Master Ledger/i })).toBeInTheDocument();
    // Discard clears unsaved edits
    fireEvent.click(screen.getByRole('button', { name: /^Discard$/i }));
    expect(discardSpy).toHaveBeenCalledWith('SCOPE-PAID');

    // Filter chip filters Master Commercial Invoice Ledger consistently
    fireEvent.click(screen.getByRole('button', { name: /^Live$/i }));
    expect(screen.getByText('INV-PAID-1')).toBeInTheDocument();
    expect(screen.queryByText('INV-DRAFT-1')).not.toBeInTheDocument();
    expect(screen.getByText(/Master Commercial Invoice Ledger \(1 of 2\)/i)).toBeInTheDocument();

    // Extracted SubscribersTab filters cleanly
    render(
      <SubscribersTab
        subscribers={[
          {
            id: 'sub-1',
            tenantId: 'ten-1',
            workspaceName: 'Acme AI',
            ownerEmail: 'ops@acme.io',
            planTier: 'pro',
            isActive: true,
            isPaidSubscription: true,
            isExpired: false,
            trialDaysRemaining: 0,
            razorpaySubscriptionId: 'sub_abc',
            monthlyTokenLimit: 100000,
            tokensUsedThisMonth: 12000,
            currentPeriodEnd: null,
            hasApiKey: true,
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
          },
          {
            id: 'sub-2',
            tenantId: 'ten-2',
            workspaceName: 'Trial Studio',
            ownerEmail: 'try@studio.io',
            planTier: 'starter',
            isActive: true,
            isPaidSubscription: false,
            isExpired: false,
            trialDaysRemaining: 7,
            razorpaySubscriptionId: '',
            monthlyTokenLimit: 25000,
            tokensUsedThisMonth: 500,
            currentPeriodEnd: null,
            hasApiKey: false,
            createdAt: '2026-12-02T00:00:00Z',
            updatedAt: '2026-12-02T00:00:00Z',
          },
        ]}
        loadingSubscribers={false}
        fetchSubscribers={vi.fn()}
      />
    );
    expect(screen.getByText('Acme AI')).toBeInTheDocument();
    expect(screen.getByText('Trial Studio')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Paid$/i }));
    expect(screen.getByText('Acme AI')).toBeInTheDocument();
    expect(screen.queryByText('Trial Studio')).not.toBeInTheDocument();
  });

  it('prevents stale unreadMessagesCount overwrite on /admin?tab=messages and links invoices missing scope_id', async () => {
    window.history.replaceState({}, '', '/admin?tab=messages');
    let resolveSlowScopes!: () => void;
    const slowScopesGate = new Promise<void>((r) => {
      resolveSlowScopes = r;
    });
    let parentMessagesCall = 0;

    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/api/client/get-scopes')) {
        await slowScopesGate;
        return { ok: true, json: async () => ({ scopes: [], allInvoices: [] }) };
      }
      if (url === '/api/messages?all=true') {
        parentMessagesCall += 1;
        return {
          ok: true,
          json: async () => ({
            threads: [
              {
                scopeCode: 'SCOPE-M1',
                companyName: 'Message Co',
                clientEmail: 'm@co.com',
                lastMessage: 'Hi',
                lastMessageAt: '2026-12-01T00:00:00Z',
                unreadCount: parentMessagesCall === 1 ? 2 : 2,
              },
            ],
          }),
        };
      }
      if (url === '/api/messages' && init?.method === 'PATCH') {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: true, json: async () => ({ leads: [], subscribers: [], traces: [], messages: [], files: [], events: [] }) };
    });

    const { unmount } = render(<AdminControlCenter />);

    // MessagesInboxTab loads thread and marks it read BEFORE parent's slow Promise.all settles
    expect(await screen.findByRole('heading', { name: /Message Co/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByLabelText(/unread/i)).not.toBeInTheDocument();
    });

    // Now resolve the slow Promise.all containing stale unreadCount: 2
    resolveSlowScopes();
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Client Scopes/i })).toHaveTextContent('0');
    });
    expect(screen.queryByLabelText(/unread/i)).not.toBeInTheDocument();
    unmount();

    // Invoice without scope_id still links via c.invoices id; dead jump anchor hidden when allInvoices empty
    const { rerender } = render(
      <ClientsLedgerTab
        fetchClientScopes={vi.fn()}
        loadingClients={false}
        clients={[
          {
            id: 's-live-1',
            scope_code: 'SCOPE-L1',
            company_name: 'Linked Corp',
            client_email: 'l@corp.com',
            currency: 'USD',
            total_cost_usd: 2000,
            deposit_paid: true,
            delivery_stage: 'live',
            created_at: '2026-12-01T00:00:00Z',
            invoices: [
              {
                id: 'inv-orphan-id',
                invoice_number: 'INV-ORPHAN',
                amount: 2000,
                currency: 'USD',
                payment_status: 'paid',
                milestone_name: 'Full',
                created_at: '2026-12-01T00:00:00Z',
              },
            ],
          },
        ]}
        allInvoices={[
          {
            id: 'inv-orphan-id',
            // intentionally missing scope_id
            invoice_number: 'INV-ORPHAN',
            amount: 2000,
            currency: 'USD',
            payment_status: 'paid',
            milestone_name: 'Full',
            customer_email: 'l@corp.com',
            created_at: '2026-12-01T00:00:00Z',
          },
        ]}
        stageEdits={{}}
        setStageEdits={vi.fn()}
        paymentEdits={{}}
        setPaymentEdits={vi.fn()}
        maintenanceEdits={{}}
        setMaintenanceEdits={vi.fn()}
        deliverableEdits={{}}
        setDeliverableEdits={vi.fn()}
        ownershipEdits={{}}
        setOwnershipEdits={vi.fn()}
        allotEdits={{}}
        setAllotEdits={vi.fn()}
        allottingScopeCode={null}
        handleAllotScope={vi.fn()}
        qaRevisions={{}}
        qaLoadingScopeCode={null}
        qaSavingId={null}
        fetchQaRevisions={vi.fn()}
        handleUpdateQaRevision={vi.fn()}
        savingScopeCode={null}
        handleSaveScopeAdmin={vi.fn()}
        actionLoadingCoId={null}
        handleChangeOrderAction={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^Live$/i }));
    expect(screen.getByText('INV-ORPHAN')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View in Master Ledger/i })).toBeInTheDocument();

    rerender(
      <ClientsLedgerTab
        fetchClientScopes={vi.fn()}
        loadingClients={false}
        clients={[
          {
            id: 's-live-1',
            scope_code: 'SCOPE-L1',
            company_name: 'Linked Corp',
            client_email: 'l@corp.com',
            currency: 'USD',
            total_cost_usd: 2000,
            deposit_paid: true,
            delivery_stage: 'live',
            created_at: '2026-12-01T00:00:00Z',
            invoices: [
              {
                id: 'inv-orphan-id',
                invoice_number: 'INV-ORPHAN',
                amount: 2000,
                currency: 'USD',
                payment_status: 'paid',
                milestone_name: 'Full',
                created_at: '2026-12-01T00:00:00Z',
              },
            ],
          },
        ]}
        allInvoices={[]}
        stageEdits={{}}
        setStageEdits={vi.fn()}
        paymentEdits={{}}
        setPaymentEdits={vi.fn()}
        maintenanceEdits={{}}
        setMaintenanceEdits={vi.fn()}
        deliverableEdits={{}}
        setDeliverableEdits={vi.fn()}
        ownershipEdits={{}}
        setOwnershipEdits={vi.fn()}
        allotEdits={{}}
        setAllotEdits={vi.fn()}
        allottingScopeCode={null}
        handleAllotScope={vi.fn()}
        qaRevisions={{}}
        qaLoadingScopeCode={null}
        qaSavingId={null}
        fetchQaRevisions={vi.fn()}
        handleUpdateQaRevision={vi.fn()}
        savingScopeCode={null}
        handleSaveScopeAdmin={vi.fn()}
        actionLoadingCoId={null}
        handleChangeOrderAction={vi.fn()}
      />
    );
    expect(screen.queryByRole('link', { name: /View in Master Ledger/i })).not.toBeInTheDocument();
  });
});
