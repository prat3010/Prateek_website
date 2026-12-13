import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  completeAuthSessionRedirect,
  isValidEmailOtpType,
  normalizeAuthOrigin,
  sanitizeAuthNextPath,
  verifyOtpAndRedirect,
} from '@/lib/authCallback';

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const otpType = requestUrl.searchParams.get('type');
  const error = requestUrl.searchParams.get('error');
  const errorDescription = requestUrl.searchParams.get('error_description');
  const targetPath = sanitizeAuthNextPath(requestUrl.searchParams.get('next'), '/dashboard');
  const origin = normalizeAuthOrigin(requestUrl.origin);

  if (error || errorDescription) {
    console.error('Supabase Auth Callback Error:', error, errorDescription);
    const errMessage = encodeURIComponent(errorDescription || error || 'OAuth authentication failed.');
    const destinationPath = sanitizeAuthNextPath(targetPath.split('?')[0], '/dashboard');
    return NextResponse.redirect(`${origin}${destinationPath}?error=${errMessage}`);
  }

  if (code) {
    try {
      const supabase = await createClient();
      const { data, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);

      if (!exchangeErr && data?.session) {
        return completeAuthSessionRedirect({
          request,
          origin,
          session: data.session,
          targetPath,
          providerFallback: 'Google OAuth',
          redirectStatus: 307,
        });
      }

      if (exchangeErr) {
        console.warn('OAuth code exchange warning in callback:', exchangeErr.message);
        const destinationPath = sanitizeAuthNextPath(targetPath.split('?')[0], '/dashboard');
        return NextResponse.redirect(
          `${origin}${destinationPath}?error=${encodeURIComponent(exchangeErr.message)}`
        );
      }
    } catch (err) {
      console.error('OAuth callback handler exception:', err);
    }
  } else if (tokenHash && isValidEmailOtpType(otpType)) {
    return verifyOtpAndRedirect({
      request,
      origin,
      tokenHash,
      otpType,
      targetPath,
      redirectStatus: 307,
    });
  }

  return NextResponse.redirect(`${origin}${targetPath}`);
}
