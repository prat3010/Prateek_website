-- Phase 0 pre-flight (§3.3): normalize live email-identity columns and
-- harden the client_scopes -> clients FK before ownership/allotment features.
--
-- Authoring audit (2026-12-12, read-only, live database):
--   clients duplicate groups:                  0
--   client_scopes duplicate groups:            0
--   notification_preferences duplicate groups: 0
--   non-normalized rows in all four columns:   0
--
-- The UPDATE statements are idempotent and only touch mixed-case/whitespace
-- rows. Historical audit columns are intentionally not rewritten.

UPDATE public.client_scopes
SET client_email = lower(trim(client_email))
WHERE client_email <> lower(trim(client_email));

UPDATE public.clients
SET email = lower(trim(email))
WHERE email <> lower(trim(email));

UPDATE public.intake_leads
SET contact_email = lower(trim(contact_email))
WHERE contact_email <> lower(trim(contact_email));

UPDATE public.notification_preferences
SET client_email = lower(trim(client_email))
WHERE client_email <> lower(trim(client_email));

-- Verified live constraint name: client_scopes_client_id_fkey.
ALTER TABLE public.client_scopes
  DROP CONSTRAINT IF EXISTS client_scopes_client_id_fkey;

ALTER TABLE public.client_scopes
  ADD CONSTRAINT client_scopes_client_id_fkey
  FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;
