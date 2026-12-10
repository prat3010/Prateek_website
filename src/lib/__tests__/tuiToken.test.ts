import { beforeEach, describe, expect, it } from 'vitest';
import {
  resetTuiTokenReplayCache,
  signTuiToken,
  verifyTuiToken,
} from '@/lib/tuiToken';

describe('tuiToken', () => {
  beforeEach(() => {
    process.env.TUI_TOKEN_SECRET = 'unit-test-token-secret-0123456789';
    resetTuiTokenReplayCache();
  });

  it('signs and verifies a token', () => {
    const { token, payload } = signTuiToken('user@example.com');
    const result = verifyTuiToken(token);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.sub).toBe('user@example.com');
      expect(result.payload.jti).toBe(payload.jti);
    }
  });

  it('rejects expired tokens', () => {
    const { token } = signTuiToken('user@example.com', { ttlSeconds: -1 });
    expect(verifyTuiToken(token)).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejects tampered signatures', () => {
    const { token } = signTuiToken('user@example.com');
    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifyTuiToken(tampered).ok).toBe(false);
  });

  it('rejects token replay once consumed', () => {
    const { token } = signTuiToken('user@example.com');
    expect(verifyTuiToken(token).ok).toBe(true);
    expect(verifyTuiToken(token)).toEqual({ ok: false, reason: 'replayed' });
  });

  it('fails closed when the secret is missing', () => {
    delete process.env.TUI_TOKEN_SECRET;
    expect(() => signTuiToken('user')).toThrow(/TUI_TOKEN_SECRET/);
    expect(verifyTuiToken('a.b')).toEqual({ ok: false, reason: 'bad_signature' });
  });
});
