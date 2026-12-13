import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GET } from '../callback/route';
import { POST as confirmVerifyPost } from '../confirm/verify/route';
import AuthConfirmPage from '../confirm/page';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
      verifyOtp: mockVerifyOtp,
    },
  })),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendAdminSignupNotification: vi.fn(async () => ({})),
  sendUserWelcomeNotification: vi.fn(async () => true),
}));

const mockStitchAnonymousSession = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/scopingObservability', () => ({
  stitchAnonymousSession: (...args: unknown[]) => mockStitchAnonymousSession(...args),
}));

describe('Auth Callback Route (GET /auth/callback)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exchanges PKCE code for session and redirects to target path', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'u1',
            email: 'client@example.com',
            user_metadata: { name: 'Test Client' },
            app_metadata: { provider: 'google' },
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const req = new Request('https://prateeq.in/auth/callback?code=valid-code&next=/dashboard?scopeCode=SC-123');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://prateeq.in/dashboard?scopeCode=SC-123');
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('valid-code');
    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toContain('prateeq_active_user');
  });

  it('verifies passwordless magic link token_hash and type', async () => {
    mockVerifyOtp.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'u2',
            email: 'magic@company.com',
            user_metadata: { full_name: 'Magic User' },
            app_metadata: {},
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const req = new Request('https://prateeq.in/auth/callback?token_hash=magic-hash&type=email&next=/rag/app');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://prateeq.in/rag/app');
    expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: 'magic-hash', type: 'email' });
    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toContain('prateeq_active_user');
  });

  it('does NOT hijack admin redirect when target path includes query parameters', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'admin1',
            email: 'prateeqsharma@gmail.com', // Admin email
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const target = '/dashboard?scopeCode=SC-999&imported=true';
    const req = new Request(`https://prateeq.in/auth/callback?code=admin-code&next=${encodeURIComponent(target)}`);
    const res = await GET(req);

    expect(res.status).toBe(307);
    // Must preserve query params rather than hijacking to /admin
    expect(res.headers.get('location')).toBe(`https://prateeq.in${target}`);
  });

  it('redirects admin to /admin when target path is exactly /dashboard', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'admin1',
            email: 'prateeqsharma@gmail.com', // Admin email
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const req = new Request('https://prateeq.in/auth/callback?code=admin-code&next=/dashboard');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://prateeq.in/admin');
  });

  it('handles auth error in query parameters gracefully by redirecting with error', async () => {
    const req = new Request('https://prateeq.in/auth/callback?error=access_denied&error_description=User+cancelled&next=/dashboard');
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/dashboard?error=User%20cancelled');
  });

  it('triggers session stitching when pending scope or draft cookies are present', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'u-stitch',
            email: 'converted@lead.com',
            user_metadata: { name: 'Converted Lead' },
            app_metadata: { provider: 'google' },
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const req = new Request('https://prateeq.in/auth/callback?code=stitch-code&next=/dashboard', {
      headers: {
        cookie: 'prateeq_pending_scope_code=SCOPE-98765; prateeq_draft_token=draft_token_123',
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(mockStitchAnonymousSession).toHaveBeenCalledWith(
      'draft_token_123',
      'converted@lead.com',
      'SCOPE-98765',
      'draft_token_123'
    );
  });

  it('prioritizes prateeq_chat_session_id over draft token for session stitching while preserving draft token', async () => {
    mockExchangeCodeForSession.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'u-chat-stitch',
            email: 'chatprospect@example.com',
            user_metadata: { name: 'Chat Prospect' },
            app_metadata: { provider: 'google' },
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const req = new Request('https://prateeq.in/auth/callback?code=chat-code&next=/dashboard', {
      headers: {
        cookie: 'prateeq_chat_session_id=chat_sess_999; prateeq_draft_token=draft_token_123; prateeq_pending_scope_code=SCOPE-44556',
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(mockStitchAnonymousSession).toHaveBeenCalledWith(
      'chat_sess_999',
      'chatprospect@example.com',
      'SCOPE-44556',
      'draft_token_123'
    );
  });

  it('rejects protocol-relative // and backslash /\\ open-redirect next targets', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: 'u-safe',
            email: 'safe@example.com',
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const doubleSlash = await GET(
      new Request('https://prateeq.in/auth/callback?code=c1&next=//evil.com')
    );
    expect(doubleSlash.headers.get('location')).toBe('https://prateeq.in/dashboard');

    const backslash = await GET(
      new Request('https://prateeq.in/auth/callback?code=c2&next=/\\evil.com')
    );
    expect(backslash.headers.get('location')).toBe('https://prateeq.in/dashboard');
  });
});

describe('Scanner-Safe Auth Confirm Interstitial (/auth/confirm & POST /auth/confirm/verify)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the confirm button form without calling verifyOtp during page render', async () => {
    const element = await AuthConfirmPage({
      searchParams: Promise.resolve({
        token_hash: 'hash-abc',
        type: 'magiclink',
        next: '/dashboard?setup_password=1',
      }),
    });
    const html = renderToStaticMarkup(element as React.ReactElement);

    expect(mockVerifyOtp).not.toHaveBeenCalled();
    expect(html).toContain('action="/auth/confirm/verify"');
    expect(html).toContain('method="POST"');
    expect(html).toContain('Confirm &amp; Open Workspace');
  });

  it('verifies OTP on POST /auth/confirm/verify, sets session cookie, and rejects // or /\\ next paths', async () => {
    mockVerifyOtp.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'u-confirm',
            email: 'invited@company.com',
            user_metadata: { full_name: 'Invited Client' },
            app_metadata: {},
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });

    const form = new FormData();
    form.set('token_hash', 'hash-confirm-1');
    form.set('type', 'magiclink');
    form.set('next', '/dashboard?setup_password=1');

    const res = await confirmVerifyPost(
      new Request('https://prateeq.in/auth/confirm/verify', {
        method: 'POST',
        body: form,
      })
    );

    expect(res.status).toBe(303);
    expect(mockVerifyOtp).toHaveBeenCalledWith({
      token_hash: 'hash-confirm-1',
      type: 'magiclink',
    });
    expect(res.headers.get('location')).toBe('https://prateeq.in/dashboard?setup_password=1');
    expect(res.headers.get('set-cookie')).toContain('prateeq_active_user');

    mockVerifyOtp.mockResolvedValueOnce({
      data: {
        session: {
          user: {
            id: 'u-confirm-2',
            email: 'invited@company.com',
            created_at: new Date().toISOString(),
          },
        },
      },
      error: null,
    });
    const evilForm = new FormData();
    evilForm.set('token_hash', 'hash-confirm-2');
    evilForm.set('type', 'magiclink');
    evilForm.set('next', '//evil.com');
    const evilRes = await confirmVerifyPost(
      new Request('https://prateeq.in/auth/confirm/verify', {
        method: 'POST',
        body: evilForm,
      })
    );
    expect(evilRes.headers.get('location')).toBe('https://prateeq.in/dashboard');
  });
});
