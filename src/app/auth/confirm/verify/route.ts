import { NextResponse } from 'next/server';
import {
  isValidEmailOtpType,
  normalizeAuthOrigin,
  sanitizeAuthNextPath,
  verifyOtpAndRedirect,
} from '@/lib/authCallback';

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = normalizeAuthOrigin(requestUrl.origin);

  let tokenHash = '';
  let otpType = '';
  let rawNext = '';

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  try {
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as Record<string, unknown>;
      tokenHash = typeof body.token_hash === 'string' ? body.token_hash.trim() : '';
      otpType = typeof body.type === 'string' ? body.type.trim() : '';
      rawNext = typeof body.next === 'string' ? body.next : '';
    } else {
      const formData = await request.formData();
      tokenHash = String(formData.get('token_hash') || '').trim();
      otpType = String(formData.get('type') || '').trim();
      rawNext = String(formData.get('next') || '');
    }
  } catch {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('Invalid verification request payload.')}`,
      303
    );
  }

  const targetPath = sanitizeAuthNextPath(rawNext, '/dashboard');

  if (!tokenHash || !isValidEmailOtpType(otpType)) {
    return NextResponse.redirect(
      `${origin}/login?redirect_to=${encodeURIComponent(targetPath)}&error=${encodeURIComponent('Missing or invalid verification token. Request a fresh Magic Link.')}`,
      303
    );
  }

  return verifyOtpAndRedirect({
    request,
    origin,
    tokenHash,
    otpType,
    targetPath,
    redirectStatus: 303,
    errorPath: '/login',
  });
}
