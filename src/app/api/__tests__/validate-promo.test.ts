import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const promoMocks = vi.hoisted(() => {
  const rows = new Map<string, Record<string, unknown>>();
  let simulateDbError = false;

  const eqFn = vi.fn((_col: string, val: string) => ({
    maybeSingle: vi.fn().mockImplementation(async () => {
      if (simulateDbError) {
        return { data: null, error: { message: 'connection refused' } };
      }
      return { data: rows.get(String(val).toUpperCase()) ?? null, error: null };
    }),
  }));

  const ilikeFn = vi.fn();

  return {
    rows,
    eqFn,
    ilikeFn,
    setDbError(flag: boolean) {
      simulateDbError = flag;
    },
  };
});

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: promoMocks.eqFn,
        ilike: promoMocks.ilikeFn,
      }),
    }),
  },
}));

import { POST } from '../scoping/validate-promo/route';

beforeEach(() => {
  vi.clearAllMocks();
  promoMocks.rows.clear();
  promoMocks.setDbError(false);
});

describe('POST /api/scoping/validate-promo', () => {
  it('returns 400 when promo code is empty', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.10' },
      body: JSON.stringify({ code: '', subtotal: 100000, currency: 'INR' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.valid).toBe(false);
  });

  it('validates PRATEEQ10 (10% discount) successfully via exact .eq match / fallback', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.11' },
      body: JSON.stringify({ code: 'prateeq10', subtotal: 100000, currency: 'INR' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.valid).toBe(true);
    expect(data.code).toBe('PRATEEQ10');
    expect(data.discountType).toBe('percentage');
    expect(data.discountValue).toBe(10);
    expect(data.discountAmountINR).toBe(10000);
    expect(typeof data.settlementFxRate).toBe('number');
    expect(data.settlementFxRate).toBeGreaterThanOrEqual(85);
    expect(promoMocks.eqFn).toHaveBeenCalledWith('code', 'PRATEEQ10');
    expect(promoMocks.ilikeFn).not.toHaveBeenCalled();
  });

  it('validates GROWTH5 (5% discount) successfully', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.12' },
      body: JSON.stringify({ code: 'GROWTH5', subtotal: 200000, currency: 'INR' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.valid).toBe(true);
    expect(data.discountAmountINR).toBe(10000);
  });

  it('returns 404 for invalid/unknown promo codes', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.13' },
      body: JSON.stringify({ code: 'INVALID_CODE_123', subtotal: 100000, currency: 'INR' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.valid).toBe(false);
    expect(data.error).toContain('invalid');
  });

  it('rejects SQL wildcard characters (%) and never uses .ilike enumeration', async () => {
    promoMocks.rows.set('NINETYNINE', {
      code: 'NINETYNINE',
      discount_type: 'percentage',
      discount_value: 99,
      currency: 'ALL',
      max_uses: null,
      used_count: 0,
      is_active: true,
      expires_at: null,
      partner_id: null,
    });

    const req = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.14' },
      body: JSON.stringify({ code: 'NINE%', subtotal: 200000, currency: 'INR' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(promoMocks.ilikeFn).not.toHaveBeenCalled();
  });

  it('computes fixed_price target total (e.g. ₹5 live test) accurately without raising cheaper subtotals', async () => {
    promoMocks.rows.set('TESTFIVE', {
      code: 'TESTFIVE',
      discount_type: 'fixed_price',
      discount_value: '5',
      currency: 'INR',
      max_uses: 5,
      used_count: 0,
      is_active: true,
      expires_at: null,
      partner_id: null,
    });

    const highReq = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.15' },
      body: JSON.stringify({ code: 'TESTFIVE', subtotal: 200000, currency: 'INR' }),
    });
    const highRes = await POST(highReq);
    expect(highRes.status).toBe(200);
    const highData = await highRes.json();
    expect(highData.discountType).toBe('fixed_price');
    expect(highData.discountValue).toBe(5);
    expect(highData.discountAmountINR).toBe(199995);
    expect(highData.promoCurrency).toBe('INR');

    const cheapReq = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.16' },
      body: JSON.stringify({ code: 'TESTFIVE', subtotal: 3, currency: 'INR' }),
    });
    const cheapRes = await POST(cheapReq);
    const cheapData = await cheapRes.json();
    expect(cheapData.discountAmountINR).toBe(0);
  });

  it('fails closed on misconfigured fixed/fixed_price codes with ALL currency and returns 503 on DB error', async () => {
    promoMocks.rows.set('BADFIXED', {
      code: 'BADFIXED',
      discount_type: 'fixed',
      discount_value: 5000,
      currency: 'ALL',
      max_uses: null,
      used_count: 0,
      is_active: true,
      expires_at: null,
      partner_id: null,
    });

    const badFixedReq = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.17' },
      body: JSON.stringify({ code: 'BADFIXED', subtotal: 100000, currency: 'USD' }),
    });
    const badFixedRes = await POST(badFixedReq);
    expect(badFixedRes.status).toBe(400);

    promoMocks.setDbError(true);
    const dbErrReq = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '203.0.113.18' },
      body: JSON.stringify({ code: 'PRATEEQ10', subtotal: 100000, currency: 'INR' }),
    });
    const dbErrRes = await POST(dbErrReq);
    expect(dbErrRes.status).toBe(503);
  });

  it('enforces IP sliding-window rate limit (429 Too Many Requests)', async () => {
    for (let i = 0; i < 20; i++) {
      const okReq = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
        method: 'POST',
        headers: { 'x-real-ip': '198.51.100.240' },
        body: JSON.stringify({ code: 'UNKNOWN', subtotal: 50000, currency: 'INR' }),
      });
      const res = await POST(okReq);
      expect(res.status).toBe(404);
    }

    const blockedReq = new NextRequest('http://localhost:3000/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'x-real-ip': '198.51.100.240' },
      body: JSON.stringify({ code: 'UNKNOWN', subtotal: 50000, currency: 'INR' }),
    });
    const blockedRes = await POST(blockedReq);
    expect(blockedRes.status).toBe(429);
  });
});
