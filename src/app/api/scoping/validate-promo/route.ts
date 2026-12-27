import { NextRequest, NextResponse } from 'next/server';
import { validatePromoCodeServer } from '@/lib/promo';
import { getSettlementFxRate, type Currency } from '@/lib/pricing';
import { applyRateLimitHeaders, checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimit(req, {
      scope: 'scoping_validate_promo',
      limit: 20,
      windowSeconds: 60,
      requireSharedStore: true,
    });
    if (!rl.success) {
      return rateLimitResponse(rl);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return applyRateLimitHeaders(
        NextResponse.json({ valid: false, error: 'Invalid JSON request body.' }, { status: 400 }),
        rl
      );
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return applyRateLimitHeaders(
        NextResponse.json({ valid: false, error: 'Request body must be a JSON object.' }, { status: 400 }),
        rl
      );
    }
    const payload = body as Record<string, unknown>;
    const rawCode = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
    const currency: Currency = payload.currency === 'USD' ? 'USD' : 'INR';
    const rawSubtotal = Number(payload.subtotal);
    if (payload.subtotal !== undefined && (!Number.isFinite(rawSubtotal) || rawSubtotal < 0)) {
      return applyRateLimitHeaders(
        NextResponse.json({ valid: false, error: 'Invalid subtotal value.' }, { status: 400 }),
        rl
      );
    }
    const subtotal = Number.isFinite(rawSubtotal) && rawSubtotal >= 0 ? rawSubtotal : 0;

    const result = await validatePromoCodeServer({
      code: rawCode,
      currency,
      subtotal,
    });

    if (!result.valid) {
      return applyRateLimitHeaders(
        NextResponse.json({ valid: false, error: result.error }, { status: result.status }),
        rl
      );
    }

    return applyRateLimitHeaders(
      NextResponse.json({
        valid: true,
        code: result.promo.code,
        discountType: result.promo.discountType,
        discountValue: result.promo.discountValue,
        discountAmountINR: result.promo.discountAmountINR,
        discountAmountUSD: result.promo.discountAmountUSD,
        promoCurrency: result.promo.promoCurrency || 'ALL',
        settlementFxRate: result.promo.settlementFxRate ?? getSettlementFxRate(),
      }),
      rl
    );
  } catch (err) {
    console.error('Error validating promo code:', err);
    return NextResponse.json(
      { valid: false, error: 'Internal error validating promo code.' },
      { status: 500 }
    );
  }
}
