import { createHmac, randomUUID, timingSafeEqual } from 'crypto';

/**
 * Short-lived HMAC token for the terminal AI routes.
 *
 * Format: base64url(payload).base64url(hmac-sha256(payload))
 * Payload: { sub, iat, exp, jti }
 *
 * TUI_TOKEN_SECRET must be set; there is no development fallback because a
 * predictable secret would let anyone mint tokens.
 */

export const TUI_TOKEN_TTL_SECONDS = 15 * 60;

export interface TuiTokenPayload {
  sub: string;
  iat: number;
  exp: number;
  jti: string;
}

type VerifyResult =
  | { ok: true; payload: TuiTokenPayload }
  | { ok: false; reason: 'malformed' | 'bad_signature' | 'expired' | 'not_yet_valid' | 'replayed' };

const consumedJtis = new Map<string, number>();

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded + '='.repeat((4 - (padded.length % 4)) % 4), 'base64');
}

function getSecret(): string {
  const secret = process.env.TUI_TOKEN_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      'TUI_TOKEN_SECRET is not configured (minimum 16 characters). Terminal tokens are disabled.'
    );
  }
  return secret;
}

function sign(payloadSegment: string, secret: string): string {
  return base64url(createHmac('sha256', secret).update(payloadSegment).digest());
}

function cleanupExpired(nowSeconds: number): void {
  for (const [jti, exp] of consumedJtis) {
    if (exp <= nowSeconds) consumedJtis.delete(jti);
  }
}

export function signTuiToken(
  sub: string,
  options: { ttlSeconds?: number; now?: number } = {}
): { token: string; expiresIn: number; payload: TuiTokenPayload } {
  const now = Math.floor(options.now ?? Date.now() / 1000);
  const ttl = options.ttlSeconds ?? TUI_TOKEN_TTL_SECONDS;
  const payload: TuiTokenPayload = {
    sub,
    iat: now,
    exp: now + ttl,
    jti: randomUUID(),
  };
  const payloadSegment = base64url(JSON.stringify(payload));
  const token = `${payloadSegment}.${sign(payloadSegment, getSecret())}`;
  return { token, expiresIn: ttl, payload };
}

export function verifyTuiToken(
  token: string,
  options: { consume?: boolean; now?: number } = {}
): VerifyResult {
  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'malformed' };

  const [payloadSegment, signature] = parts;
  let expected: string;
  try {
    expected = sign(payloadSegment, getSecret());
  } catch {
    return { ok: false, reason: 'bad_signature' };
  }

  const providedBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'bad_signature' };
  }

  let payload: TuiTokenPayload;
  try {
    payload = JSON.parse(fromBase64url(payloadSegment).toString('utf-8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (
    typeof payload.sub !== 'string' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number' ||
    typeof payload.jti !== 'string'
  ) {
    return { ok: false, reason: 'malformed' };
  }

  const now = Math.floor(options.now ?? Date.now() / 1000);
  if (payload.exp <= now) return { ok: false, reason: 'expired' };
  if (payload.iat > now + 60) return { ok: false, reason: 'not_yet_valid' };

  if (options.consume !== false) {
    cleanupExpired(now);
    if (consumedJtis.has(payload.jti)) return { ok: false, reason: 'replayed' };
    consumedJtis.set(payload.jti, payload.exp);
  }

  return { ok: true, payload };
}

/** Test helper: clear the in-memory replay cache. */
export function resetTuiTokenReplayCache(): void {
  consumedJtis.clear();
}
