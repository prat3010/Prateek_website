-- Atomic, idempotent promo redemption RPC.
-- Increments used_count and writes the audit ledger in one transaction;
-- unique-violation rollback keeps retries from double-counting.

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
