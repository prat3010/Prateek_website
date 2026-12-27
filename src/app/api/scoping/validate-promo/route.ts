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

    const body = await req.json();
    const rawCode = (body.code || '').trim().toUpperCase();
    const currency: Currency = body.currency === 'USD' ? 'USD' : 'INR';
    const subtotal = Number(body.subtotal) || 0;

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
        partnerId: result.partnerId,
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
