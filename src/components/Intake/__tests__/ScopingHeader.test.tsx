import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import ScopingHeader from '@/app/scoping/ScopingHeader';
import * as ThemeContextModule from '@/context/ThemeContext';

describe('ScopingHeader Component', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  it('renders navigation backlink, edition pill, scrambler title, warm estimate subtitle, and human strip in developer mode (light theme)', () => {
    vi.spyOn(ThemeContextModule, 'useTheme').mockReturnValue({
      theme: 'light',
      toggleTheme: vi.fn(),
      isNoir: false,
      isDetailsHidden: false,
      toggleDetailsHidden: vi.fn(),
      audience: 'developer',
      prevAudience: 'developer',
      setAudience: vi.fn(),
      modeTransitionSeed: 0,
      region: 'global',
      setRegion: vi.fn(),
    });

    render(<ScopingHeader />);

    expect(screen.getByText(/Return to Base/i)).toBeDefined();
    expect(screen.getByText(/VOL\. 26 • SPEC-DRIVEN ARCHITECTURE LAB/i)).toBeDefined();
    expect(screen.getByText(/PROJECT SCOPING LAB \/\/ INSTANT ESTIMATE/i)).toBeDefined();
    expect(screen.getByText(/Instant estimate \(fixed price after review\)/i)).toBeDefined();
    expect(screen.getByText(/no sales calls/i)).toBeDefined();

    // Human strip in developer mode (Azure portrait)
    expect(screen.getByText(/Prateeq Sharma — Independent Full-Stack & AI Engineer/i)).toBeDefined();
    expect(screen.getByText(/within 24 hours/i)).toBeDefined();
    const portrait = screen.getByAltText(/Prateeq Sharma/i);
    expect(decodeURIComponent(portrait.getAttribute('src') || '')).toContain('/images/profile-comic.webp');
    const msgLink = screen.getByRole('link', { name: /Message me/i });
    expect(msgLink.getAttribute('href')).toBe('/#contact');
  });

  it('renders noir architecture title and noir portrait in noir theme', () => {
    vi.spyOn(ThemeContextModule, 'useTheme').mockReturnValue({
      theme: 'noir',
      toggleTheme: vi.fn(),
      isNoir: true,
      isDetailsHidden: false,
      toggleDetailsHidden: vi.fn(),
      audience: 'developer',
      prevAudience: 'developer',
      setAudience: vi.fn(),
      modeTransitionSeed: 0,
      region: 'global',
      setRegion: vi.fn(),
    });

    render(<ScopingHeader />);

    expect(screen.getByText(/PROJECT SCOPING LAB \/\/ ARCHITECTURE LAB/i)).toBeDefined();
    const portrait = screen.getByAltText(/Prateeq Sharma/i);
    expect(decodeURIComponent(portrait.getAttribute('src') || '')).toContain('/images/profile-noir.webp');
  });

  it('defaults locally to business copy when audience === null without persisting cookie or localStorage', () => {
    const mockSetAudience = vi.fn();
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          store[key] = String(val);
        }),
        removeItem: vi.fn((key: string) => {
          delete store[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(store)) delete store[k];
        }),
      },
      writable: true,
      configurable: true,
    });

    try {
      document.cookie = 'audience=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

      vi.spyOn(ThemeContextModule, 'useTheme').mockReturnValue({
        theme: 'light',
        toggleTheme: vi.fn(),
        isNoir: false,
        isDetailsHidden: false,
        toggleDetailsHidden: vi.fn(),
        audience: null,
        prevAudience: null,
        setAudience: mockSetAudience,
        modeTransitionSeed: 0,
        region: 'global',
        setRegion: vi.fn(),
      });

      render(<ScopingHeader defaultAudience="business" />);

      expect(screen.getByText(/FIXED-SCOPE SOFTWARE & AI/i)).toBeDefined();
      expect(screen.getByRole('heading', { level: 1, name: /Tell me what you need\. See the price\./i })).toBeDefined();
      expect(screen.getByText(/instant estimate upfront/i)).toBeDefined();
      expect(screen.getByText(/fixed price after review/i)).toBeDefined();
      expect(screen.getByText(/Prateeq Sharma — Independent Full-Stack & AI Engineer/i)).toBeDefined();
      expect(mockSetAudience).not.toHaveBeenCalled();
      expect(document.cookie).not.toContain('audience=');
      expect(window.localStorage.getItem('audience')).toBeNull();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });
});
