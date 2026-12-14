import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ClientScope } from '@/lib/clientOrder';

const { mockToastError } = vi.hoisted(() => ({
  mockToastError: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    error: mockToastError,
    warning: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

import { useDashboardScopes } from '../useDashboardScopes';

describe('useDashboardScopes hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('initializes isLoading as false when userEmail is undefined (prevents unauthenticated hang)', () => {
    const { result } = renderHook(() =>
      useDashboardScopes({
        userEmail: undefined,
        getAccessToken: async () => null,
        setAuthGateError: vi.fn(),
      })
    );

    expect(result.current.isLoading).toBe(false);
    expect(result.current.scopes).toEqual([]);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fetches scopes and manages isLoading when userEmail is provided', async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        scopes: [
          {
            id: 'scope-1',
            scope_code: 'SC-100',
            company_name: 'Acme Corp',
            base_engine: 'Landing Page',
            features: ['auth'],
            total_cost_inr: 50000,
            total_cost_usd: 600,
            currency: 'USD',
            status: 'draft',
          },
        ],
      }),
    } as unknown as Response);

    const { result } = renderHook(() =>
      useDashboardScopes({
        userEmail: 'user@example.com',
        getAccessToken: async () => 'test-token',
        setAuthGateError: vi.fn(),
      })
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.scopes).toHaveLength(1);
    expect(result.current.scopes[0].scope_code).toBe('SC-100');
    expect(global.fetch).toHaveBeenCalledWith('/api/client/get-scopes', expect.any(Object));
  });

  it('resets isLoading to false if user logs out (userEmail transitions to undefined)', async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ scopes: [] }),
    } as unknown as Response);

    const { result, rerender } = renderHook(
      ({ email }: { email: string | undefined }) =>
        useDashboardScopes({
          userEmail: email,
          getAccessToken: async () => 'test-token',
          setAuthGateError: vi.fn(),
        }),
      { initialProps: { email: 'user@example.com' as string | undefined } }
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Simulate user logout
    rerender({ email: undefined });

    expect(result.current.isLoading).toBe(false);
  });

  it('returns false and displays server error toast when save-scope rejects with 410 QUOTE_EXPIRED', async () => {
    const setAuthGateError = vi.fn();
    vi.mocked(global.fetch).mockImplementation(async (url) => {
      if (url === '/api/client/get-scopes') {
        return { ok: true, json: async () => ({ scopes: [] }) } as unknown as Response;
      }
      if (url === '/api/client/save-scope') {
        return {
          ok: false,
          status: 410,
          json: async () => ({
            code: 'QUOTE_EXPIRED',
            error: 'This quote has expired. Contact Prateeq to extend or reissue the scope before signing.',
          }),
        } as unknown as Response;
      }
      return { ok: true, json: async () => ({}) } as unknown as Response;
    });

    const { result } = renderHook(() =>
      useDashboardScopes({
        userEmail: 'client@example.com',
        getAccessToken: async () => 'test-token',
        setAuthGateError,
      })
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const ok = await result.current.saveScopeToDatabase({
      id: 'scope-exp-1',
      scope_code: 'SCOPE-EXP-1',
      company_name: 'Acme',
      base_engine: 'Full-Stack SaaS MVP Core Engine',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      total_cost_inr: 100000,
      total_cost_usd: 1200,
      currency: 'INR',
      timeline: '4 Weeks',
      status: 'Draft Proposal',
      deposit_paid: false,
      created_at: '2026-12-01T00:00:00.000Z',
    } as ClientScope);

    expect(ok).toBe(false);
    expect(setAuthGateError).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith(
      'This quote has expired. Contact Prateeq to extend or reissue the scope before signing.'
    );
  });
});
