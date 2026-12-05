-- Drop indexes that duplicate the unique-constraint indexes created with the tables.
DROP INDEX IF EXISTS public.idx_playground_orders_download_token;
DROP INDEX IF EXISTS public.idx_playground_licenses_order_id;

-- Cover the product FK used by order lookups.
CREATE INDEX IF NOT EXISTS idx_playground_orders_product_id ON public.playground_orders (product_id);
