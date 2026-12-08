-- Promo redemption audit ledger, service_role only.
-- Unique partial indexes make redemption idempotent per scope and per
-- playground order while preserving history for soft-disabled codes.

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
