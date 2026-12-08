import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,49}$/;
const MAX_FIXED_DISCOUNT = 1_000_000;
const COLUMNS =
  'code, discount_type, discount_value, currency, max_uses, used_count, is_active, expires_at, partner_id, created_at, updated_at';

type DiscountType = 'percentage' | 'fixed' | 'fixed_price';
type PromoCurrency = 'ALL' | 'INR' | 'USD';

interface PromoCodeRow {
  code: string;
  discount_type: DiscountType;
  discount_value: number;
  currency: PromoCurrency;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  expires_at: string | null;
  partner_id: string | null;
  created_at: string;
  updated_at: string;
}

async function authorize(req: Request): Promise<NextResponse | null> {
  const email = await getVerifiedSessionEmail(req);
  if (!email) {
    return NextResponse.json({ error: 'Unauthorized: Session authentication required.' }, { status: 401 });
  }
  if (!isAdminEmail(email)) {
    return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
  }
  return null;
}

function normalizeCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

function parseDiscountType(value: unknown): DiscountType | null {
  return value === 'percentage' || value === 'fixed' || value === 'fixed_price' ? value : null;
}

function parseDiscountValue(value: unknown, type: DiscountType): number | null {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  if (type === 'percentage') {
    return numeric <= 100 ? Math.round(numeric * 100) / 100 : null;
  }
  return numeric <= MAX_FIXED_DISCOUNT ? Math.round(numeric) : null;
}

function discountValueError(type: DiscountType): string {
  if (type === 'percentage') {
    return 'Percentage discounts must be greater than 0 and at most 100.';
  }
  return `${type === 'fixed_price' ? 'Fixed total amount' : 'Fixed discount'} must be greater than 0 and at most ${MAX_FIXED_DISCOUNT.toLocaleString('en-IN')}.`;
}

function parseCurrency(value: unknown): PromoCurrency | null {
  return value === 'ALL' || value === 'INR' || value === 'USD' ? value : null;
}

function parseMaxUses(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(numeric) || numeric < 1) return 'invalid';
  return numeric;
}

function parseExpiresAt(value: unknown): string | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return 'invalid';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'invalid' : date.toISOString();
}

function parsePartnerId(value: unknown): string | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return 'invalid';
  const partnerId = value.trim();
  return partnerId.length <= 100 ? partnerId || null : 'invalid';
}

export async function GET(req: Request) {
  try {
    const denied = await authorize(req);
    if (denied) return denied;
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const { data, error } = await supabase
      .from('promo_codes')
      .select(COLUMNS)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Admin promo codes fetch error:', error);
      return NextResponse.json({ error: 'Could not load promo codes.' }, { status: 500 });
    }

    // Best-effort redemption history summary (non-blocking if table not queried in minimal test mocks)
    let recentRedemptions: unknown[] = [];
    try {
      const { data: redemptionsData, error: redemptionsErr } = await supabase
        .from('promo_redemptions')
        .select('id, promo_code, scope_code, client_email, currency, discount_amount_inr, discount_amount_usd, commission_amount, source, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!redemptionsErr && Array.isArray(redemptionsData)) {
        recentRedemptions = redemptionsData;
      }
    } catch {
      // Non-blocking audit enrichment
    }

    return NextResponse.json({
      promoCodes: (data || []) as PromoCodeRow[],
      recentRedemptions,
    });
  } catch (err) {
    console.error('Admin promo codes GET error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const denied = await authorize(req);
    if (denied) return denied;
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const payload = await req.json().catch(() => null);
    const code = normalizeCode(payload?.code);
    const discountType = parseDiscountType(payload?.discountType);
    const currency = parseCurrency(payload?.currency ?? 'ALL');
    const maxUses = parseMaxUses(payload?.maxUses);
    const expiresAt = parseExpiresAt(payload?.expiresAt);
    const partnerId = parsePartnerId(payload?.partnerId);
    const isActive = payload?.isActive === undefined ? true : payload.isActive === true;

    if (!code) {
      return NextResponse.json(
        { error: 'Use 3–50 characters: letters, numbers, dashes, or underscores.' },
        { status: 400 }
      );
    }
    if (!discountType) {
      return NextResponse.json(
        { error: 'Discount type must be percentage, fixed, or fixed_price.' },
        { status: 400 }
      );
    }
    const discountValue = parseDiscountValue(payload?.discountValue, discountType);
    if (discountValue === null) {
      return NextResponse.json({ error: discountValueError(discountType) }, { status: 400 });
    }
    if (!currency) {
      return NextResponse.json({ error: 'Currency must be ALL, INR, or USD.' }, { status: 400 });
    }
    if ((discountType === 'fixed' || discountType === 'fixed_price') && currency === 'ALL') {
      return NextResponse.json(
        { error: 'Fixed discounts and fixed-total promos must target INR or USD explicitly.' },
        { status: 400 }
      );
    }
    if (maxUses === 'invalid') {
      return NextResponse.json({ error: 'Maximum uses must be a whole number of 1 or more.' }, { status: 400 });
    }
    if (expiresAt === 'invalid') {
      return NextResponse.json({ error: 'Expiry must be a valid date.' }, { status: 400 });
    }
    if (partnerId === 'invalid') {
      return NextResponse.json({ error: 'Partner ID must be 100 characters or fewer.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('promo_codes')
      .insert({
        code,
        discount_type: discountType,
        discount_value: discountValue,
        currency,
        max_uses: maxUses,
        used_count: 0,
        is_active: isActive,
        expires_at: expiresAt,
        partner_id: partnerId,
        created_at: now,
        updated_at: now,
      })
      .select(COLUMNS)
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: `A promo code named "${code}" already exists.` }, { status: 409 });
      }
      console.error('Admin promo code insert error:', error);
      return NextResponse.json({ error: 'Could not create the promo code.' }, { status: 500 });
    }

    return NextResponse.json({ promoCode: data as PromoCodeRow }, { status: 201 });
  } catch (err) {
    console.error('Admin promo codes POST error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const denied = await authorize(req);
    if (denied) return denied;
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const payload = await req.json().catch(() => null);
    const code = normalizeCode(payload?.code);
    if (!code) {
      return NextResponse.json({ error: 'A valid promo code is required.' }, { status: 400 });
    }

    const { data: current, error: lookupError } = await supabase
      .from('promo_codes')
      .select(COLUMNS)
      .eq('code', code)
      .maybeSingle();

    if (lookupError) {
      console.error('Admin promo code lookup error:', lookupError);
      return NextResponse.json({ error: 'Could not load the promo code.' }, { status: 500 });
    }
    if (!current) {
      return NextResponse.json({ error: `Promo code "${code}" was not found.` }, { status: 404 });
    }

    const row = current as PromoCodeRow;
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if ('discountType' in payload || 'discountValue' in payload) {
      const discountType = parseDiscountType(payload.discountType ?? row.discount_type);
      if (!discountType) {
        return NextResponse.json(
          { error: 'Discount type must be percentage, fixed, or fixed_price.' },
          { status: 400 }
        );
      }
      const discountValue = parseDiscountValue(payload.discountValue ?? row.discount_value, discountType);
      if (discountValue === null) {
        return NextResponse.json({ error: discountValueError(discountType) }, { status: 400 });
      }
      update.discount_type = discountType;
      update.discount_value = discountValue;
    }

    if ('currency' in payload) {
      const currency = parseCurrency(payload.currency);
      if (!currency) {
        return NextResponse.json({ error: 'Currency must be ALL, INR, or USD.' }, { status: 400 });
      }
      update.currency = currency;
    }

    const resultingType = (update.discount_type as DiscountType | undefined) ?? row.discount_type;
    const resultingCurrency = (update.currency as PromoCurrency | undefined) ?? row.currency;
    if ((resultingType === 'fixed' || resultingType === 'fixed_price') && resultingCurrency === 'ALL') {
      return NextResponse.json(
        { error: 'Fixed discounts and fixed-total promos must target INR or USD explicitly.' },
        { status: 400 }
      );
    }

    if ('maxUses' in payload) {
      const maxUses = parseMaxUses(payload.maxUses);
      if (maxUses === 'invalid') {
        return NextResponse.json({ error: 'Maximum uses must be a whole number of 1 or more.' }, { status: 400 });
      }
      if (maxUses !== null && maxUses < row.used_count) {
        return NextResponse.json(
          { error: `Maximum uses cannot be lower than the ${row.used_count} already redeemed.` },
          { status: 400 }
        );
      }
      update.max_uses = maxUses;
    }

    if ('expiresAt' in payload) {
      const expiresAt = parseExpiresAt(payload.expiresAt);
      if (expiresAt === 'invalid') {
        return NextResponse.json({ error: 'Expiry must be a valid date.' }, { status: 400 });
      }
      update.expires_at = expiresAt;
    }

    if ('partnerId' in payload) {
      const partnerId = parsePartnerId(payload.partnerId);
      if (partnerId === 'invalid') {
        return NextResponse.json({ error: 'Partner ID must be 100 characters or fewer.' }, { status: 400 });
      }
      update.partner_id = partnerId;
    }

    if ('isActive' in payload) {
      if (typeof payload.isActive !== 'boolean') {
        return NextResponse.json({ error: 'Active must be true or false.' }, { status: 400 });
      }
      update.is_active = payload.isActive;
    }

    if (Object.keys(update).length === 1) {
      return NextResponse.json({ error: 'No changes were provided.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('promo_codes')
      .update(update)
      .eq('code', code)
      .select(COLUMNS)
      .single();

    if (error) {
      console.error('Admin promo code update error:', error);
      return NextResponse.json({ error: 'Could not update the promo code.' }, { status: 500 });
    }

    return NextResponse.json({ promoCode: data as PromoCodeRow });
  } catch (err) {
    console.error('Admin promo codes PATCH error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
