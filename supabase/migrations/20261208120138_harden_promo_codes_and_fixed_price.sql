-- Promo code hardening and fixed total override ('fixed_price') support.
-- Deactivates the unbounded NINETYNINE test code, normalizes stored codes,
-- and enforces discount/currency/usage bounds at the table level.

UPDATE public.promo_codes
SET is_active = FALSE,
    updated_at = timezone('utc'::text, now())
WHERE UPPER(code) = 'NINETYNINE';

UPDATE public.promo_codes
SET code = UPPER(TRIM(code)),
    currency = COALESCE(NULLIF(UPPER(TRIM(currency)), ''), 'ALL'),
    used_count = COALESCE(used_count, 0),
    updated_at = timezone('utc'::text, now())
WHERE code <> UPPER(TRIM(code))
   OR currency IS NULL
   OR currency <> UPPER(TRIM(currency))
   OR used_count IS NULL;

ALTER TABLE public.promo_codes
  DROP CONSTRAINT IF EXISTS promo_codes_discount_type_check,
  DROP CONSTRAINT IF EXISTS promo_codes_code_format_check,
  DROP CONSTRAINT IF EXISTS promo_codes_discount_value_check,
  DROP CONSTRAINT IF EXISTS promo_codes_currency_check,
  DROP CONSTRAINT IF EXISTS promo_codes_percentage_cap_check,
  DROP CONSTRAINT IF EXISTS promo_codes_fixed_currency_check,
  DROP CONSTRAINT IF EXISTS promo_codes_usage_bounds_check;

ALTER TABLE public.promo_codes
  ADD CONSTRAINT promo_codes_discount_type_check
    CHECK (discount_type IN ('percentage', 'fixed', 'fixed_price')),
  ADD CONSTRAINT promo_codes_code_format_check
    CHECK (code = UPPER(TRIM(code)) AND code ~ '^[A-Z0-9_-]{3,50}$'),
  ADD CONSTRAINT promo_codes_discount_value_check
    CHECK (discount_value > 0),
  ADD CONSTRAINT promo_codes_currency_check
    CHECK (currency IN ('ALL', 'INR', 'USD')),
  ADD CONSTRAINT promo_codes_percentage_cap_check
    CHECK (discount_type <> 'percentage' OR discount_value <= 100),
  ADD CONSTRAINT promo_codes_fixed_currency_check
    CHECK (discount_type NOT IN ('fixed', 'fixed_price') OR currency IN ('INR', 'USD')),
  ADD CONSTRAINT promo_codes_usage_bounds_check
    CHECK (used_count >= 0 AND (max_uses IS NULL OR max_uses >= 1));

CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_codes_upper_code_unique
  ON public.promo_codes (UPPER(code));
