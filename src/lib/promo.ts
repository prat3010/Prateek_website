import { supabase } from '@/data/supabase';
import {
  computePromoDiscount,
  getSettlementFxRate,
  type Currency,
  type PromoCurrency,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import {
  PROMO_CODE_PATTERN,
  recordPromoRedemptionServer,
  type RedeemPromoInput,
} from '@/lib/promoRedemption';

export { PROMO_CODE_PATTERN, recordPromoRedemptionServer, type RedeemPromoInput };

export interface PromoCodeRow {
  code: string;
  discount_type: 'percentage' | 'fixed' | 'fixed_price';
  discount_value: number;
  currency: string;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  partner_id: string | null;
}

const FALLBACK_PROMO_CODES: Record<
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

  if (!PROMO_CODE_PATTERN.test(rawCode)) {
    return { valid: false, status: 400, error: 'Promo code must be 3–50 characters (letters, numbers, dashes, underscores).' };
  }

  let promoData: PromoCodeRow | null = null;
  let dbQueryError = false;

  if (supabase) {
    try {
      const tableQuery = supabase.from('promo_codes').select('*');
      const eqQuery = typeof tableQuery?.eq === 'function' ? tableQuery.eq('code', rawCode) : null;
      const { data, error } = await (typeof eqQuery?.maybeSingle === 'function'
        ? eqQuery.maybeSingle()
        : Promise.resolve({ data: null, error: null }));

      if (error) {
        dbQueryError = true;
        console.error('Promo lookup query error:', error);
      } else if (data && typeof data === 'object' && 'discount_type' in data) {
        promoData = data as PromoCodeRow;
      }
    } catch (err) {
      dbQueryError = true;
      console.error('Promo lookup exception:', err);
    }
  }

  if (dbQueryError) {
    return {
      valid: false,
      status: 503,
      error: 'Promo verification service temporarily unavailable. Please try again shortly.',
    };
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

  const usedCount = Number(promoData.used_count ?? 0);
  const maxUses = promoData.max_uses === null || promoData.max_uses === undefined ? null : Number(promoData.max_uses);
  if (maxUses !== null && Number.isFinite(maxUses) && usedCount >= maxUses) {
    return {
      valid: false,
      status: 400,
      error: `Promo code "${rawCode}" has reached its maximum redemption limit.`,
    };
  }

  const rawCurrency = String(promoData.currency || 'ALL').trim().toUpperCase();
  const promoCurrency: PromoCurrency =
    rawCurrency === 'INR' || rawCurrency === 'USD' ? rawCurrency : 'ALL';

  if (
    (promoData.discount_type === 'fixed' || promoData.discount_type === 'fixed_price') &&
    promoCurrency === 'ALL'
  ) {
    return {
      valid: false,
      status: 400,
      error: `Promo code "${rawCode}" must be locked to INR or USD currency.`,
    };
  }

  if (promoCurrency !== 'ALL' && promoCurrency !== currency) {
    return {
      valid: false,
      status: 400,
      error: `Promo code "${rawCode}" is only applicable in ${promoCurrency}.`,
    };
  }

  const discountValue = Number(promoData.discount_value);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    return { valid: false, status: 400, error: `Promo code "${rawCode}" has an invalid discount configuration.` };
  }

  if (promoData.discount_type === 'percentage' && discountValue > 100) {
    return { valid: false, status: 400, error: `Promo code "${rawCode}" exceeds 100% maximum discount.` };
  }

  const fxRate = getSettlementFxRate();
  const subtotalINR = currency === 'INR' ? subtotal : Math.round(subtotal * fxRate);
  const subtotalUSD = currency === 'USD' ? subtotal : Math.round(subtotal / fxRate);

  const seedFixedINR =
    promoData.discount_type === 'fixed'
      ? promoCurrency === 'INR'
        ? Math.round(discountValue)
        : Math.round(discountValue * fxRate)
      : 0;
  const seedFixedUSD =
    promoData.discount_type === 'fixed'
      ? promoCurrency === 'USD'
        ? Math.round(discountValue)
        : Math.round(discountValue / fxRate)
      : 0;

  const { discountINR: discountAmountINR, discountUSD: discountAmountUSD } = computePromoDiscount(
    subtotalINR,
    subtotalUSD,
    {
      code: promoData.code,
      discountType: promoData.discount_type,
      discountValue,
      discountAmountINR: seedFixedINR,
      discountAmountUSD: seedFixedUSD,
      promoCurrency,
    },
    fxRate
  );

  return {
    valid: true,
    promo: {
      code: promoData.code,
      discountType: promoData.discount_type,
      discountValue,
      discountAmountINR,
      discountAmountUSD,
      promoCurrency,
      settlementFxRate: fxRate,
    },
    partnerId: promoData.partner_id,
  };
}
