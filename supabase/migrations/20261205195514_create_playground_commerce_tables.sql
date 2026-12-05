-- Playground commerce catalog, orders, licenses, and private release storage.
-- Mirrors the schema that existed locally but was never applied to live.

CREATE TABLE IF NOT EXISTS public.playground_products (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('saas', 'interactive-toy', 'generative-media', 'cognitive-tool', 'experiment')),
  taxonomy TEXT NOT NULL DEFAULT 'toys-and-games' CHECK (taxonomy IN ('commercial', 'toys-and-games', 'ecosystem')),
  tags JSONB NOT NULL DEFAULT '[]',
  vibe_coded_date DATE NOT NULL DEFAULT CURRENT_DATE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'beta', 'concept', 'archived')),
  metrics_badge TEXT DEFAULT '',
  preview_image TEXT DEFAULT '',
  is_commercial BOOLEAN NOT NULL DEFAULT FALSE,
  price_inr INTEGER DEFAULT NULL,
  price_usd INTEGER DEFAULT NULL,
  pricing_tiers JSONB DEFAULT '[]',
  pricing_model TEXT DEFAULT 'Free',
  component_name TEXT DEFAULT NULL,
  app_url TEXT DEFAULT '',
  github_url TEXT DEFAULT '',
  tech_stack JSONB NOT NULL DEFAULT '[]',
  highlights JSONB NOT NULL DEFAULT '[]',
  controls_guide JSONB NOT NULL DEFAULT '[]',
  download_package_key TEXT DEFAULT NULL,
  github_repo_source TEXT DEFAULT NULL,
  file_size TEXT DEFAULT NULL,
  checksum_sha256 TEXT DEFAULT NULL,
  version TEXT DEFAULT '1.0.0',
  license_type TEXT DEFAULT 'free' CHECK (license_type IN ('free', 'personal', 'commercial_single', 'commercial_unlimited', 'cloud_pass')),
  showcase_projects JSONB NOT NULL DEFAULT '[]',
  parameters JSONB DEFAULT '{}',
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playground_products_slug ON public.playground_products (slug);
CREATE INDEX IF NOT EXISTS idx_playground_products_taxonomy ON public.playground_products (taxonomy);
CREATE INDEX IF NOT EXISTS idx_playground_products_commercial ON public.playground_products (is_commercial);
CREATE INDEX IF NOT EXISTS idx_playground_products_featured ON public.playground_products (featured, vibe_coded_date DESC);

CREATE TABLE IF NOT EXISTS public.playground_orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  product_id UUID REFERENCES public.playground_products(id) ON DELETE SET NULL,
  product_slug TEXT NOT NULL,
  product_title TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  tier_id TEXT NOT NULL DEFAULT 'standard',
  amount NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  razorpay_order_id TEXT UNIQUE DEFAULT NULL,
  razorpay_payment_id TEXT DEFAULT NULL,
  razorpay_signature TEXT DEFAULT NULL,
  download_count INTEGER NOT NULL DEFAULT 0,
  max_downloads INTEGER NOT NULL DEFAULT 10,
  download_token TEXT UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(32), 'hex'),
  github_username TEXT DEFAULT NULL,
  referral_code TEXT DEFAULT NULL,
  referral_partner_id TEXT DEFAULT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  paid_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playground_orders_email ON public.playground_orders (customer_email);
CREATE INDEX IF NOT EXISTS idx_playground_orders_rzp_order ON public.playground_orders (razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_playground_orders_status ON public.playground_orders (status);
CREATE INDEX IF NOT EXISTS idx_playground_orders_referral ON public.playground_orders (referral_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_playground_orders_download_token ON public.playground_orders (download_token);

CREATE TABLE IF NOT EXISTS public.playground_licenses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  license_key TEXT UNIQUE NOT NULL,
  order_id UUID REFERENCES public.playground_orders(id) ON DELETE CASCADE NOT NULL UNIQUE,
  customer_email TEXT NOT NULL,
  product_slug TEXT NOT NULL,
  license_type TEXT NOT NULL DEFAULT 'commercial_single',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  revocation_reason TEXT DEFAULT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  expires_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playground_licenses_key ON public.playground_licenses (license_key);
CREATE INDEX IF NOT EXISTS idx_playground_licenses_email ON public.playground_licenses (customer_email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_playground_licenses_order_id ON public.playground_licenses (order_id);

ALTER TABLE public.playground_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playground_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playground_licenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to playground_products" ON public.playground_products;
CREATE POLICY "Allow public read access to playground_products"
  ON public.playground_products FOR SELECT USING (true);

DROP POLICY IF EXISTS "Service role manages playground_products" ON public.playground_products;
CREATE POLICY "Service role manages playground_products"
  ON public.playground_products TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Deny anonymous access to playground_orders" ON public.playground_orders;
CREATE POLICY "Deny anonymous access to playground_orders"
  ON public.playground_orders FOR ALL USING (false);

DROP POLICY IF EXISTS "Service role manages playground_orders" ON public.playground_orders;
CREATE POLICY "Service role manages playground_orders"
  ON public.playground_orders TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow users to read their own licenses" ON public.playground_licenses;
CREATE POLICY "Allow users to read their own licenses"
  ON public.playground_licenses FOR SELECT
  USING (customer_email = ((SELECT auth.jwt()) ->> 'email'));

DROP POLICY IF EXISTS "Service role manages playground_licenses" ON public.playground_licenses;
CREATE POLICY "Service role manages playground_licenses"
  ON public.playground_licenses TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON public.playground_products TO anon, authenticated;
GRANT ALL ON public.playground_products TO service_role;

REVOKE ALL ON public.playground_orders FROM anon, authenticated;
GRANT ALL ON public.playground_orders TO service_role;

REVOKE ALL ON public.playground_licenses FROM anon;
GRANT SELECT ON public.playground_licenses TO authenticated;
GRANT ALL ON public.playground_licenses TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'playground-releases',
  'playground-releases',
  false,
  262144000,
  ARRAY['application/zip', 'application/x-zip-compressed', 'application/gzip', 'application/x-tar']
) ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Deny public download for playground-releases" ON storage.objects;
CREATE POLICY "Deny public download for playground-releases"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'playground-releases' AND false);

DROP POLICY IF EXISTS "Service role manages playground-releases" ON storage.objects;
CREATE POLICY "Service role manages playground-releases"
  ON storage.objects TO service_role
  USING (bucket_id = 'playground-releases')
  WITH CHECK (bucket_id = 'playground-releases');
