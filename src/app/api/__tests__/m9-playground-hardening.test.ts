import crypto from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({
  order: null as Record<string, unknown> | null,
  productRow: null as Record<string, unknown> | null,
  licenseInsertError: null as { message: string } | null,
  existingLicense: null as { license_key: string } | null,
  downloadUpdateError: null as { message: string } | null,
  signedUrl: 'https://storage.example/signed.zip',
  wonRace: true,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/emailNotification', () => ({
  sendPlaygroundFulfillmentEmail: vi.fn(async () => undefined),
}));

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'playground_orders') {
        return {
          select: vi.fn(() => {
            const chain = {
              eq: vi.fn(() => chain),
              maybeSingle: vi.fn(async () => ({ data: mocks.order, error: null })),
              single: vi.fn(async () => ({ data: mocks.order, error: null })),
            };
            return chain;
          }),
          update: vi.fn(() => {
            const chain = {
              eq: vi.fn(() => chain),
              lt: vi.fn(() => chain),
              select: vi.fn(() => ({
                single: vi.fn(async () =>
                  mocks.wonRace
                    ? { data: mocks.order, error: null }
                    : { data: null, error: { message: 'already paid' } }
                ),
                then: (resolve: (v: unknown) => void) =>
                  resolve(
                    mocks.downloadUpdateError
                      ? { data: null, error: mocks.downloadUpdateError }
                      : { data: [{ id: 'ord-1', download_count: 1 }], error: null }
                  ),
              })),
            };
            return chain;
          }),
        };
      }
      if (table === 'playground_products') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: mocks.productRow, error: null })),
            })),
          })),
        };
      }
      if (table === 'playground_licenses') {
        return {
          insert: vi.fn(async () => ({ error: mocks.licenseInsertError })),
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: mocks.existingLicense, error: null })),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: null, error: null })) })) })),
      };
    }),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi.fn(async () => ({ data: { signedUrl: mocks.signedUrl }, error: null })),
      })),
    },
  },
}));

import { POST as verifyPOST } from '@/app/api/playground/checkout/verify/route';
import { GET as downloadGET } from '@/app/api/playground/download/route';
import {
  normalizePlaygroundProduct,
  recordPlaygroundAffiliateCommission,
  resolvePlaygroundTierPackage,
  type PlaygroundOrderRow,
} from '@/lib/playgroundCommerce';

const SECRET = 'rzp_test_secret_m9';

function sign(orderId: string, paymentId: string) {
  return crypto.createHmac('sha256', SECRET).update(`${orderId}|${paymentId}`).digest('hex');
}

describe('M9 playground hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('RAZORPAY_KEY_SECRET', SECRET);
    vi.stubEnv('RAZORPAY_KEY_ID', '');
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', '');
    mocks.wonRace = true;
    mocks.licenseInsertError = null;
    mocks.existingLicense = null;
    mocks.downloadUpdateError = null;
    mocks.productRow = null;
    mocks.order = {
      id: 'ord-1',
      order_number: 'ORD-PLAY-20261227-AAAA',
      product_slug: 'test-pack',
      product_title: 'Test Pack',
      customer_email: 'buyer@example.com',
      tier_id: 'team',
      amount: 2499,
      currency: 'INR',
      status: 'pending',
      razorpay_order_id: 'order_rzp_1',
      razorpay_payment_id: 'pay_rzp_1',
      download_token: 'tok-123',
      download_count: 0,
      max_downloads: 5,
    };
  });

  it('returns 500 when license insert fails and no existing license exists', async () => {
    mocks.licenseInsertError = { message: 'insert failed' };
    const req = new Request('http://localhost/api/playground/checkout/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: 'ord-1',
        razorpayOrderId: 'order_rzp_1',
        razorpayPaymentId: 'pay_rzp_1',
        razorpaySignature: sign('order_rzp_1', 'pay_rzp_1'),
      }),
    });
    const res = await verifyPOST(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.success).toBeUndefined();
  });

  it('returns 503 instead of PENDING_LICENSE when race loser finds no license', async () => {
    mocks.wonRace = false;
    mocks.existingLicense = null;
    const req = new Request('http://localhost/api/playground/checkout/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: 'ord-1',
        razorpayOrderId: 'order_rzp_1',
        razorpayPaymentId: 'pay_rzp_1',
        razorpaySignature: sign('order_rzp_1', 'pay_rzp_1'),
      }),
    });
    const res = await verifyPOST(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.licenseKey).toBeUndefined();
  });

  it('normalizes snake_case DB pricing_tiers and download_package_key for tier resolution', () => {
    const normalized = normalizePlaygroundProduct({
      slug: 'my-kit',
      download_package_key: 'my-kit/base.zip',
      pricing_tiers: [
        {
          id: 'team',
          name: 'Team',
          priceINR: 7999,
          priceUSD: 99,
          downloadKey: 'my-kit/team.zip',
          licenseType: 'commercial_team',
        },
      ],
    });
    const resolved = resolvePlaygroundTierPackage(normalized, 'team');
    expect(resolved.packageKey).toBe('my-kit/team.zip');
    expect(resolved.licenseType).toBe('commercial_team');
  });

  it('does not record affiliate commission for unknown or partnerless referral codes', async () => {
    const updateMock = vi.fn();
    const mockClient = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
        update: updateMock,
      })),
    } as unknown as SupabaseClient;

    const result = await recordPlaygroundAffiliateCommission(mockClient, {
      ...(mocks.order as unknown as PlaygroundOrderRow),
      referral_code: 'FAKEPARTNER',
    });
    expect(result).toBeNull();
    expect(updateMock).not.toHaveBeenCalled();

    const partnerlessClient = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: { code: 'NOPARTNER', partner_id: null, is_active: true, expires_at: null },
              error: null,
            })),
          })),
        })),
        update: updateMock,
      })),
    } as unknown as SupabaseClient;

    const result2 = await recordPlaygroundAffiliateCommission(partnerlessClient, {
      ...(mocks.order as unknown as PlaygroundOrderRow),
      referral_code: 'NOPARTNER',
    });
    expect(result2).toBeNull();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('returns 503 instead of 403 quota exceeded when download counter update hits DB error', async () => {
    mocks.order = { ...(mocks.order as Record<string, unknown>), status: 'paid' };
    mocks.downloadUpdateError = { message: 'db connection reset' };
    const req = new NextRequest(
      'http://localhost/api/playground/download?token=tok-123&order=ORD-PLAY-20261227-AAAA'
    );
    const res = await downloadGET(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).not.toMatch(/quota exceeded/i);
  });
});
