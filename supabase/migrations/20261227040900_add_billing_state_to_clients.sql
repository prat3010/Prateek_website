-- M11: Persist validated client GST billing state (canonical Indian state/UT)
-- so place of supply is derived from the client's profile instead of Delhi.
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS billing_state TEXT DEFAULT '';
