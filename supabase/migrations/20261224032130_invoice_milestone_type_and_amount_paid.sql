-- H3: Require explicit milestone typing on invoices so ad-hoc invoices can
-- never be inferred as the final balance milestone.
-- H2: Track partial payments explicitly on the invoice ledger.
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS milestone_type TEXT;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC NOT NULL DEFAULT 0;

-- One-time backfill for legacy invoices created before milestone_type existed.
-- Only system-generated milestone names are mapped; everything else stays custom.
UPDATE public.invoices
SET milestone_type = CASE
  WHEN milestone_name ~* 'final.*balance|final milestone' THEN 'balance'
  WHEN milestone_name ~* 'staging beta|beta milestone' THEN 'beta'
  WHEN milestone_name ~* 'upfront problem diagnosis|100% upfront' THEN 'full'
  WHEN milestone_name ~* 'scope deposit|development lock' THEN 'deposit'
  WHEN milestone_name ~* '^phase 2 change order' THEN 'change_order'
  ELSE 'custom'
END
WHERE milestone_type IS NULL;
