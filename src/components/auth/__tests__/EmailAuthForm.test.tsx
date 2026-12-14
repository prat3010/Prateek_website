import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const { mockSignInWithPassword, mockSignInWithMagicLink } = vi.hoisted(() => ({
  mockSignInWithPassword: vi.fn(),
  mockSignInWithMagicLink: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  universalStorage: {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  },
  supabaseAuth: {
    auth: {
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
      exchangeCodeForSession: vi.fn(),
      setSession: vi.fn(),
      refreshSession: vi.fn(),
    },
  },
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
  signInWithMagicLink: mockSignInWithMagicLink,
  signInWithPassword: mockSignInWithPassword,
  updatePassword: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

import { AuthProvider, useAuth } from '@/context/AuthContext';
import { EmailAuthForm } from '@/components/auth/EmailAuthForm';

function LoadingGatedHarness() {
  const { loading } = useAuth();
  if (loading) {
    return <div>Loading workspace...</div>;
  }
  return <EmailAuthForm redirectTo="/dashboard" />;
}

describe('EmailAuthForm + AuthProvider submission isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps form mounted and preserves inline error when password sign-in fails', async () => {
    mockSignInWithPassword.mockRejectedValueOnce(new Error('Invalid login credentials'));

    render(
      <AuthProvider>
        <LoadingGatedHarness />
      </AuthProvider>
    );

    const emailInput = await screen.findByLabelText(/Work or Personal Email/i);
    const passwordInput = screen.getByLabelText(/^Password$/i);
    fireEvent.change(emailInput, { target: { value: 'client@example.com' } });
    fireEvent.change(passwordInput, { target: { value: 'wrong-pass' } });

    fireEvent.click(screen.getByRole('button', { name: /Sign In with Password/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Invalid login credentials/i);
    });
    expect(screen.queryByText(/Loading workspace/i)).toBeNull();
    expect((screen.getByLabelText(/Work or Personal Email/i) as HTMLInputElement).value).toBe(
      'client@example.com'
    );
  });

  it('keeps form mounted and renders confirmation banner when sending a magic link', async () => {
    mockSignInWithMagicLink.mockResolvedValueOnce(undefined);

    render(
      <AuthProvider>
        <LoadingGatedHarness />
      </AuthProvider>
    );

    const emailInput = await screen.findByLabelText(/Work or Personal Email/i);
    fireEvent.change(emailInput, { target: { value: 'founder@example.com' } });

    fireEvent.click(screen.getByRole('button', { name: /Send Magic Link/i }));

    await waitFor(() => {
      expect(screen.getByText(/Magic Link Dispatched!/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Loading workspace/i)).toBeNull();
  });
});
