import { NextRequest, NextResponse } from 'next/server';
import { validatePromoCodeServer } from '@/lib/promo';
import type { Currency } from '@/lib/pricing';

export async function POST(req: NextRequest) {
  try {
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
      return NextResponse.json(
        { valid: false, error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({
      valid: true,
      code: result.promo.code,
      discountType: result.promo.discountType,
      discountValue: result.promo.discountValue,
      discountAmountINR: result.promo.discountAmountINR,
      discountAmountUSD: result.promo.discountAmountUSD,
      partnerId: result.partnerId,
    });
  } catch (err) {
    console.error('Error validating promo code:', err);
    return NextResponse.json(
      { valid: false, error: 'Internal error validating promo code.' },
      { status: 500 }
    );
  }
}
