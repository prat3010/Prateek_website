import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';

const { toastErrorMock, storageRemoveMock, getSessionMock } = vi.hoisted(() => ({
  toastErrorMock: vi.fn(),
  storageRemoveMock: vi.fn(),
  getSessionMock: vi.fn(async () => ({ data: { session: null }, error: null })),
}));

vi.mock('sonner', () => ({
  toast: {
    error: toastErrorMock,
    success: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('@/lib/auth', () => ({
  supabaseAuth: {
    auth: {
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      getSession: getSessionMock,
      exchangeCodeForSession: vi.fn(),
      setSession: vi.fn(),
    },
  },
  signInWithGoogle: vi.fn(),
  signInWithMagicLink: vi.fn(),
  signInWithPassword: vi.fn(),
  updatePassword: vi.fn(),
  signOut: vi.fn(),
  universalStorage: {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: storageRemoveMock,
  },
}));

import { AuthProvider, useAuth } from '@/context/AuthContext';

function AuthProbe() {
  const { loading, user } = useAuth();
  return (
    <div>
      <span data-testid="auth-loading">{String(loading)}</span>
      <span data-testid="auth-user">{user?.email || 'none'}</span>
    </div>
  );
}

describe('AuthProvider error return handling', () => {
  let originalUrl = '';

  beforeEach(() => {
    vi.clearAllMocks();
    originalUrl = window.location.pathname + window.location.search + window.location.hash;
  });

  afterEach(() => {
    window.history.replaceState(null, '', originalUrl || '/');
  });

  it('does not throw URIError or stall loading when ?error contains a literal % (e.g. ?error=100%25)', async () => {
    window.history.replaceState(null, '', '/?error=100%25+failure');

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
    });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    const toastMsg = String(toastErrorMock.mock.calls[0][0]);
    expect(toastMsg).toContain('Authentication Notice: 100% failure');
    expect(toastMsg).not.toContain('Google Sign-In Notice');
    expect(window.location.search).toBe('');
  });

  it('uses neutral Authentication Notice copy for magic-link / OTP error descriptions', async () => {
    window.history.replaceState(
      null,
      '',
      '/?error_description=Email+link+is+invalid+or+has+expired'
    );

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
    });

    expect(toastErrorMock).toHaveBeenCalledWith(
      'Authentication Notice: Email link is invalid or has expired'
    );
  });

  it('preserves ?error query params on /login and /dashboard so child pages can read them', async () => {
    window.history.replaceState(null, '', '/login?error=otp_expired&redirect_to=/dashboard');

    const { unmount } = render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
    });

    expect(window.location.search).toContain('error=otp_expired');
    expect(toastErrorMock).not.toHaveBeenCalled();
    unmount();

    window.history.replaceState(null, '', '/dashboard?error=session_check_failed');

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
    });

    expect(window.location.search).toContain('error=session_check_failed');
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it('normalizes trailing slash on child auth routes and toasts hashError without duplicating searchError when both are present', async () => {
    window.history.replaceState(
      null,
      '',
      '/login/?error=otp_expired#error_description=Fragment+token+expired'
    );

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
    });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith('Authentication Notice: Fragment token expired');
    expect(window.location.search).toBe('?error=otp_expired');
    expect(window.location.hash).toBe('');
  });
});
