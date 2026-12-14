import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const resendSendSpy = vi.fn<
  (payload: { html: string }) => Promise<{ data: { id: string }; error: null }>
>(async () => ({ data: { id: 'email-1' }, error: null }));

vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = {
      send: resendSendSpy,
    };
  },
}));

import { sendClientScopeAllotmentNotification } from '@/lib/emailNotification';

describe('sendClientScopeAllotmentNotification', () => {
  const prevApiKey = process.env.RESEND_API_KEY;
  const prevTz = process.env.TZ;

  beforeEach(() => {
    resendSendSpy.mockClear();
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.TZ = 'America/Los_Angeles';
  });

  afterEach(() => {
    if (prevApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevApiKey;
    if (prevTz === undefined) delete process.env.TZ;
    else process.env.TZ = prevTz;
  });

  it('formats date-only validUntil in UTC calendar day without shifting across negative timezone offsets', async () => {
    const ok = await sendClientScopeAllotmentNotification({
      clientEmail: 'client@acme.io',
      companyName: 'Acme Corp',
      scopeCode: 'SCOPE-UTC-1',
      baseEngineTitle: 'Custom SaaS App',
      totalCostUSD: 2500,
      currency: 'USD',
      inviteUrl: 'https://prateeq.in/auth/confirm?token_hash=abc&type=magiclink',
      validUntil: '2027-01-15',
    });

    expect(ok).toBe(true);
    expect(resendSendSpy).toHaveBeenCalledTimes(1);
    const callArg = resendSendSpy.mock.calls[0]?.[0];
    expect(callArg?.html).toContain('Jan 15, 2027');
    expect(callArg?.html).not.toContain('Jan 14, 2027');
  });

  it('omits valid-until banner instead of rendering Invalid Date when validUntil is unparseable', async () => {
    const ok = await sendClientScopeAllotmentNotification({
      clientEmail: 'client@acme.io',
      companyName: 'Acme Corp',
      scopeCode: 'SCOPE-UTC-2',
      baseEngineTitle: 'Custom SaaS App',
      totalCostUSD: 2500,
      currency: 'USD',
      inviteUrl: 'https://prateeq.in/auth/confirm?token_hash=abc&type=magiclink',
      validUntil: 'not-a-valid-date',
    });

    expect(ok).toBe(true);
    const callArg = resendSendSpy.mock.calls[0]?.[0];
    expect(callArg?.html).not.toContain('Invalid Date');
    expect(callArg?.html).not.toContain('Quote Valid Until:');
  });
});
