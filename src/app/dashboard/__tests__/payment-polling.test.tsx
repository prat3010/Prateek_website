import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const { mockToast, mockPush, mockReplace, mockGetAccessToken } = vi.hoisted(() => ({
  mockToast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
  mockGetAccessToken: vi.fn(async () => 'test-token'),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => <span role="img" aria-label={String(props.alt || '')} />,
}));

vi.mock('framer-motion', () => ({
  motion: {
    span: ({ children, ...rest }: React.HTMLAttributes<HTMLSpanElement> & Record<string, unknown>) => {
      const cleanProps = { ...rest };
      delete cleanProps.layoutId;
      delete cleanProps.transition;
      return <span {...cleanProps}>{children}</span>;
    },
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      email: 'client@example.com',
      user_metadata: { full_name: 'Client User' },
    },
    loading: false,
    logout: vi.fn(),
    loginWithGoogle: vi.fn(),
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
  toast: mockToast,
}));

import ClientDashboardPage from '@/app/dashboard/page';

function makeScopeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-POLL-1',
    client_email: 'client@example.com',
    company_name: 'Acme Inc',
    base_engine: 'Full-Stack SaaS MVP Core Engine',
    features: [],
    brand_asset: 'All Brand Assets Ready (Figma, Adobe XD, Logo & Copy)',
    maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
    total_cost_inr: 100000,
    total_cost_usd: 1200,
    currency: 'INR',
    timeline: 'Standard Turnaround (2-4 Weeks)',
    payment_structure: '50/50',
    status: 'Draft Proposal',
    delivery_stage: 'architecture',
    deposit_paid: false,
    beta_paid: false,
    balance_paid: false,
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('ClientDashboardPage payment polling lifecycle', () => {
  let getScopesCalls = 0;
  let razorpayHandler: ((response: Record<string, string>) => Promise<void>) | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    getScopesCalls = 0;
    razorpayHandler = null;

    class MockRazorpay {
      private handler: (response: Record<string, string>) => Promise<void>;
      constructor(options: { handler: (response: Record<string, string>) => Promise<void> }) {
        this.handler = options.handler;
        razorpayHandler = options.handler;
      }
      open() {
        // Triggered explicitly in test so async polling stages can be asserted deterministically.
      }
    }

    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/profile')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.startsWith('/api/client/get-scopes')) {
          getScopesCalls += 1;
          return new Response(JSON.stringify({ scopes: [makeScopeRow()] }), { status: 200 });
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(JSON.stringify({ invoices: [] }), { status: 200 });
        }
        if (url.startsWith('/api/client/change-orders')) {
          return new Response(JSON.stringify({ changeOrders: [] }), { status: 200 });
        }
        if (url.startsWith('/api/client/save-scope')) {
          return new Response(JSON.stringify({ scope: makeScopeRow() }), { status: 200 });
        }
        if (url.startsWith('/api/client/create-razorpay-order')) {
          return new Response(
            JSON.stringify({
              keyId: 'rzp_live_test',
              amount: 5000000,
              currency: 'INR',
              orderId: 'order_123',
            }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/verify-razorpay-payment')) {
          return new Response(JSON.stringify({ pending: true }), { status: 202 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.Razorpay;
  });

  async function startDepositConfirmationPoll() {
    render(<ClientDashboardPage />);

    // Flush initial useEffects (profile, get-scopes, get-invoices)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    const signAndPayBtn = screen.getByRole('button', { name: /Sign SOW & Pay Deposit/i });
    fireEvent.click(signAndPayBtn);

    const termsCheckbox = screen.getByRole('checkbox');
    fireEvent.click(termsCheckbox);

    const confirmBtn = screen.getByRole('button', { name: /Confirm & Pay Deposit/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(razorpayHandler).toBeTypeOf('function');

    // Fire Razorpay checkout callback, which posts verify-razorpay-payment (202) and starts pollUntil()
    let handlerPromise: Promise<void> | undefined;
    await act(async () => {
      handlerPromise = razorpayHandler!({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_123',
        razorpay_signature: 'sig_123',
      });
      await vi.advanceTimersByTimeAsync(10);
    });

    return { handlerPromise: handlerPromise! };
  }

  it('clears pendingPayment when the 90s polling window times out so deposit retries are unblocked', async () => {
    const { handlerPromise } = await startDepositConfirmationPoll();

    expect(screen.getByText(/Confirming deposit…/i)).toBeDefined();
    expect(screen.queryByRole('button', { name: /Sign SOW & Pay Deposit/i })).toBeNull();

    // Advance past the 90s pollUntil timeout
    await act(async () => {
      await vi.advanceTimersByTimeAsync(93_000);
      await handlerPromise;
    });

    expect(screen.queryByText(/Confirming deposit…/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Sign SOW & Pay Deposit/i })).toBeDefined();
    expect(mockToast.info).toHaveBeenCalledWith(
      expect.stringContaining('still confirming')
    );
  });

  it('aborts active payment polling when the dashboard unmounts', async () => {
    const { unmount } = render(<ClientDashboardPage />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    fireEvent.click(screen.getByRole('button', { name: /Sign SOW & Pay Deposit/i }));
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Confirm & Pay Deposit/i }));
      await vi.advanceTimersByTimeAsync(10);
    });

    let handlerPromise: Promise<void> | undefined;
    await act(async () => {
      handlerPromise = razorpayHandler!({
        razorpay_order_id: 'order_123',
        razorpay_payment_id: 'pay_123',
        razorpay_signature: 'sig_123',
      });
      await vi.advanceTimersByTimeAsync(3100);
    });

    const callsAtUnmount = getScopesCalls;
    expect(callsAtUnmount).toBeGreaterThanOrEqual(2);

    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
      await handlerPromise;
    });

    expect(getScopesCalls).toBe(callsAtUnmount);
    expect(mockToast.info).not.toHaveBeenCalled();
  });

  it('refreshes scopes and change orders when a Change Order invoice payment settles', async () => {
    let invoiceSettled = false;
    let getScopesCount = 0;
    let getChangeOrdersCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/profile')) {
          return new Response(JSON.stringify({}), { status: 200 });
        }
        if (url.startsWith('/api/client/get-scopes')) {
          getScopesCount += 1;
          return new Response(
            JSON.stringify({ scopes: [makeScopeRow({ deposit_paid: true })] }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/get-invoices')) {
          return new Response(
            JSON.stringify({
              invoices: [
                {
                  id: 'inv-co-1',
                  invoice_number: 'INV-SCOPE-POLL-1-CO01',
                  scope_id: 'scope-uuid-1',
                  customer_name: 'Acme Inc',
                  customer_email: 'client@example.com',
                  milestone_name: 'Phase 2 Change Order: CO-SCOPE-POLL-1-01',
                  amount: 25000,
                  currency: 'INR',
                  payment_status: invoiceSettled ? 'paid' : 'pending',
                  created_at: '2026-12-01T00:00:00.000Z',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/change-orders')) {
          getChangeOrdersCount += 1;
          return new Response(
            JSON.stringify({
              changeOrders: [
                {
                  id: 'co-1',
                  scope_id: 'scope-uuid-1',
                  change_order_number: 'CO-SCOPE-POLL-1-01',
                  requested_by_email: 'client@example.com',
                  added_features: ['AI Search'],
                  removed_features: [],
                  price_delta_inr: 25000,
                  price_delta_usd: 350,
                  status: invoiceSettled ? 'paid' : 'invoiced',
                  invoice_id: 'inv-co-1',
                  created_at: '2026-12-01T00:00:00.000Z',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/create-razorpay-order')) {
          return new Response(
            JSON.stringify({
              keyId: 'rzp_live_test',
              amount: 2500000,
              currency: 'INR',
              orderId: 'order_co_1',
            }),
            { status: 200 }
          );
        }
        if (url.startsWith('/api/client/verify-razorpay-payment')) {
          return new Response(JSON.stringify({ pending: true }), { status: 202 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(<ClientDashboardPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    const scopesBeforePay = getScopesCount;
    const changeOrdersBeforePay = getChangeOrdersCount;

    const payCoBtn = screen.getByRole('button', { name: /Pay Change Order/i });
    await act(async () => {
      fireEvent.click(payCoBtn);
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(razorpayHandler).toBeTypeOf('function');

    // Simulate webhook marking invoice paid on poll cycle
    invoiceSettled = true;
    await act(async () => {
      const handlerPromise = razorpayHandler!({
        razorpay_order_id: 'order_co_1',
        razorpay_payment_id: 'pay_co_1',
        razorpay_signature: 'sig_co_1',
      });
      await vi.advanceTimersByTimeAsync(3100);
      await handlerPromise;
    });

    expect(getScopesCount).toBeGreaterThan(scopesBeforePay);
    expect(getChangeOrdersCount).toBeGreaterThan(changeOrdersBeforePay);
    expect(mockToast.success).toHaveBeenCalledWith(
      expect.stringContaining('INV-SCOPE-POLL-1-CO01 payment confirmed')
    );
  });
});
