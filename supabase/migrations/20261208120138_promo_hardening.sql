-- Promo Code Hardening, Fixed Total Override ('fixed_price'), Redemption Audit Ledger,
-- and Intake Leads Attribution.

-- 1. Deactivate unbounded live test code NINETYNINE
UPDATE public.promo_codes
SET is_active = FALSE,
    updated_at = timezone('utc'::text, now())
WHERE UPPER(code) = 'NINETYNINE';

-- 2. Normalize existing promo codes & nulls before adding strict constraints
UPDATE public.promo_codes
SET code = UPPER(TRIM(code)),
    currency = COALESCE(NULLIF(UPPER(TRIM(currency)), ''), 'ALL'),
    used_count = COALESCE(used_count, 0),
    updated_at = timezone('utc'::text, now())
WHERE code <> UPPER(TRIM(code))
   OR currency IS NULL
   OR currency <> UPPER(TRIM(currency))
   OR used_count IS NULL;

-- 3. Tighten promo_codes constraints and support fixed_price mode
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

-- 4. Create promo_redemptions audit ledger (service_role only)
CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  promo_code TEXT NOT NULL,
  scope_id UUID REFERENCES public.client_scopes(id) ON DELETE SET NULL,
  scope_code TEXT,
  client_email TEXT,
  playground_order_id UUID REFERENCES public.playground_orders(id) ON DELETE SET NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  discount_amount_inr NUMERIC NOT NULL DEFAULT 0,
  discount_amount_usd NUMERIC NOT NULL DEFAULT 0,
  commission_amount NUMERIC NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('webhook', 'admin', 'playground', 'zero_cost')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow service role full access promo_redemptions" ON public.promo_redemptions;
CREATE POLICY "Allow service role full access promo_redemptions"
  ON public.promo_redemptions TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.promo_redemptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.promo_redemptions TO service_role;

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_code_created
  ON public.promo_redemptions (UPPER(promo_code), created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_scope_unique
  ON public.promo_redemptions (scope_id) WHERE scope_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_playground_unique
  ON public.promo_redemptions (playground_order_id) WHERE playground_order_id IS NOT NULL;

-- 5. Add promo_code tracking column to intake_leads
ALTER TABLE public.intake_leads ADD COLUMN IF NOT EXISTS promo_code TEXT DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_intake_leads_promo_code
  ON public.intake_leads (promo_code) WHERE promo_code IS NOT NULL;

-- 6. Atomic promo redemption RPC (idempotent per scope/order + audit logging)
CREATE OR REPLACE FUNCTION public.redeem_promo_code(
  p_code TEXT,
  p_scope_id UUID DEFAULT NULL,
  p_scope_code TEXT DEFAULT NULL,
  p_client_email TEXT DEFAULT NULL,
  p_playground_order_id UUID DEFAULT NULL,
  p_currency TEXT DEFAULT 'INR',
  p_discount_inr NUMERIC DEFAULT 0,
  p_discount_usd NUMERIC DEFAULT 0,
  p_commission NUMERIC DEFAULT 0,
  p_source TEXT DEFAULT 'webhook'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT;
  v_normalized_source TEXT;
  v_already_exists BOOLEAN := FALSE;
BEGIN
  v_normalized_source := CASE
    WHEN p_source IN ('webhook', 'admin', 'playground', 'zero_cost') THEN p_source
    ELSE 'webhook'
  END;

  IF p_scope_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.promo_redemptions WHERE scope_id = p_scope_id
    ) INTO v_already_exists;
    IF v_already_exists THEN
      RETURN jsonb_build_object('redeemed', true, 'already_recorded', true, 'reason', 'already_recorded');
    END IF;
  END IF;

  IF p_playground_order_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.promo_redemptions WHERE playground_order_id = p_playground_order_id
    ) INTO v_already_exists;
    IF v_already_exists THEN
      RETURN jsonb_build_object('redeemed', true, 'already_recorded', true, 'reason', 'already_recorded');
    END IF;
  END IF;

  UPDATE public.promo_codes
  SET used_count = COALESCE(used_count, 0) + 1,
      updated_at = timezone('utc'::text, now())
  WHERE UPPER(code) = UPPER(TRIM(p_code))
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses)
  RETURNING code INTO v_code;

  IF v_code IS NULL THEN
    RETURN jsonb_build_object('redeemed', false, 'already_recorded', false, 'reason', 'unavailable_or_exhausted');
  END IF;

  BEGIN
    INSERT INTO public.promo_redemptions (
      promo_code,
      scope_id,
      scope_code,
      client_email,
      playground_order_id,
      currency,
      discount_amount_inr,
      discount_amount_usd,
      commission_amount,
      source
    ) VALUES (
      v_code,
      p_scope_id,
      NULLIF(TRIM(COALESCE(p_scope_code, '')), ''),
      NULLIF(LOWER(TRIM(COALESCE(p_client_email, ''))), ''),
      p_playground_order_id,
      CASE WHEN UPPER(COALESCE(p_currency, 'INR')) = 'USD' THEN 'USD' ELSE 'INR' END,
      GREATEST(0, COALESCE(p_discount_inr, 0)),
      GREATEST(0, COALESCE(p_discount_usd, 0)),
      GREATEST(0, COALESCE(p_commission, 0)),
      v_normalized_source
    );
  EXCEPTION WHEN unique_violation THEN
    UPDATE public.promo_codes
    SET used_count = GREATEST(0, COALESCE(used_count, 1) - 1),
        updated_at = timezone('utc'::text, now())
    WHERE code = v_code;
    RETURN jsonb_build_object('redeemed', true, 'already_recorded', true, 'reason', 'already_recorded');
  END;

  RETURN jsonb_build_object('redeemed', true, 'already_recorded', false, 'reason', 'ok', 'code', v_code);
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_promo_code(TEXT, UUID, TEXT, TEXT, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(TEXT, UUID, TEXT, TEXT, UUID, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT) TO service_role;
