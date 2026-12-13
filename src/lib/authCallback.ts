import { NextResponse } from 'next/server';
import type { EmailOtpType, Session } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { sendAdminSignupNotification, sendUserWelcomeNotification } from '@/lib/emailNotification';
import { isAdminEmail } from '@/lib/auth';
import { stitchAnonymousSession } from '@/lib/scopingObservability';

const ALLOWED_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

export function normalizeAuthOrigin(requestUrlOrigin: string): string {
  if (requestUrlOrigin.includes('www.prateeq.in')) {
    return requestUrlOrigin.replace('www.prateeq.in', 'prateeq.in');
  }
  return requestUrlOrigin;
}

/**
 * Restricts post-auth redirects to same-origin relative paths.
 * Rejects protocol-relative (`//`), backslash (`/\`), and absolute external URLs.
 */
export function sanitizeAuthNextPath(rawNext?: string | null, fallback = '/dashboard'): string {
  if (!rawNext || typeof rawNext !== 'string') return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (/^\/[\\/]/.test(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'https://prateeq.invalid');
    if (parsed.origin !== 'https://prateeq.invalid') {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return trimmed;
}

export function isValidEmailOtpType(rawType?: string | null): rawType is EmailOtpType {
  return Boolean(rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType));
}

function readCookieValue(cookieHeader: string, key: string): string {
  const prefix = `${key}=`;
  const raw = cookieHeader
    .split(';')
    .find((c) => c.trim().startsWith(prefix))
    ?.split('=')[1]
    ?.trim();
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return '';
  }
}

export async function completeAuthSessionRedirect(params: {
  request: Request;
  origin: string;
  session: Session;
  targetPath: string;
  providerFallback?: string;
  redirectStatus?: 303 | 307;
}): Promise<NextResponse> {
  const {
    request,
    origin,
    session,
    targetPath,
    providerFallback = 'Google OAuth',
    redirectStatus = 307,
  } = params;

  const user = session.user;
  let redirectPath = sanitizeAuthNextPath(targetPath, '/dashboard');
  if (user && isAdminEmail(user.email) && redirectPath === '/dashboard') {
    redirectPath = '/admin';
  }

  const response = NextResponse.redirect(`${origin}${redirectPath}`, redirectStatus);

  if (user) {
    response.cookies.set('prateeq_active_user', JSON.stringify(user), {
      path: '/',
      maxAge: 2592000,
      sameSite: 'lax',
      secure: origin.startsWith('https:'),
    });

    const createdAtMs = user.created_at ? new Date(user.created_at).getTime() : 0;
    const lastSignInAtMs = user.last_sign_in_at ? new Date(user.last_sign_in_at).getTime() : createdAtMs;
    const isBrandNewUser =
      !user.created_at ||
      Date.now() - createdAtMs < 120000 ||
      Math.abs(lastSignInAtMs - createdAtMs) < 15000;

    if (isBrandNewUser) {
      sendAdminSignupNotification({
        email: user.email || 'unknown@client.com',
        fullName: user.user_metadata?.full_name || user.user_metadata?.name || 'Client',
        provider: user.app_metadata?.provider || providerFallback,
        signedUpAt: user.created_at,
      }).catch((err) => console.warn('Failed to send admin signup notification:', err));

      if (user.email) {
        sendUserWelcomeNotification({
          email: user.email,
          fullName: user.user_metadata?.full_name || user.user_metadata?.name || '',
        }).catch((err) => console.warn('Failed to send user welcome notification:', err));
      }
    }

    const cookieHeader = request.headers.get('cookie') || '';
    const pendingScopeCode = readCookieValue(cookieHeader, 'prateeq_pending_scope_code');
    const pendingDraftToken = readCookieValue(cookieHeader, 'prateeq_draft_token');
    const chatSessionId = readCookieValue(cookieHeader, 'prateeq_chat_session_id');
    const effectiveSessionId = chatSessionId || pendingDraftToken || '';

    try {
      await stitchAnonymousSession(
        effectiveSessionId,
        user.email || '',
        pendingScopeCode,
        pendingDraftToken
      );
    } catch (err) {
      console.warn('Session stitching warning in auth callback:', err);
    }
  }

  return response;
}

export async function verifyOtpAndRedirect(params: {
  request: Request;
  origin: string;
  tokenHash: string;
  otpType: EmailOtpType;
  targetPath: string;
  redirectStatus?: 303 | 307;
  errorPath?: string;
}): Promise<NextResponse> {
  const {
    request,
    origin,
    tokenHash,
    otpType,
    targetPath,
    redirectStatus = 303,
    errorPath,
  } = params;
  const safeTarget = sanitizeAuthNextPath(targetPath, '/dashboard');
  const fallbackErrorPath = sanitizeAuthNextPath(
    errorPath || safeTarget.split('?')[0] || '/dashboard',
    '/dashboard'
  );

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });

    if (!error && data?.session) {
      return completeAuthSessionRedirect({
        request,
        origin,
        session: data.session,
        targetPath: safeTarget,
        providerFallback: 'Magic Link',
        redirectStatus,
      });
    }

    if (error) {
      console.warn('OTP verification warning:', error.message);
      const errUrl = errorPath
        ? `${origin}${fallbackErrorPath}?redirect_to=${encodeURIComponent(safeTarget)}&error=${encodeURIComponent(error.message)}`
        : `${origin}${fallbackErrorPath}?error=${encodeURIComponent(error.message)}`;
      return NextResponse.redirect(errUrl, redirectStatus);
    }
  } catch (err) {
    console.error('OTP verification exception:', err);
    const msg = 'Verification failed. Request a fresh login link.';
    const errUrl = errorPath
      ? `${origin}${fallbackErrorPath}?redirect_to=${encodeURIComponent(safeTarget)}&error=${encodeURIComponent(msg)}`
      : `${origin}${fallbackErrorPath}?error=${encodeURIComponent(msg)}`;
    return NextResponse.redirect(errUrl, redirectStatus);
  }

  return NextResponse.redirect(`${origin}${safeTarget}`, redirectStatus);
}
