import { supabase } from '@/data/supabase';
import { getSettlementFxRate, type Currency, type PromoDiscountInfo } from '@/lib/pricing';

export interface PromoCodeRow {
  code: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  currency: string;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  partner_id: string | null;
}

export const FALLBACK_PROMO_CODES: Record<
  string,
  Omit<PromoCodeRow, 'max_uses' | 'used_count' | 'expires_at' | 'partner_id'>
> = {
  PRATEEQ10: {
    code: 'PRATEEQ10',
    discount_type: 'percentage',
    discount_value: 10,
    currency: 'ALL',
    is_active: true,
  },
  GROWTH5: {
    code: 'GROWTH5',
    discount_type: 'percentage',
    discount_value: 5,
    currency: 'ALL',
    is_active: true,
  },
  PARTNER20: {
    code: 'PARTNER20',
    discount_type: 'percentage',
    discount_value: 20,
    currency: 'ALL',
    is_active: true,
  },
  FOUNDER50: {
    code: 'FOUNDER50',
    discount_type: 'fixed',
    discount_value: 5000,
    currency: 'INR',
    is_active: true,
  },
};

export type PromoValidationResult =
  | {
      valid: true;
      promo: PromoDiscountInfo;
      partnerId: string | null;
    }
  | {
      valid: false;
      status: number;
      error: string;
    };

/**
 * Authoritatively validates a promo code against Supabase `promo_codes` and
 * computes server-verified INR/USD discount amounts. The bundled fallback is
 * development-only so a deleted or inactive production code cannot still work.
 */
export async function validatePromoCodeServer(input: {
  code: string;
  currency: Currency;
  subtotal: number;
}): Promise<PromoValidationResult> {
  const rawCode = (input.code || '').trim().toUpperCase();
  const currency: Currency = input.currency === 'USD' ? 'USD' : 'INR';
  const subtotal = Math.max(0, Number(input.subtotal) || 0);

  if (!rawCode) {
    return { valid: false, status: 400, error: 'Please enter a promo code.' };
  }

  let promoData: PromoCodeRow | null = null;

  if (supabase) {
    try {
      const query = supabase
        .from('promo_codes')
        .select('*')
        .ilike('code', rawCode);
      const { data, error } = await (typeof query.maybeSingle === 'function'
        ? query.maybeSingle()
        : Promise.resolve({ data: null, error: null }));

      if (!error && data && typeof data === 'object' && 'discount_type' in data) {
        promoData = data as PromoCodeRow;
      }
    } catch {
      // Fall back to baseline codes when promo_codes query is mocked/unavailable
    }
  }

  const allowBundledFallback = process.env.NODE_ENV !== 'production';
  if (!promoData && allowBundledFallback && FALLBACK_PROMO_CODES[rawCode]) {
    const fb = FALLBACK_PROMO_CODES[rawCode];
    promoData = {
      ...fb,
      max_uses: null,
      used_count: 0,
      expires_at: null,
      partner_id: null,
    };
  }

  if (!promoData) {
    return { valid: false, status: 404, error: `Promo code "${rawCode}" is invalid.` };
  }

  if (!promoData.is_active) {
    return { valid: false, status: 400, error: `Promo code "${rawCode}" is no longer active.` };
  }

  if (promoData.expires_at && new Date(promoData.expires_at) < new Date()) {
    return { valid: false, status: 400, error: `Promo code "${rawCode}" has expired.` };
  }

  if (promoData.max_uses !== null && promoData.used_count >= promoData.max_uses) {
    return {
      valid: false,
      status: 400,
      error: `Promo code "${rawCode}" has reached its maximum redemption limit.`,
    };
  }

  if (promoData.currency !== 'ALL' && promoData.currency !== currency) {
    return {
      valid: false,
      status: 400,
      error: `Promo code "${rawCode}" is only applicable in ${promoData.currency}.`,
    };
  }

  const fxRate = getSettlementFxRate();
  let discountAmountINR = 0;
  let discountAmountUSD = 0;

  if (promoData.discount_type === 'percentage') {
    const rate = promoData.discount_value / 100;
    if (currency === 'INR') {
      discountAmountINR = Math.round(subtotal * rate);
      discountAmountUSD = Math.round((subtotal / fxRate) * rate);
    } else {
      discountAmountUSD = Math.round(subtotal * rate);
      discountAmountINR = Math.round(subtotal * fxRate * rate);
    }
  } else {
    if (promoData.currency === 'INR') {
      discountAmountINR = promoData.discount_value;
      discountAmountUSD = Math.round(promoData.discount_value / fxRate);
    } else if (promoData.currency === 'USD') {
      discountAmountUSD = promoData.discount_value;
      discountAmountINR = Math.round(promoData.discount_value * fxRate);
    } else {
      discountAmountINR =
        currency === 'INR' ? promoData.discount_value : Math.round(promoData.discount_value * fxRate);
      discountAmountUSD =
        currency === 'USD' ? promoData.discount_value : Math.round(promoData.discount_value / fxRate);
    }
  }

  return {
    valid: true,
    promo: {
      code: promoData.code,
      discountType: promoData.discount_type,
      discountValue: promoData.discount_value,
      discountAmountINR,
      discountAmountUSD,
    },
    partnerId: promoData.partner_id,
  };
}
