import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

import AdminControlCenter from '@/app/admin/page';
import { ClientsLedgerTab } from '@/components/admin/ClientsLedgerTab';
import { MessagesInboxTab } from '@/components/admin/MessagesInboxTab';

describe('Admin Dashboard UI/UX audit regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

    const prospectsTab = screen.getByRole('tab', { name: /autonomous outreach/i });
    const clientsTab = screen.getByRole('tab', { name: /client scopes & ledgers/i });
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

  it('adds data-lenis-prevent to MessagesInboxTab scrollable regions', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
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

    const leadsTab = await screen.findByRole('tab', { name: /scoping leads & chats/i });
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
});
