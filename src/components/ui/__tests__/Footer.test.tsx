import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import Footer from '../Footer';
import * as ThemeContext from '@/context/ThemeContext';
import * as AuthContext from '@/context/AuthContext';
import { SITE_DIRECTORY_GROUPS } from '@/data/siteDirectory';

describe('Footer Site Directory', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: null,
      session: null,
      loading: false,
      loginWithGoogle: vi.fn(),
      loginWithMagicLink: vi.fn(),
      logout: vi.fn(),
      getAccessToken: vi.fn().mockResolvedValue(null),
    });
  });

  it('renders every public directory route in Azure view and keeps /admin hidden when signed out', () => {
    vi.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      theme: 'light',
      toggleTheme: vi.fn(),
      isNoir: false,
      isDetailsHidden: false,
      toggleDetailsHidden: vi.fn(),
      audience: 'developer',
      setAudience: vi.fn(),
      prevAudience: null,
      modeTransitionSeed: 0,
      region: 'india',
      setRegion: vi.fn(),
    } as unknown as ReturnType<typeof ThemeContext.useTheme>);

    const { container } = render(<Footer />);

    for (const group of SITE_DIRECTORY_GROUPS) {
      for (const item of group.links) {
        expect(container.querySelector(`a[href="${item.href}"]`)).not.toBeNull();
      }
    }
    expect(container.querySelector('a[href="/admin"]')).toBeNull();
    expect(container.querySelector('a[href="/rag/login"]')).toBeNull();
    expect(container.querySelector('a[href="/auth/confirm"]')).toBeNull();
  });

  it('renders grouped directory tree in Noir view and reveals /admin only for admin email', () => {
    vi.spyOn(ThemeContext, 'useTheme').mockReturnValue({
      theme: 'noir',
      toggleTheme: vi.fn(),
      isNoir: true,
      isDetailsHidden: false,
      toggleDetailsHidden: vi.fn(),
      audience: 'business',
      setAudience: vi.fn(),
      prevAudience: null,
      modeTransitionSeed: 0,
      region: 'global',
      setRegion: vi.fn(),
    } as unknown as ReturnType<typeof ThemeContext.useTheme>);

    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 'admin-1', email: 'prateeqsharma@gmail.com' } as unknown as NonNullable<ReturnType<typeof AuthContext.useAuth>['user']>,
      session: null,
      loading: false,
      loginWithGoogle: vi.fn(),
      loginWithMagicLink: vi.fn(),
      logout: vi.fn(),
      getAccessToken: vi.fn().mockResolvedValue(null),
    });

    const { container } = render(<Footer />);

    for (const group of SITE_DIRECTORY_GROUPS) {
      for (const item of group.links) {
        expect(container.querySelector(`a[href="${item.href}"]`)).not.toBeNull();
      }
    }
    expect(container.querySelector('a[href="/admin"]')).not.toBeNull();
  });
});
