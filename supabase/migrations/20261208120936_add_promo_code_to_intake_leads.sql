-- Attribute intake leads to the promo code that brought them in.

ALTER TABLE public.intake_leads ADD COLUMN IF NOT EXISTS promo_code TEXT DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_intake_leads_promo_code
  ON public.intake_leads (promo_code) WHERE promo_code IS NOT NULL;
