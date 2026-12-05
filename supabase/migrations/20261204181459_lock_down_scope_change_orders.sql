-- The live database carried a legacy "Public read policy on scope_change_orders"
-- with USING (true), which exposed every client's change orders to anonymous
-- readers. Replace it with the per-client policy already declared in
-- supabase_schema.sql.
--
-- Client and admin API routes read this table with the service role, so they
-- are unaffected by RLS.

DROP POLICY IF EXISTS "Public read policy on scope_change_orders" ON public.scope_change_orders;
DROP POLICY IF EXISTS "Clients can select own scope_change_orders" ON public.scope_change_orders;

CREATE POLICY "Clients can select own scope_change_orders"
  ON public.scope_change_orders FOR SELECT
  USING (requested_by_email = ((SELECT auth.jwt()) ->> 'email'));
