import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { signTuiToken } from '@/lib/tuiToken';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

export const runtime = 'nodejs';

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Mint a short-lived terminal token.
 *
 * Authorized by either a verified Supabase session (browser) or a device code
 * shared out-of-band with the TUI/SSH client (TUI_DEVICE_CODE).
 */
export async function POST(req: NextRequest) {
  const limit = await checkRateLimit(req, {
    scope: 'terminal-token',
    limit: 10,
    windowSeconds: 60,
    requireSharedStore: true,
  });
  if (!limit.success) return rateLimitResponse(limit);

  let body: { device_code?: string; device_id?: string } = {};
  try {
    body = await req.json();
  } catch {
    // A session-authenticated caller may send no body.
  }

  let subject = await getVerifiedSessionEmail(req);

  if (!subject && body.device_code) {
    const expected = process.env.TUI_DEVICE_CODE || '';
    if (expected.length >= 16 && safeEqual(body.device_code, expected)) {
      const deviceId = (body.device_id || 'tui').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64);
      subject = `device:${deviceId || 'tui'}`;
    }
  }

  if (!subject) {
    return NextResponse.json(
      {
        error: 'unauthorized',
        message:
          'Provide a verified Supabase session or a valid device_code to obtain a terminal token.',
      },
      { status: 401 }
    );
  }

  try {
    const { token, expiresIn } = signTuiToken(subject);
    return NextResponse.json(
      { token, token_type: 'Bearer', expires_in: expiresIn },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'X-RateLimit-Backend': limit.engine,
          'X-RateLimit-Limit': String(limit.limit),
          'X-RateLimit-Remaining': String(limit.remaining),
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Token signing failed';
    return NextResponse.json({ error: 'server_misconfigured', message }, { status: 503 });
  }
}
