-- Align live indexes with supabase_schema.sql. These indexes were declared
-- locally but absent from the live database, so the scope_change_orders
-- foreign keys (scope_id, invoice_id) were unindexed.

CREATE INDEX IF NOT EXISTS idx_scope_change_orders_scope
  ON public.scope_change_orders (scope_id);

CREATE INDEX IF NOT EXISTS idx_scope_change_orders_email
  ON public.scope_change_orders (requested_by_email);

CREATE INDEX IF NOT EXISTS idx_scope_change_orders_invoice
  ON public.scope_change_orders (invoice_id);
