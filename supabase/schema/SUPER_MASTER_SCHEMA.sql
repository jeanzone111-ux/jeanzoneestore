-- ============================================================
-- ZAYNAHS E-STORE — SUPER MASTER SCHEMA
-- Version: 7.0.0
-- Updated: 2026-09-26 (v7.0.0 — RLS enabled on all previously-open tables (S1),
--   snake_case everywhere, order_email + shop_products_per_page drift columns,
--   atomic-write patterns. Single source of truth for a fresh clone.)
-- ============================================================
-- This file fully provisions a new store DB (tables + indexes + RLS + triggers +
-- seed data). It is idempotent — safe to run/re-run via:
--   node scripts/run-migration.mjs  OR paste into the Supabase SQL editor.
-- After running, verify RLS with:  node scripts/verify-rls-status.mjs
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- COLLECTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  image_url TEXT,
  sort_order INTEGER DEFAULT 0,
  active BOOLEAN DEFAULT true,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_slug ON collections (LOWER(slug));

ALTER TABLE collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable read access for all users on collections" ON collections;
CREATE POLICY "Enable read access for all users on collections"
  ON collections FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Enable all access for authenticated users on collections" ON collections;
CREATE POLICY "Enable all access for authenticated users on collections"
  ON collections FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- ============================================================
-- CATEGORIES
-- ============================================================
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  image_url TEXT,
  sort_order INTEGER DEFAULT 0,
  parent_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  active BOOLEAN DEFAULT true,
  active_sort_preference TEXT DEFAULT 'manual',
  meta_title TEXT,
  meta_description TEXT,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.categories(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_slug ON categories (LOWER(slug));

-- ============================================================
-- COLLECTION_CATEGORIES
-- ============================================================
CREATE TABLE IF NOT EXISTS collection_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  collection_id UUID REFERENCES collections(id) ON DELETE CASCADE,
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(collection_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_collection_categories_collection ON collection_categories (collection_id);
CREATE INDEX IF NOT EXISTS idx_collection_categories_category ON collection_categories (category_id);

ALTER TABLE collection_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable read access for all users on collection_categories" ON collection_categories;
CREATE POLICY "Enable read access for all users on collection_categories"
  ON collection_categories FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Enable all access for authenticated users on collection_categories" ON collection_categories;
CREATE POLICY "Enable all access for authenticated users on collection_categories"
  ON collection_categories FOR ALL
  USING (auth.role() = 'authenticated')
  WITH CHECK (auth.role() = 'authenticated');

-- System "Shop" category for /shop route
INSERT INTO public.categories (id, name, slug, description, sort_order, active)
VALUES (
  '00000000-0000-4000-8000-000000000099',
  'Shop',
  'shop',
  'System category — automatically includes all products. Used for /shop route.',
  -1,
  true
)
ON CONFLICT (id) DO UPDATE SET name = 'Shop', slug = 'shop', sort_order = -1;

-- ============================================================
-- BADGES
-- ============================================================
CREATE TABLE IF NOT EXISTS badges (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  bg_color TEXT NOT NULL DEFAULT '#e94560',
  text_color TEXT NOT NULL DEFAULT '#ffffff',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default built-in system badges
INSERT INTO badges (id, name, bg_color, text_color)
VALUES
  ('00000000-0000-4000-8000-000000000002', 'Featured', '#e94560', '#ffffff'),
  ('00000000-0000-4000-8000-000000000004', 'HOT', '#ea580c', '#ffffff'),
  ('00000000-0000-4000-8000-000000000003', 'Sale', '#10b981', '#ffffff'),
  ('00000000-0000-4000-8000-000000000005', 'New', '#d97706', '#ffffff')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  bg_color = EXCLUDED.bg_color,
  text_color = EXCLUDED.text_color;

-- ============================================================
-- PRODUCTS
-- ============================================================
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  short_description TEXT,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  compare_price NUMERIC(10,2),          -- original price (for sale display)
  cost NUMERIC(10,2) DEFAULT 0,         -- purchase cost (admin only)
  sku TEXT,
  barcode TEXT,                          -- single product-level barcode (never variant-wise)
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  stock INTEGER DEFAULT 0,              -- total stock (sum of variants or direct)
  has_variants BOOLEAN DEFAULT false,   -- true if variants exist
  is_featured BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  is_service BOOLEAN DEFAULT false,     -- no stock tracking
  enable_swatches BOOLEAN DEFAULT true,
  show_swatches_on_archive BOOLEAN DEFAULT true,
  tags TEXT[] DEFAULT '{}',
  rating NUMERIC(3,2) DEFAULT 5.0,
  reviews_count INTEGER DEFAULT 0,
  meta_title TEXT,
  meta_description TEXT,
  sort_order INTEGER DEFAULT 0,
  custom_badge_id UUID REFERENCES badges(id) ON DELETE SET NULL,
  badge_enabled BOOLEAN DEFAULT true,
  size_guide_id UUID,
  frequently_bought_together_ids UUID[] DEFAULT '{}'::uuid[],
  flash_sale_enabled BOOLEAN DEFAULT false,
  flash_sale_start_date TIMESTAMPTZ,
  flash_sale_end_date TIMESTAMPTZ,
  flash_sale_discount_type TEXT DEFAULT 'fixed',
  flash_sale_discount_value NUMERIC(10,2) DEFAULT 0,
  meta_sync_status TEXT DEFAULT 'pending',
  meta_sync_error TEXT,
  meta_last_synced_at TIMESTAMPTZ,
  inventory_threshold INTEGER DEFAULT 0,
  variation_order TEXT[] DEFAULT NULL,
  sales_count INTEGER DEFAULT 0,
  is_preorder BOOLEAN DEFAULT false,
  preorder_end_date TIMESTAMPTZ,
  preorder_dispatch_date TEXT,
  preorder_limit INTEGER,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_slug ON products (LOWER(slug));
CREATE INDEX IF NOT EXISTS idx_products_category ON products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products (barcode);
CREATE INDEX IF NOT EXISTS idx_products_active_sort ON products (is_active, deleted_at, sort_order, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_sales_count ON products (sales_count DESC);
CREATE INDEX IF NOT EXISTS idx_products_active_sales ON products (is_active, deleted_at, sales_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_active_featured ON products (is_active, deleted_at, is_featured DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_deleted_created ON products (deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_category_active ON products (category_id, is_active, deleted_at);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products (is_featured) WHERE is_featured = true;

-- ============================================================
-- PRODUCT SEARCH OPTIMIZATION
-- ============================================================

-- pg_trgm MUST exist before any gin_trgm_ops index is created below.
-- Fresh Supabase projects do not enable it by default (fixed 2026-11-18).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Add search_vector column for full-text search
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS search_vector tsvector;

-- Add age fields for age-aware search
ALTER TABLE public.products 
ADD COLUMN IF NOT EXISTS recommended_age_min_months integer,
ADD COLUMN IF NOT EXISTS recommended_age_max_months integer,
ADD COLUMN IF NOT EXISTS age_group text;

-- GIN index on search_vector for fast full-text search
CREATE INDEX IF NOT EXISTS idx_products_search_vector 
ON public.products USING GIN (search_vector);

-- Trigram indexes for fuzzy matching (requires pg_trgm extension)
CREATE INDEX IF NOT EXISTS idx_products_name_trgm 
ON public.products USING GIN (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_description_trgm 
ON public.products USING GIN (description gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_short_description_trgm 
ON public.products USING GIN (short_description gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_sku_trgm 
ON public.products USING GIN (sku gin_trgm_ops);

-- Age range index
CREATE INDEX IF NOT EXISTS idx_products_age_range 
ON public.products (recommended_age_min_months, recommended_age_max_months);

-- Trigram indexes on variant attributes live AFTER product_variants is created (below).

-- Enable pg_trgm extension for fuzzy matching (already created above on fresh clones)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Function to build search vector from product and related data
CREATE OR REPLACE FUNCTION public.build_product_search_vector(p_id uuid)
RETURNS tsvector AS $$
DECLARE
  v_vector tsvector := ' ';
  v_product record;
  v_variants text := '';
  v_categories text := '';
  v_tags text := '';
BEGIN
  SELECT p.*, c.name as category_name
  INTO v_product
  FROM public.products p
  LEFT JOIN public.categories c ON p.category_id = c.id
  WHERE p.id = p_id;

  IF NOT FOUND THEN
    RETURN ' ';
  END IF;

  v_vector := v_vector || 
    setweight(to_tsvector('simple', coalesce(v_product.name, '')), 'A');

  v_vector := v_vector || 
    setweight(to_tsvector('simple', coalesce(v_product.short_description, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(v_product.sku, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(v_product.category_name, '')), 'B');

  v_vector := v_vector || 
    setweight(to_tsvector('simple', coalesce(v_product.description, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(array_to_string(v_product.tags, ' '), '')), 'C');

  SELECT string_agg(coalesce(color, '') || ' ' || coalesce(size, '') || ' ' || 
           coalesce(material, '') || ' ' || coalesce(custom_value, '') || ' ' || 
           coalesce(sku, ''), ' ')
  INTO v_variants
  FROM public.product_variants
  WHERE product_id = p_id AND active = true;

  IF v_variants != '' THEN
    v_vector := v_vector || setweight(to_tsvector('simple', v_variants), 'B');
  END IF;

  SELECT string_agg(c.name, ' ')
  INTO v_categories
  FROM public.product_categories pc
  JOIN public.categories c ON pc.category_id = c.id
  WHERE pc.product_id = p_id;

  IF v_categories != '' THEN
    v_vector := v_vector || setweight(to_tsvector('simple', v_categories), 'B');
  END IF;

  RETURN v_vector;
END;
$$ LANGUAGE plpgsql STABLE;

-- Trigger function to update search_vector on product changes
CREATE OR REPLACE FUNCTION public.update_product_search_vector()
RETURNS trigger AS $$
BEGIN
  NEW.search_vector := public.build_product_search_vector(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_product_search_vector ON public.products;
CREATE TRIGGER trigger_update_product_search_vector
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector();

-- Function to update search vector for all products (run once after migration)
CREATE OR REPLACE FUNCTION public.refresh_all_product_search_vectors()
RETURNS void AS $$
BEGIN
  UPDATE public.products 
  SET search_vector = public.build_product_search_vector(id)
  WHERE deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql;

-- Trigger functions to update product search_vector when related data changes
CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_variant_change()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    UPDATE public.products 
    SET search_vector = public.build_product_search_vector(NEW.product_id)
    WHERE id = NEW.product_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.products 
    SET search_vector = public.build_product_search_vector(OLD.product_id)
    WHERE id = OLD.product_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- NOTE: trigger_variant_search_vector is created at the END of this file,
-- after product_variants exists (fresh-clone ordering fix, 2026-11-18).

CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_category_change()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    UPDATE public.products 
    SET search_vector = public.build_product_search_vector(NEW.product_id)
    WHERE id = NEW.product_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.products 
    SET search_vector = public.build_product_search_vector(OLD.product_id)
    WHERE id = OLD.product_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- NOTE: trigger_product_category_search_vector is created at the END of this file,
-- after product_categories exists (fresh-clone ordering fix, 2026-11-18).

CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_category_rename()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.name IS DISTINCT FROM NEW.name THEN
    UPDATE public.products p
    SET search_vector = public.build_product_search_vector(p.id)
    FROM public.product_categories pc
    WHERE pc.product_id = p.id AND pc.category_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_category_rename_search_vector ON public.categories;
CREATE TRIGGER trigger_category_rename_search_vector
AFTER UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_category_rename();

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.build_product_search_vector(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_all_product_search_vectors() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_product_search_vector() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_product_search_vector_on_variant_change() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_product_search_vector_on_category_change() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_product_search_vector_on_category_rename() TO authenticated;

-- ============================================================
-- PRODUCT IMAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS product_images (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  alt TEXT,
  sort_order INTEGER DEFAULT 0,
  is_primary BOOLEAN DEFAULT false,
  size INTEGER,
  mime_type TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images (product_id);

-- ============================================================
-- PRODUCT VARIANTS
-- ============================================================
CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  -- Variant attributes (any combination)
  color TEXT,
  size TEXT,
  material TEXT,
  custom_option TEXT,              -- custom label like "flavor", "style" etc
  custom_value TEXT,               -- value for custom option
  color_hex TEXT,                  -- solid color swatch hex
  -- Variant specific data
  price NUMERIC(10,2),             -- override product price if set
  compare_price NUMERIC(10,2),
  stock INTEGER DEFAULT 0,
  sku TEXT,
  barcode TEXT,
  image_url TEXT,                  -- variant specific image
  show_image_swatch BOOLEAN DEFAULT false,
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  inventory_threshold INTEGER DEFAULT 0,
  stock_pool_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants (product_id);

-- Shared Stock Pools (migration 20270101000000): linked variants share one physical stock
CREATE TABLE IF NOT EXISTS variant_stock_pools (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Shared Stock',
  stock INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_variant_stock_pools_product ON variant_stock_pools(product_id);
DO $$ BEGIN
  ALTER TABLE product_variants ADD CONSTRAINT product_variants_stock_pool_id_fkey
    FOREIGN KEY (stock_pool_id) REFERENCES variant_stock_pools(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_variants_stock_pool ON product_variants (stock_pool_id);
ALTER TABLE variant_stock_pools ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin all variant_stock_pools" ON variant_stock_pools;
CREATE POLICY "Admin all variant_stock_pools" ON variant_stock_pools
  FOR ALL USING (auth.role() = 'authenticated');

-- Trigram indexes for fuzzy variant search (pg_trgm is created in the search section above)
CREATE INDEX IF NOT EXISTS idx_variants_color_trgm
ON product_variants USING GIN (color gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_variants_size_trgm
ON product_variants USING GIN (size gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_variants_material_trgm
ON product_variants USING GIN (material gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_variants_custom_value_trgm
ON product_variants USING GIN (custom_value gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_variants_sku_trgm
ON product_variants USING GIN (sku gin_trgm_ops);

-- ============================================================
-- PRODUCT MODIFIERS (Add-ons)
-- ============================================================
CREATE TABLE IF NOT EXISTS product_modifiers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,              -- e.g. "Gift Wrap", "Custom Print"
  price NUMERIC(10,2) DEFAULT 0,   -- additional charge
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_modifiers_product ON product_modifiers (product_id);

-- ============================================================
-- PRODUCT REVIEWS
-- ============================================================
CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  customer_email TEXT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  approved BOOLEAN DEFAULT false,
  hidden BOOLEAN DEFAULT false,
  is_manual BOOLEAN DEFAULT false,
  is_verified_purchase BOOLEAN DEFAULT false,
  screenshot_url TEXT,
  images TEXT[] DEFAULT '{}'::text[],
  store_reply TEXT,
  is_featured BOOLEAN DEFAULT false,
  sort_order INTEGER DEFAULT 0,
  helpful_count INTEGER DEFAULT 0,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_approved ON reviews (approved);
CREATE INDEX IF NOT EXISTS idx_reviews_hidden ON reviews (hidden);
CREATE INDEX IF NOT EXISTS idx_reviews_featured ON reviews (is_featured) WHERE is_featured = true;
CREATE INDEX IF NOT EXISTS idx_reviews_status_created ON reviews (approved, hidden, created_at DESC);

-- ============================================================
-- SOCIAL PROOF (Global Reviews Hub)
-- ============================================================
CREATE TABLE IF NOT EXISTS social_proof (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  image_url TEXT NOT NULL,
  caption TEXT,
  source_type TEXT NOT NULL DEFAULT 'whatsapp' CHECK (source_type IN ('whatsapp', 'instagram', 'facebook', 'manual')),
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_social_proof_active ON social_proof (active);
CREATE INDEX IF NOT EXISTS idx_social_proof_sort ON social_proof (sort_order);

ALTER TABLE social_proof ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read active social proof" ON social_proof;
CREATE POLICY "Public read active social proof" ON social_proof FOR SELECT USING (active = true AND deleted_at IS NULL);
DROP POLICY IF EXISTS "Admin all social proof" ON social_proof;
CREATE POLICY "Admin all social proof" ON social_proof FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- SOCIAL PROOF PRODUCTS (Junction Table)
-- ============================================================
CREATE TABLE IF NOT EXISTS social_proof_products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  social_proof_id UUID NOT NULL REFERENCES social_proof(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(social_proof_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_spp_social_proof ON social_proof_products (social_proof_id);
CREATE INDEX IF NOT EXISTS idx_spp_product ON social_proof_products (product_id);

ALTER TABLE social_proof_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read social_proof_products" ON social_proof_products;
CREATE POLICY "Public read social_proof_products" ON social_proof_products FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin all social_proof_products" ON social_proof_products;
CREATE POLICY "Admin all social_proof_products" ON social_proof_products FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- STORE SETTINGS (Singleton)
-- ============================================================
CREATE TABLE IF NOT EXISTS store_settings (
  id UUID PRIMARY KEY DEFAULT '00000000-0000-4000-8000-000000000001',
  email_sender_name TEXT DEFAULT 'Your Store Team',
  
  -- Cache Purge tracking
  last_vercel_purge TIMESTAMP WITH TIME ZONE,
  last_cloudflare_purge TIMESTAMP WITH TIME ZONE,
  
  store_name TEXT DEFAULT 'Your Store',
  store_url TEXT,
  whatsapp_number TEXT DEFAULT '',         -- format: 923001234567 (no + or spaces)
  currency TEXT DEFAULT 'PKR',
  currency_symbol TEXT DEFAULT 'Rs.',
  order_prefix TEXT DEFAULT 'ZE-',
  next_order_sequence INTEGER DEFAULT 1,
  logo_url TEXT,
  logo_width INTEGER DEFAULT 120,
  banner_url TEXT,
  favicon_url TEXT,
  tagline TEXT,
  address TEXT,
  -- Feature toggles
  show_stock BOOLEAN DEFAULT false,         -- show "X left in stock" to customers
  show_compare_price BOOLEAN DEFAULT true,  -- show strikethrough original price
  enable_search BOOLEAN DEFAULT true,
  enable_category_filter BOOLEAN DEFAULT true,
  -- WhatsApp message customization
  whatsapp_greeting TEXT DEFAULT 'Hello! I would like to order:',
  whatsapp_footer TEXT DEFAULT 'Please confirm my order. Thank you!',
  meta_title TEXT,
  meta_description TEXT,
  footer_text TEXT,
  social_facebook TEXT,
  social_instagram TEXT,
  social_whatsapp TEXT,
  social_youtube TEXT,
  -- Fake views and trust settings
  enable_fake_views BOOLEAN DEFAULT true,
  min_views INTEGER DEFAULT 10,
  max_views INTEGER DEFAULT 50,
  enable_trust_badges BOOLEAN DEFAULT true,
  delivery_estimate_text TEXT DEFAULT 'Estimate delivery times: 3-5 days International.',
  free_shipping_text TEXT DEFAULT 'Free shipping & returns: On all orders over $150.',
  promo_code_text TEXT DEFAULT 'Use code "WELCOME15" for discount 15% on your first order.',
  enable_safe_checkout BOOLEAN DEFAULT true,
  safe_checkout_text TEXT DEFAULT 'Guarantee Safe Checkout:',
  safe_checkout_methods TEXT[] DEFAULT '{"visa", "mastercard", "paypal", "amex", "klarna", "cirrus", "westernunion"}',
  enable_ticker BOOLEAN DEFAULT false,
  ticker_text TEXT DEFAULT 'Free returns within 30 days' || CHR(10) || 'Unlimited delivery for only $175',
  product_detail_enable_ticker BOOLEAN DEFAULT false,
  product_detail_ticker_text TEXT DEFAULT 'Free returns within 30 days' || CHR(10) || 'Unlimited delivery for only $175',
  product_detail_show_short_description BOOLEAN DEFAULT true,
  swatch_limit INTEGER DEFAULT 8,
  default_variant_index INTEGER DEFAULT 1,
  image_hover_style TEXT DEFAULT 'second_image',
  image_aspect_ratio TEXT DEFAULT '1:1',
  title_line_limit TEXT DEFAULT '2',
  add_to_cart_animation TEXT DEFAULT 'default',
  enable_fly_to_cart BOOLEAN DEFAULT true,
  archive_swatch_size TEXT DEFAULT 'md',
  archive_swatch_size_desktop TEXT DEFAULT NULL,
  archive_swatch_size_tablet TEXT DEFAULT NULL,
  archive_swatch_size_mobile TEXT DEFAULT NULL,
  swatch_limit_desktop INTEGER DEFAULT NULL,
  swatch_limit_tablet INTEGER DEFAULT NULL,
  swatch_limit_mobile INTEGER DEFAULT NULL,
  archive_swatch_align TEXT DEFAULT 'left',
  archive_swatch_align_desktop TEXT DEFAULT NULL,
  archive_swatch_align_tablet TEXT DEFAULT NULL,
  archive_swatch_align_mobile TEXT DEFAULT NULL,
  product_swatch_size TEXT DEFAULT 'md',
  product_swatch_size_desktop TEXT DEFAULT NULL,
  product_swatch_size_tablet TEXT DEFAULT NULL,
  product_swatch_size_mobile TEXT DEFAULT NULL,
  product_swatch_align TEXT DEFAULT 'left',
  product_swatch_align_desktop TEXT DEFAULT NULL,
  product_swatch_align_tablet TEXT DEFAULT NULL,
  product_swatch_align_mobile TEXT DEFAULT NULL,
  product_swatch_shape TEXT DEFAULT 'circle',
  enable_product_quick_whatsapp BOOLEAN DEFAULT true,
  
  -- Header configuration settings
  header_sticky BOOLEAN DEFAULT true,
  header_sticky_desktop BOOLEAN DEFAULT true,
  header_sticky_mobile BOOLEAN DEFAULT true,
  mobile_bottom_nav_enabled BOOLEAN DEFAULT true,
  mobile_bottom_nav_show_labels BOOLEAN DEFAULT true,
  mobile_bottom_nav_items JSONB DEFAULT NULL,
  cart_bar_enabled BOOLEAN DEFAULT true,
  header_show_top_bar BOOLEAN DEFAULT true,
  header_top_bar_phone TEXT DEFAULT '',
  header_top_bar_email TEXT DEFAULT '',
  header_show_newsletter BOOLEAN DEFAULT true,
  header_newsletter_text TEXT DEFAULT 'Summer sale discount off 50%. Shop Sale',
  header_social_enabled BOOLEAN DEFAULT true,
  header_social_show_mobile BOOLEAN DEFAULT true,

  header_top_bar_bg TEXT DEFAULT '#d97706',
  header_top_bar_text_color TEXT DEFAULT '#ffffff',
  header_bg TEXT DEFAULT '#ffffff',
  header_text_color TEXT DEFAULT '#1a1a2e',
  header_border_color TEXT DEFAULT '#e5e7eb',

  header_desktop_logo_align TEXT DEFAULT 'left',
  header_desktop_search_align TEXT DEFAULT 'right',
  header_desktop_wishlist_align TEXT DEFAULT 'right',
  header_desktop_cart_align TEXT DEFAULT 'right',
  header_desktop_theme_align TEXT DEFAULT 'right',
  header_desktop_track_align TEXT DEFAULT 'right',
  desktop_header_icons JSONB DEFAULT NULL,

  header_mobile_logo_align TEXT DEFAULT 'center',
  header_mobile_menu_align TEXT DEFAULT 'left',
  header_mobile_search_align TEXT DEFAULT 'right',
  header_mobile_cart_align TEXT DEFAULT 'right',
  header_mobile_wishlist_align TEXT DEFAULT 'hidden',
  header_mobile_track_align TEXT DEFAULT 'hidden',

  faq_content TEXT DEFAULT '<h3>Frequently Asked Questions</h3><p>Add your store FAQs here. You can edit this content in the Admin Settings panel.</p>',
  return_policy_content TEXT DEFAULT '<h3>Return & Exchange Policy</h3><p>Add your store Return & Exchange policy here. You can edit this content in the Admin Settings panel.</p>',
  privacy_policy_content TEXT DEFAULT '<h3>Privacy Policy</h3><p>We are committed to maintaining the trust and confidence of our visitors and customers. Read our privacy policy to understand how we collect, use, and protect your personal data.</p>',
  show_faq_in_nav BOOLEAN DEFAULT true,
  show_returns_in_nav BOOLEAN DEFAULT true,
  show_privacy_in_nav BOOLEAN DEFAULT true,
  show_faq_in_footer BOOLEAN DEFAULT true,
  show_returns_in_footer BOOLEAN DEFAULT true,
  show_privacy_in_footer BOOLEAN DEFAULT true,
  
  trust_badge_1_title TEXT DEFAULT 'Free Delivery',
  trust_badge_1_desc TEXT DEFAULT 'On all orders above Rs. 2,000',
  trust_badge_1_icon TEXT DEFAULT 'Truck',
  trust_badge_1_enabled BOOLEAN DEFAULT true,
  trust_badge_2_title TEXT DEFAULT 'Secure Payments',
  trust_badge_2_desc TEXT DEFAULT '100% protected checkout payments',
  trust_badge_2_icon TEXT DEFAULT 'Shield',
  trust_badge_2_enabled BOOLEAN DEFAULT true,
  trust_badge_3_title TEXT DEFAULT 'Easy Exchange',
  trust_badge_3_desc TEXT DEFAULT 'No questions asked return policy',
  trust_badge_3_icon TEXT DEFAULT 'RefreshCw',
  trust_badge_3_enabled BOOLEAN DEFAULT true,
  trust_badge_4_title TEXT DEFAULT '24/7 Support',
  trust_badge_4_desc TEXT DEFAULT 'Call/WhatsApp anytime for assistance',
  trust_badge_4_icon TEXT DEFAULT 'Phone',
  trust_badge_4_enabled BOOLEAN DEFAULT true,

  social_tiktok TEXT DEFAULT '',
  social_snapchat TEXT DEFAULT '',
  social_twitter TEXT DEFAULT '',

  footer_col_1_title TEXT DEFAULT 'About Our Store',
  footer_col_2_title TEXT DEFAULT 'Customer Support',
  footer_col_2_text TEXT DEFAULT 'Call/WhatsApp: ' || CHR(10) || 'Email: ' || CHR(10) || 'Timings: 10 AM - 10 PM',
  footer_col_3_title TEXT DEFAULT 'Quick Links',
  footer_col_4_title TEXT DEFAULT 'Newsletter',
  footer_col_4_text TEXT DEFAULT 'Subscribe to get special offers, free giveaways, and once-in-a-lifetime deals.',
  footer_bottom_text TEXT DEFAULT 'All rights reserved.',
  footer_show_payments BOOLEAN DEFAULT true,
  footer_show_menu BOOLEAN DEFAULT true,
  footer_show_newsletter BOOLEAN DEFAULT true,
  footer_show_social BOOLEAN DEFAULT true,
  footer_bg TEXT,
  footer_text_color TEXT,
  footer_border_color TEXT,
  footer_heading_color TEXT,
  footer_link_color TEXT,
  footer_copyright_color TEXT,
  footer_social_icon_color TEXT,
  footer_social_icon_bg TEXT,
  footer_social_hover_color TEXT,
  footer_social_hover_bg TEXT,
  footer_heading_font TEXT,
  footer_body_font TEXT,
  footer_heading_size TEXT,
  footer_body_size TEXT,
  footer_heading_weight TEXT,
  footer_body_weight TEXT,
  footer_align TEXT,
  footer_padding TEXT,
  footer_content_width TEXT DEFAULT 'wide',

  -- Floating Contact Buttons config
  floating_contacts_enabled BOOLEAN DEFAULT true,
  floating_contacts_position VARCHAR(20) DEFAULT 'left',
  floating_contacts_bottom_mobile INTEGER DEFAULT 80,
  floating_contacts_bottom_desktop INTEGER DEFAULT 24,
  floating_contacts_side_mobile INTEGER DEFAULT 16,
  floating_contacts_side_desktop INTEGER DEFAULT 24,
  floating_contacts_scale NUMERIC DEFAULT 1.0,
  floating_whatsapp_preset TEXT DEFAULT 'Hello! I am visiting your store and have a question.',
  floating_whatsapp_number TEXT,
  floating_whatsapp_enabled BOOLEAN DEFAULT true,
  floating_instagram_enabled BOOLEAN DEFAULT true,
  floating_tiktok_enabled BOOLEAN DEFAULT false,
  floating_snapchat_enabled BOOLEAN DEFAULT false,
  floating_twitter_enabled BOOLEAN DEFAULT false,

  -- Premium e-commerce settings
  exit_intent_enabled BOOLEAN DEFAULT false,
  exit_intent_title TEXT DEFAULT 'Wait! Get a Special Discount',
  exit_intent_text TEXT DEFAULT 'Submit your WhatsApp number to unlock a secret coupon code.',
  exit_intent_coupon TEXT DEFAULT 'WELCOME10',
  spin_wheel_enabled BOOLEAN DEFAULT false,
  spin_wheel_segments TEXT[] DEFAULT '{"Try Again", "5% Off", "Free Shipping", "10% Off", "Free Delivery", "WELCOME15"}',
  cart_timer_minutes INTEGER DEFAULT 10,
  free_shipping_threshold NUMERIC(10,2) DEFAULT 2000.00,
  volume_discount_threshold INTEGER DEFAULT 3,
  volume_discount_percentage NUMERIC(5,2) DEFAULT 10.00,
  recent_buyers JSONB DEFAULT '[{"name": "Ahmad", "city": "Lahore"}, {"name": "Fatima", "city": "Karachi"}, {"name": "Zainab", "city": "Islamabad"}, {"name": "Hamza", "city": "Rawalpindi"}, {"name": "Ayesha", "city": "Faisalabad"}, {"name": "Bilal", "city": "Multan"}]',
  recently_viewed_limit INTEGER DEFAULT 4,
  recently_viewed_columns_desktop INTEGER DEFAULT 4,
  recently_viewed_columns_tablet INTEGER DEFAULT 3,
  recently_viewed_columns_mobile INTEGER DEFAULT 2,
  recently_viewed_columns_wide INTEGER,
  recently_viewed_columns_mode TEXT DEFAULT 'manual',
  recently_viewed_min_card_desktop INTEGER,
  recently_viewed_content_width TEXT DEFAULT 'wide',
  recently_viewed_fill_rows BOOLEAN DEFAULT true,
  recently_viewed_title TEXT DEFAULT 'Recently Viewed',
  recently_viewed_subtitle TEXT DEFAULT 'Products you have recently browsed',
  cart_recommendations_enabled BOOLEAN DEFAULT true,
  cart_recommendations_source TEXT DEFAULT 'recently_viewed',
  cart_recommendations_title TEXT DEFAULT 'You May Also Like',
  cart_recommendations_limit INTEGER DEFAULT 4,
  wishlist_recommendations_enabled BOOLEAN DEFAULT true,
  wishlist_recommendations_source TEXT DEFAULT 'recently_viewed',
  wishlist_recommendations_title TEXT DEFAULT 'Recommended for You',
  wishlist_recommendations_limit INTEGER DEFAULT 4,
  image_loading_style TEXT DEFAULT 'shimmer',
  related_products_enabled BOOLEAN DEFAULT true,
  related_products_title TEXT DEFAULT 'Related Products',
  related_products_subtitle TEXT DEFAULT 'You might also like these handpicked recommendations',
  related_products_limit INTEGER DEFAULT 4,
  related_columns_desktop INTEGER DEFAULT 4,
  related_columns_tablet INTEGER DEFAULT 3,
  related_columns_mobile INTEGER DEFAULT 2,
  related_columns_wide INTEGER,
  related_columns_mode TEXT DEFAULT 'manual',
  related_min_card_desktop INTEGER,
  related_content_width TEXT DEFAULT 'wide',
  related_fill_rows BOOLEAN DEFAULT true,
  shop_columns_desktop INTEGER DEFAULT 4,
  shop_columns_tablet INTEGER DEFAULT 3,
  shop_columns_mobile INTEGER DEFAULT 2,
  shop_columns_wide INTEGER,
  shop_columns_mode TEXT DEFAULT 'manual',
  shop_min_card_desktop INTEGER,
  shop_content_width TEXT DEFAULT 'wide',
  shop_fill_rows BOOLEAN DEFAULT true,  shop_products_per_page INTEGER DEFAULT 12,
  shop_products_per_page_desktop INTEGER DEFAULT 12,
  shop_products_per_page_tablet INTEGER DEFAULT 9,
  shop_products_per_page_mobile INTEGER DEFAULT 6,
  shop_category_chips_enabled BOOLEAN DEFAULT true,
  shop_infinite_scroll BOOLEAN DEFAULT false,
  shop_pagination_mode TEXT DEFAULT 'load_more',
  shop_enable_load_more BOOLEAN DEFAULT true,
  shop_load_more_text TEXT DEFAULT 'Load More',
  shop_load_more_bg TEXT,
  shop_load_more_text_color TEXT,
  shop_enable_view_all BOOLEAN DEFAULT false,
  shop_view_all_text TEXT DEFAULT 'View All',
  shop_view_all_url TEXT,
  shop_view_all_bg TEXT,
  shop_view_all_text_color TEXT,
  shop_grid_gap TEXT DEFAULT 'normal',
  related_grid_gap TEXT DEFAULT 'normal',
  recently_viewed_grid_gap TEXT DEFAULT 'normal',
  shop_show_breadcrumbs BOOLEAN DEFAULT true,
  shop_sidebar_position TEXT DEFAULT 'left',
  shop_sidebar_sticky BOOLEAN DEFAULT true,
  shop_sidebar_default_collapsed BOOLEAN DEFAULT false,
  shop_filter_show_categories BOOLEAN DEFAULT true,
  shop_filter_show_availability BOOLEAN DEFAULT true,
  shop_filter_show_price BOOLEAN DEFAULT true,
  shop_filter_show_variations BOOLEAN DEFAULT true,
  shop_filter_show_featured BOOLEAN DEFAULT true,
  recent_buyers_enabled BOOLEAN DEFAULT true,
  cookie_consent_enabled BOOLEAN DEFAULT true,
  free_shipping_bar_enabled BOOLEAN DEFAULT true,
  volume_discounts_enabled BOOLEAN DEFAULT true,
  frequently_bought_together_enabled BOOLEAN DEFAULT true,
  coupon_codes_enabled BOOLEAN DEFAULT true,
  enable_variant_swatches BOOLEAN DEFAULT true,
  swatch_shape TEXT DEFAULT 'circle',
  swatch_size TEXT DEFAULT 'md',
  navigation_menu JSONB DEFAULT '[]'::jsonb,
  header_desktop_menu_align TEXT DEFAULT 'center',
  stock_urgency_enabled BOOLEAN DEFAULT true,
  flash_sale_enabled BOOLEAN DEFAULT true,
  flash_sale_start_date TIMESTAMPTZ,
  flash_sale_end_date TIMESTAMPTZ,
  global_flash_sale_discount_type TEXT DEFAULT 'percentage',
  global_flash_sale_discount_value NUMERIC(10,2) DEFAULT 0,
  social_feeds_enabled BOOLEAN DEFAULT true,
  cart_timer_enabled BOOLEAN DEFAULT true,
  size_guide_enabled BOOLEAN DEFAULT true,
  premium_themes_enabled BOOLEAN DEFAULT false,

  recent_buyers_names TEXT DEFAULT 'Ahmad, Fatima, Zainab, Hamza, Ayesha, Bilal, Sana, Ali, Usman, Maryam',
  recent_buyers_cities TEXT DEFAULT 'Lahore, Karachi, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, Quetta, Sialkot, Gujranwala',
  recent_buyers_source TEXT DEFAULT 'simulated',
  recent_buyers_product_pool TEXT DEFAULT 'any',
  recent_buyers_custom_products JSONB DEFAULT '[]',
  recent_buyers_initial_delay INTEGER DEFAULT 15,
  recent_buyers_interval INTEGER DEFAULT 35,
  recent_buyers_display_duration INTEGER DEFAULT 6,
  recent_buyers_show_on_checkout BOOLEAN DEFAULT false,
  exit_intent_image_url TEXT DEFAULT '',
  exit_intent_delay_mobile INTEGER DEFAULT 25,
  cookie_consent_text TEXT DEFAULT 'We use cookies to optimize your experience, analyze traffic, and support checkout flows. By continuing, you agree to our privacy policy.',
  cookie_consent_button_text TEXT DEFAULT 'Accept All',
  
  social_feeds_homepage_enabled BOOLEAN DEFAULT true,
  social_feeds_product_enabled BOOLEAN DEFAULT true,
  social_feeds_title TEXT DEFAULT 'Follow Us On Instagram',
  social_feeds_subtitle TEXT DEFAULT '@YourStore',
  social_feeds_desc TEXT DEFAULT 'Tag us in your post to get featured on our page',
  social_feeds_items JSONB DEFAULT '[]'::jsonb,
  cart_timer_message TEXT DEFAULT 'Items in your cart are reserved for {timer} minutes.',
  product_page_layout TEXT[] DEFAULT ARRAY['details', 'ticker', 'reviews', 'related', 'recently_viewed', 'social_feed'],
  product_page_hidden_blocks TEXT[] DEFAULT '{}',
  card_style VARCHAR DEFAULT 'style1',
  card_variant TEXT DEFAULT 'v1',
  card_mobile_activation TEXT DEFAULT 'scroll',
  card_shadow TEXT DEFAULT 'sm',
  card_hover_lift BOOLEAN DEFAULT true,
  card_border_enabled BOOLEAN DEFAULT true,
  card_image_fit TEXT DEFAULT 'contain',
  card_compare_color TEXT DEFAULT '#ef4444',
  card_sale_price_color TEXT DEFAULT '',
  card_show_stars BOOLEAN DEFAULT true,
  card_show_quickview BOOLEAN DEFAULT true,
  card_show_wishlist BOOLEAN DEFAULT true,
  card_show_quickcart BOOLEAN DEFAULT true,
  card_show_description BOOLEAN DEFAULT true,
  card_show_swatches BOOLEAN DEFAULT true,
  card_show_sizes BOOLEAN DEFAULT true,
  card_show_materials BOOLEAN DEFAULT true,
  card_show_custom BOOLEAN DEFAULT true,
  card_show_custom_2 BOOLEAN DEFAULT true,
  card_show_type_color BOOLEAN DEFAULT true,
  card_show_type_size BOOLEAN DEFAULT true,
  card_show_type_material BOOLEAN DEFAULT true,
  card_show_type_custom BOOLEAN DEFAULT true,
  card_alignment VARCHAR DEFAULT 'left',
  card_elements_order TEXT[] DEFAULT ARRAY['title', 'rating', 'price', 'swatches'],
  card_mobile_columns INTEGER DEFAULT 2,
  theme_preset TEXT DEFAULT 'classic_white',
  theme_config JSONB DEFAULT '{
    "colors": {
      "primary": "#000000",
      "secondary": "#444444",
      "accent": "#C8A97E",
      "background": "#FFFFFF",
      "surface": "#F9F9F9",
      "textPrimary": "#111111",
      "textSecondary": "#666666",
      "border": "#EEEEEE",
      "textHeading": "#000000",
      "textAccent": "#C8A97E"
    },
    "fonts": {
      "heading": "Playfair Display",
      "body": "Inter"
    },
    "typography": {
      "fontSizeBase": 16
    },
    "buttons": {
      "borderRadius": 0,
      "primaryBg": "#000000",
      "primaryText": "#FFFFFF",
      "primaryHover": "#333333"
    },
    "cards": {
      "borderRadius": 0
    }
  }'::jsonb,

  -- Pixels & Tracking
  meta_pixel_id TEXT DEFAULT '',
  ga4_measurement_id TEXT DEFAULT '',
  gtm_container_id TEXT DEFAULT '',
  tiktok_pixel_id TEXT DEFAULT '',
  twitter_pixel_id TEXT DEFAULT '',
  snapchat_pixel_id TEXT DEFAULT '',
  pinterest_tag_id TEXT DEFAULT '',

  -- Social & SEO
  twitter_handle TEXT DEFAULT '',
  meta_title_suffix TEXT DEFAULT '',

  -- AI Settings
  ai_enabled BOOLEAN DEFAULT false,
  ai_model_credentials JSONB DEFAULT '{}'::jsonb,
  ai_persona_config JSONB DEFAULT '{}'::jsonb,
  content_provider TEXT DEFAULT 'groq',
  content_model TEXT DEFAULT 'llama-3.3-70b-versatile',
  content_keys TEXT DEFAULT '',
  vision_provider TEXT DEFAULT 'gemini',
  vision_model TEXT DEFAULT 'gemini-2.0-flash',
  vision_keys TEXT DEFAULT '',
  ai_tone TEXT DEFAULT 'Professional',
  ai_language TEXT DEFAULT 'English',
  ai_custom_instructions TEXT DEFAULT '',
  auto_content_seo BOOLEAN DEFAULT true,
  auto_media_ai BOOLEAN DEFAULT true,
  target_audiences TEXT DEFAULT 'Kids',
  product_types TEXT DEFAULT 'Clothes, Shoes',
  category_default_template TEXT DEFAULT '<p>Explore our exclusively curated <strong>{{category_name}}</strong> collection — from casual everyday wear to festive outfits. Soft fabrics, vibrant prints, and comfortable fits designed for active kids aged 1–14 years.</p>',
  product_default_template TEXT DEFAULT '<p>Give your child a style upgrade with this premium {{product_name}}. Featuring soft premium cotton fabric, comfortable fits, and a modern look — perfect for active boys and girls.</p>\n\n<h3>Key Features</h3>\n<ul>\n  <li><strong>Premium Fabric:</strong> Soft, breathable, and gentle on sensitive skin.</li>\n  <li><strong>Durable Details:</strong> Fade-resistant through regular washing.</li>\n  <li><strong>Relaxed Fit:</strong> Easy movement, designed for everyday play.</li>\n  <li><strong>Easy to Style:</strong> Pairs easily with any outfits.</li>\n</ul>\n\n<h3>Available Colors</h3>\n<p>Classic shades and vibrant patterns</p>\n\n<h3>Care Instructions</h3>\n<ul>\n  <li>Machine wash cold, inside out.</li>\n  <li>Do not iron on print.</li>\n  <li>Air dry or tumble dry low.</li>\n</ul>',
  category_description_prompt TEXT DEFAULT 'Write an engaging category overview inspired by: Explore our exclusively curated collection, featuring soft fabrics, vibrant prints, and comfortable fits designed for active kids aged 1-14 years.',
  category_description_limit INTEGER DEFAULT 80,
  product_description_prompt TEXT DEFAULT 'Write a premium, detailed product description inspired by: paragraph explaining the product style, soft fabric, and fit; a "Key Features" bullet list; "Available Colors" list; and "Care Instructions" bullet list.',
  product_description_limit INTEGER DEFAULT 150,
  product_short_prompt TEXT DEFAULT 'Write a catchy, high-conversion single-line product highlight (maximum 1 line) about the article. Include the focus keyword and make it highly optimized for SEO.',
  product_short_limit INTEGER DEFAULT 20,
  collection_default_template TEXT DEFAULT '<p>Explore our exclusively curated <strong>{{collection_name}}</strong> collection — featuring premium styles and perfect fits.</p>',
  collection_description_prompt TEXT DEFAULT 'Write an engaging collection overview inspired by: Explore our exclusively curated collection, featuring premium styles, soft fabrics, and comfortable fits.',
  collection_description_limit INTEGER DEFAULT 80,

  -- SMTP/Email Fallback Columns
  smtp_email TEXT DEFAULT '',
  smtp_app_password TEXT DEFAULT '',
  smtp_from_name TEXT DEFAULT '',
  admin_notification_email TEXT DEFAULT '',
  email_notifications JSONB DEFAULT '{
    "welcome": true,
    "password_reset": true,
    "password_changed": true,
    "order_placed": true,
    "order_confirmed": true,
    "order_shipped": true,
    "order_delivered": true,
    "order_cancelled": true,
    "order_refunded": true,
    "review_request": true,
    "admin_new_order": true,
    "admin_low_stock": true,
    "admin_new_customer": true,
    "admin_new_review": true,
    "admin_contact_form": true
  }'::jsonb,
  low_stock_threshold INTEGER DEFAULT 5,
  abandoned_cart_email_enabled BOOLEAN DEFAULT FALSE,
  abandoned_cart_admin_notify BOOLEAN DEFAULT FALSE,
  abandoned_cart_email_subject TEXT DEFAULT 'You left items in your cart!',
  abandoned_cart_email_template TEXT DEFAULT 'Hi {{name}},\n\nYou left some items in your cart. Complete your purchase here:\n{{checkout_url}}',
  popular_searches TEXT DEFAULT 'Co-ord Sets, Sonic, Graphic Tee, T-shirt, Kids',
  meta_sync_enabled BOOLEAN DEFAULT false,

  -- PostEx courier integration
  postex_enabled BOOLEAN DEFAULT false,
  postex_api_token TEXT DEFAULT '',
  postex_mode TEXT DEFAULT 'sandbox',
  postex_pickup_address TEXT DEFAULT '',
  postex_return_address TEXT DEFAULT '',
  postex_order_type TEXT DEFAULT '',
  postex_handling_type TEXT DEFAULT '',
  postex_default_remarks TEXT DEFAULT '',
  postex_pickup_display TEXT DEFAULT '',
  postex_return_display TEXT DEFAULT '',
  postex_return_city TEXT DEFAULT '',
  postex_product_check TEXT DEFAULT '1',
  postex_sku_check TEXT DEFAULT '0',
  postex_weight_check TEXT DEFAULT '1',
  postex_pieces_check TEXT DEFAULT '1',
  postex_cod_check TEXT DEFAULT '0',
  postex_notes_check TEXT DEFAULT '1',
  postex_default_weight TEXT DEFAULT '0.5',
  postex_default_items TEXT DEFAULT '3',
  postex_default_product TEXT DEFAULT 'Kids Clothes',
  postex_whatsapp_template TEXT DEFAULT 'Dear {name}, your order has been booked. You can track it here: {url}\n{note}',
  postex_whatsapp_note TEXT DEFAULT 'Thank you for shopping with us!',
  postex_auto_download_label BOOLEAN DEFAULT FALSE,
  enable_whatsapp_redirect BOOLEAN DEFAULT true,

  -- Dual Email Delivery (Gmail SMTP + Resend API)
  email_provider TEXT DEFAULT 'gmail',
  resend_api_key TEXT DEFAULT '',
  resend_from_email TEXT DEFAULT '',
  resend_from_name TEXT DEFAULT '',

  -- Seasonal & event particle effects (JSONB — see lib/effects/*)
  seasonal_effects JSONB,

  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert default settings
INSERT INTO store_settings (id) VALUES ('00000000-0000-4000-8000-000000000001')
ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- CUSTOMERS
-- ============================================================
CREATE TABLE IF NOT EXISTS pos_sync_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  operation_id UUID NOT NULL UNIQUE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_pos_sync_outbox_status ON pos_sync_outbox(status, created_at);
ALTER TABLE pos_sync_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pos_sync_outbox FROM public, anon, authenticated;
GRANT ALL ON pos_sync_outbox TO service_role;

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT,
  reset_token TEXT UNIQUE,
  reset_token_expires_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_number TEXT NOT NULL UNIQUE,        -- e.g. ZE-001
  customer_name TEXT,
  customer_phone TEXT,
  customer_email TEXT,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  items JSONB NOT NULL DEFAULT '[]',        -- snapshot of cart at order time
  subtotal NUMERIC(10,2) DEFAULT 0,
  total NUMERIC(10,2) DEFAULT 0,
  discount_amount NUMERIC(10,2) DEFAULT 0,
  shipping_amount NUMERIC(10,2) DEFAULT 0,
  shipping_method_name TEXT,
  discount_code TEXT,
  coupon_id UUID,                           -- FK added after coupons table (ON DELETE SET NULL)
  coupon_discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  volume_discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'pending',            -- pending, confirmed, shipped, delivered, cancelled
  payment_status TEXT DEFAULT 'unpaid',     -- unpaid, paid, refunded
  fulfillment_status TEXT DEFAULT 'unfulfilled', -- unfulfilled, fulfilled
  tags TEXT[] DEFAULT '{}',
  notes TEXT,
  staff_notes TEXT,
  status_logs JSONB DEFAULT '[]'::jsonb,
  review_email_pending BOOLEAN DEFAULT false,
  delivered_at TIMESTAMPTZ,
  tracking_number TEXT,
  courier_name TEXT,
  tracking_url TEXT,
  cancel_reason TEXT,
  refund_amount NUMERIC(10,2),
  channel TEXT NOT NULL DEFAULT 'online',  -- online | pos (POS-origin mirrored orders)
  pos_sale_id UUID,
  pos_invoice_number TEXT,
  stock_deducted_at TIMESTAMPTZ,
  access_token TEXT,                        -- unguessable public handle for /order/[token] (migration 20260928150000)
  idempotency_key TEXT,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_access_token ON orders(access_token);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key ON orders(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Auto increment order number
CREATE SEQUENCE IF NOT EXISTS order_number_seq START 1;

-- NOTE: This exact function is also mirrored in migration:
-- supabase/migrations/20260627200000_auto_skip_duplicate_order_number.sql
CREATE OR REPLACE FUNCTION generate_order_number()
RETURNS TRIGGER SECURITY DEFINER AS $$
DECLARE
  prefix TEXT;
  seq_val INTEGER;
  settings_id UUID;
  max_attempts INTEGER := 1000;
  attempt INTEGER := 0;
BEGIN
  SELECT id, order_prefix, next_order_sequence INTO settings_id, prefix, seq_val FROM store_settings FOR UPDATE;
  IF prefix IS NULL OR prefix = '' THEN
    prefix := 'ZE-';
  END IF;
  IF seq_val IS NULL THEN
    seq_val := 1;
  END IF;

  LOOP
    attempt := attempt + 1;
    IF attempt > max_attempts THEN
      RAISE EXCEPTION 'generate_order_number: could not find free order_number after % attempts', max_attempts;
    END IF;
    NEW.order_number := prefix || LPAD(seq_val::TEXT, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM orders WHERE order_number = NEW.order_number);
    seq_val := seq_val + 1;
  END LOOP;

  UPDATE store_settings SET next_order_sequence = seq_val + 1 WHERE id = settings_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_order_number ON orders;
CREATE TRIGGER set_order_number
  BEFORE INSERT ON orders
  FOR EACH ROW
  WHEN (NEW.order_number IS NULL OR NEW.order_number = '')
  EXECUTE FUNCTION generate_order_number();

-- ============================================================
-- STRUCTURED ORDER LINE-ITEMS + ADDRESSES (additive; see migration 20260927180000)
-- These sit alongside orders.items (JSONB) and orders.notes (free-text address),
-- which remain the fallback source-of-truth. Going-forward orders write here too
-- (lib/services/orders/create.ts). Nothing on the orders table is dropped/modified.
-- ============================================================
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  variant_id UUID,
  name TEXT,                -- price/name snapshot at purchase time
  sku TEXT,
  image_url TEXT,
  variant_label TEXT,
  unit_price NUMERIC(10,2) DEFAULT 0,
  quantity INTEGER DEFAULT 1,
  item_discount NUMERIC(10,2) DEFAULT 0,
  line_total NUMERIC(10,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);

CREATE TABLE IF NOT EXISTS order_addresses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'shipping',   -- shipping | billing
  name TEXT,
  phone TEXT,
  email TEXT,
  address1 TEXT,
  address2 TEXT,
  city TEXT,
  postal_code TEXT,
  country TEXT DEFAULT 'Pakistan',
  latitude NUMERIC,
  longitude NUMERIC,
  payment_method TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_addresses_order ON order_addresses(order_id);

-- RLS: admin/service only for reads (PII); public INSERT for storefront checkout (anon).
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_addresses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin all order_items" ON order_items;
CREATE POLICY "Admin all order_items" ON order_items FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all order_addresses" ON order_addresses;
CREATE POLICY "Admin all order_addresses" ON order_addresses FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Public insert order_addresses" ON order_addresses;
CREATE POLICY "Public insert order_addresses" ON order_addresses FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Public insert order_items" ON order_items;
CREATE POLICY "Public insert order_items" ON order_items FOR INSERT WITH CHECK (true);

-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_categories_updated_at ON categories;
CREATE TRIGGER update_categories_updated_at
  BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS update_products_updated_at ON products;
CREATE TRIGGER update_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS update_variants_updated_at ON product_variants;
CREATE TRIGGER update_variants_updated_at
  BEFORE UPDATE ON product_variants
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS update_variant_stock_pools_updated_at ON variant_stock_pools;
CREATE TRIGGER update_variant_stock_pools_updated_at
  BEFORE UPDATE ON variant_stock_pools
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS update_settings_updated_at ON store_settings;
CREATE TRIGGER update_settings_updated_at
  BEFORE UPDATE ON store_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- PRODUCT SLUG NORMALIZATION (permanent, DB-level guarantee)
-- Mirrors lib/utils/slugify.ts. Final safety net so NO write path
-- (app, scripts, CSV import, AI rename, direct SQL) can ever store a
-- slug containing spaces, UPPERCASE, pipes "|", or other non-URL-safe
-- characters. Keeps clean slugs unchanged (idempotent).
-- ============================================================
CREATE OR REPLACE FUNCTION public.normalize_slug(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $func$
  SELECT nullif(
    trim(both '-' FROM
      regexp_replace(
        lower(replace(coalesce(input, ''), '&', ' and ')),
        '[^a-z0-9]+', '-', 'g'
      )
    ),
    ''
  );
$func$;

CREATE OR REPLACE FUNCTION public.products_normalize_slug_trigger()
RETURNS trigger
LANGUAGE plpgsql
AS $func$
BEGIN
  NEW.slug := public.normalize_slug(NEW.slug);
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := public.normalize_slug(NEW.name);
  END IF;
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := 'product-' || replace(NEW.id::text, '-', '');
  END IF;
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_products_normalize_slug ON products;
CREATE TRIGGER trg_products_normalize_slug
  BEFORE INSERT OR UPDATE OF slug, name ON products
  FOR EACH ROW EXECUTE FUNCTION public.products_normalize_slug_trigger();

-- ============================================================
-- RLS (Row Level Security)
-- ============================================================

-- Enable RLS on all tables
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_modifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

-- PUBLIC READ (customers can read products)
DROP POLICY IF EXISTS "Public read categories" ON categories;
CREATE POLICY "Public read categories" ON categories FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Public read products" ON products;
CREATE POLICY "Public read products" ON products FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public read product_images" ON product_images;
CREATE POLICY "Public read product_images" ON product_images FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public read product_variants" ON product_variants;
CREATE POLICY "Public read product_variants" ON product_variants FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Public read product_modifiers" ON product_modifiers;
CREATE POLICY "Public read product_modifiers" ON product_modifiers FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Public read store_settings" ON store_settings;
CREATE POLICY "Public read store_settings" ON store_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public read approved reviews" ON reviews;
CREATE POLICY "Public read approved reviews" ON reviews FOR SELECT USING (approved = true AND COALESCE(hidden, false) = false AND deleted_at IS NULL);
DROP POLICY IF EXISTS "Public insert reviews" ON reviews;
CREATE POLICY "Public insert reviews" ON reviews FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Public read badges" ON badges;
CREATE POLICY "Public read badges" ON badges FOR SELECT USING (true);
DROP POLICY IF EXISTS "Public insert customers" ON customers;
CREATE POLICY "Public insert customers" ON customers FOR INSERT WITH CHECK (true);
-- SECURITY: customers hold PII + password_hash. NO public/anon SELECT. Reads go via
-- service role (supabaseAdmin) or the authenticated admin session only.
DROP POLICY IF EXISTS "Public read customers" ON customers;
REVOKE SELECT ON customers FROM anon;
DROP POLICY IF EXISTS "Public insert orders" ON orders;
CREATE POLICY "Public insert orders" ON orders FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Public select orders" ON orders;
CREATE POLICY "Public select orders" ON orders FOR SELECT USING (true);

-- ADMIN FULL ACCESS (authenticated users = admin)
DROP POLICY IF EXISTS "Admin all categories" ON categories;
CREATE POLICY "Admin all categories" ON categories FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all products" ON products;
CREATE POLICY "Admin all products" ON products FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all product_images" ON product_images;
CREATE POLICY "Admin all product_images" ON product_images FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all product_variants" ON product_variants;
CREATE POLICY "Admin all product_variants" ON product_variants FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all product_modifiers" ON product_modifiers;
CREATE POLICY "Admin all product_modifiers" ON product_modifiers FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all store_settings" ON store_settings;
CREATE POLICY "Admin all store_settings" ON store_settings FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all orders" ON orders;
CREATE POLICY "Admin all orders" ON orders FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all reviews" ON reviews;
CREATE POLICY "Admin all reviews" ON reviews FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all badges" ON badges;
CREATE POLICY "Admin all badges" ON badges FOR ALL USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "Admin all customers" ON customers;
CREATE POLICY "Admin all customers" ON customers FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- STORAGE BUCKET
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read product images" ON storage.objects;
CREATE POLICY "Public read product images" ON storage.objects
  FOR SELECT USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Admin upload product images" ON storage.objects;
CREATE POLICY "Admin upload product images" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'product-images' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Admin update product images" ON storage.objects;
CREATE POLICY "Admin update product images" ON storage.objects
  FOR UPDATE USING (bucket_id = 'product-images' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Admin delete product images" ON storage.objects;
CREATE POLICY "Admin delete product images" ON storage.objects
  FOR DELETE USING (bucket_id = 'product-images' AND auth.role() = 'authenticated');

-- ============================================================
-- SHIPPING METHODS
-- ============================================================
CREATE TABLE IF NOT EXISTS shipping_methods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  estimated_days TEXT,
  active BOOLEAN DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE shipping_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read shipping_methods" ON shipping_methods;
CREATE POLICY "Public read shipping_methods" ON shipping_methods FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Admin all shipping_methods" ON shipping_methods;
CREATE POLICY "Admin all shipping_methods" ON shipping_methods FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- SHIPPING ZONES (city-based rate engine; migration 20260928150000)
-- Optional layer: when empty, checkout uses the flat shipping_methods cost.
-- ============================================================
CREATE TABLE IF NOT EXISTS shipping_zones (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  cities TEXT[] NOT NULL DEFAULT '{}',
  cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  free_threshold NUMERIC(10,2),
  estimated_days TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_shipping_zones_active ON shipping_zones(active, sort_order);

ALTER TABLE shipping_zones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read shipping_zones" ON shipping_zones;
CREATE POLICY "Public read shipping_zones" ON shipping_zones FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Admin all shipping_zones" ON shipping_zones;
CREATE POLICY "Admin all shipping_zones" ON shipping_zones FOR ALL USING (auth.role() = 'authenticated');
GRANT SELECT ON public.shipping_zones TO anon;
GRANT ALL ON public.shipping_zones TO authenticated, service_role;

-- ============================================================
-- PAYMENT METHODS
-- ============================================================
CREATE TABLE IF NOT EXISTS payment_methods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  active BOOLEAN DEFAULT true,
  instructions TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read payment_methods" ON payment_methods;
CREATE POLICY "Public read payment_methods" ON payment_methods FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Admin all payment_methods" ON payment_methods;
CREATE POLICY "Admin all payment_methods" ON payment_methods FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- SIZE GUIDES
-- ============================================================
CREATE TABLE IF NOT EXISTS size_guides (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  chart_data JSONB NOT NULL DEFAULT '[]',
  image_url TEXT,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE size_guides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read size guides" ON size_guides;
CREATE POLICY "Public read size guides" ON size_guides FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin all size guides" ON size_guides;
CREATE POLICY "Admin all size guides" ON size_guides FOR ALL USING (auth.role() = 'authenticated');

-- Drop duplicate FK constraint if exists to avoid PGRST201 embedding conflict
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS fk_products_size_guide;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_size_guide_id_fkey') THEN
        ALTER TABLE public.products ADD CONSTRAINT products_size_guide_id_fkey FOREIGN KEY (size_guide_id) REFERENCES public.size_guides(id) ON DELETE SET NULL;
    END IF;
END $$;

-- ============================================================
-- COUPONS
-- ============================================================
CREATE TABLE IF NOT EXISTS coupons (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  value NUMERIC(10,2) NOT NULL DEFAULT 0,
  min_cart_amount NUMERIC(10,2) DEFAULT 0,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read coupons" ON coupons;
CREATE POLICY "Public read coupons" ON coupons FOR SELECT USING (active = true);
DROP POLICY IF EXISTS "Admin all coupons" ON coupons;
CREATE POLICY "Admin all coupons" ON coupons FOR ALL USING (auth.role() = 'authenticated');

DROP TRIGGER IF EXISTS update_coupons_updated_at ON coupons;
CREATE TRIGGER update_coupons_updated_at
  BEFORE UPDATE ON coupons
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Orders → coupons link (coupons is declared after orders, so the FK is added here)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_coupon_id_fkey') THEN
        ALTER TABLE public.orders ADD CONSTRAINT orders_coupon_id_fkey FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE SET NULL;
    END IF;
END $$;

-- ============================================================
-- SCHEMA VERSION
-- ============================================================
CREATE TABLE IF NOT EXISTS schema_version (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO schema_version (version) VALUES ('2.1.0') ON CONFLICT DO NOTHING;

-- ============================================================
-- DYNAMIC REVIEWS STATS SYNC TRIGGER
-- ============================================================
CREATE OR REPLACE FUNCTION update_product_reviews_stats()
RETURNS TRIGGER AS $$
DECLARE
  v_product_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_product_id := OLD.product_id;
  ELSE
    v_product_id := NEW.product_id;
  END IF;

  UPDATE products
  SET 
    reviews_count = (
      SELECT COALESCE(COUNT(*), 0)
      FROM reviews
      WHERE product_id = v_product_id AND approved = true AND COALESCE(hidden, false) = false AND deleted_at IS NULL
    ),
    rating = COALESCE(
      (
        SELECT ROUND(AVG(rating)::numeric, 1)
        FROM reviews
        WHERE product_id = v_product_id AND approved = true AND COALESCE(hidden, false) = false AND deleted_at IS NULL
      ),
      5.0
    )
  WHERE id = v_product_id;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trigger_update_product_reviews_stats ON reviews;

CREATE TRIGGER trigger_update_product_reviews_stats
AFTER INSERT OR UPDATE OR DELETE ON reviews
FOR EACH ROW
EXECUTE FUNCTION update_product_reviews_stats();

-- On-demand review-aggregate RPCs (companion to the trigger; migration 20260928140000).
CREATE OR REPLACE FUNCTION recompute_product_review_stats(p_product_id UUID)
RETURNS VOID AS $$
BEGIN
  IF p_product_id IS NULL THEN RETURN; END IF;
  UPDATE products
  SET
    reviews_count = (SELECT COALESCE(COUNT(*),0) FROM reviews WHERE product_id = p_product_id AND approved = true AND COALESCE(hidden,false)=false AND deleted_at IS NULL),
    rating = COALESCE((SELECT ROUND(AVG(rating)::numeric,1) FROM reviews WHERE product_id = p_product_id AND approved = true AND COALESCE(hidden,false)=false AND deleted_at IS NULL), 5.0)
  WHERE id = p_product_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION recompute_all_review_stats()
RETURNS VOID AS $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT DISTINCT product_id FROM reviews WHERE product_id IS NOT NULL LOOP
    PERFORM recompute_product_review_stats(r.product_id);
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION get_product_rating_distribution(p_product_id UUID)
RETURNS TABLE (stars INTEGER, count BIGINT) AS $$
  SELECT s.stars, COALESCE(COUNT(r.id), 0) AS count
  FROM generate_series(1, 5) AS s(stars)
  LEFT JOIN reviews r
    ON r.rating = s.stars AND r.product_id = p_product_id
   AND r.approved = true AND COALESCE(r.hidden, false) = false AND r.deleted_at IS NULL
  GROUP BY s.stars ORDER BY s.stars DESC;
$$ LANGUAGE sql STABLE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION get_product_rating_distribution(UUID) TO anon, authenticated;

-- ============================================================
-- HOMEPAGE SECTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS homepage_sections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  section_type TEXT NOT NULL DEFAULT 'custom',
  title TEXT,
  settings JSONB NOT NULL DEFAULT '{}',
  content_data JSONB NOT NULL DEFAULT '{}',
  sort_order INTEGER DEFAULT 0,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default homepage sections if empty (permanent default for all clones)
INSERT INTO homepage_sections (id, section_type, title, settings, content_data, sort_order, active)
VALUES 
  ('00000000-0000-4000-8000-000000000011', 'hero_banner', 'Hero Slider', '{"height_desktop": "450px", "height_mobile": "220px", "overlay_opacity": 0.3}', '{}', 1, true),
  ('00000000-0000-4000-8000-000000000012', 'category_list', 'Shop By Category', '{"columns_desktop": 6, "columns_mobile": 3}', '{}', 2, true),
  ('00000000-0000-4000-8000-000000000013', 'product_grid', 'Featured Collection', '{"limit": 8, "columns_desktop": 4, "columns_mobile": 2, "source": "featured"}', '{}', 3, true),
  ('00000000-0000-4000-8000-000000000014', 'trust_badges', 'Our Guarantees', '{}', '{}', 4, true),
  ('00000000-0000-4000-8000-000000000015', 'recent_reviews', 'Customer Feedback', '{"limit": 3}', '{}', 5, true)
ON CONFLICT (id) DO NOTHING;


-- ============================================================
-- WHATSAPP SUBSCRIBERS
-- ============================================================
CREATE TABLE IF NOT EXISTS whatsapp_subscribers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT,
  phone TEXT NOT NULL UNIQUE,
  email TEXT,
  source_type TEXT DEFAULT 'wheel',
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- EMAIL TEMPLATES
-- ============================================================
CREATE TABLE IF NOT EXISTS email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_type TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL, -- 'customer' | 'admin'
  label TEXT NOT NULL,
  description TEXT,
  enabled BOOLEAN DEFAULT true,
  subject TEXT NOT NULL,
  custom_html TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default email templates
INSERT INTO email_templates (email_type, category, label, description, subject) VALUES
('welcome', 'customer', 'Welcome Email', 'Sent when customer registers', 'Welcome to {{brand_name}}!'),
('password_reset', 'customer', 'Password Reset', 'Sent on forgot password request', 'Reset your {{brand_name}} password'),
('password_changed', 'customer', 'Password Changed', 'Sent after password change confirmation', 'Your password was changed'),
('order_placed', 'customer', 'Order Placed', 'Sent when order is placed', 'Order Confirmation #{{order_id}}'),
('order_confirmed', 'customer', 'Order Confirmed', 'Sent when admin confirms order', 'Your order #{{order_id}} is confirmed'),
('order_processing', 'customer', 'Order Processing', 'Sent when order is being prepared', 'Your order #{{order_id}} is being prepared'),
('order_shipped', 'customer', 'Order Shipped', 'Sent when order ships', 'Your order #{{order_id}} has shipped!'),
('order_out_for_delivery', 'customer', 'Out For Delivery', 'Sent when courier picks up for delivery', 'Your order #{{order_id}} is out for delivery'),
('order_delivered', 'customer', 'Order Delivered', 'Sent when order is successfully delivered', 'Your order #{{order_id}} has been delivered'),
('order_cancelled', 'customer', 'Order Cancelled', 'Sent when order is cancelled', 'Your order #{{order_id}} was cancelled'),
('order_refunded', 'customer', 'Order Refunded', 'Sent when refund is processed', 'Refund processed for order #{{order_id}}'),
('review_request', 'customer', 'Review Request', 'Sent 3 days after delivery', 'How was your order from {{brand_name}}?'),
('admin_new_order', 'admin', 'New Order Alert', 'Sent to admin on new order', 'New Order #{{order_id}} - {{order_total}}'),
('admin_order_cancelled', 'admin', 'Order Cancelled Alert', 'Sent to admin when order is cancelled', 'Order #{{order_id}} was cancelled'),
('admin_low_stock', 'admin', 'Low Stock Alert', 'Sent when stock level drops below threshold', 'Low Stock: {{product_name}}'),
('admin_new_customer', 'admin', 'New Customer Alert', 'Sent on new customer registration', 'New customer: {{customer_name}}'),
('admin_new_review', 'admin', 'New Review Alert', 'Sent on new product review', 'New review on {{product_name}}'),
('admin_contact_form', 'admin', 'Contact Form Alert', 'Sent on contact form submission', 'Contact Form: {{contact_subject}}'),
('abandoned_cart', 'customer', 'Abandoned Cart Reminder', 'Sent to customers who left items in cart', 'You left something behind at {{brand_name}}!'),
('admin_abandoned_cart', 'admin', 'Abandoned Cart Alert', 'Sent to admin when a cart is abandoned', 'Abandoned Cart - {{customer_name}}'),
('postex_shipped', 'customer', 'Order Shipped (PostEx)', 'Sent when order is fulfilled via PostEx', 'Your order is on the way via PostEx!'),
('admin_postex_shipped', 'admin', 'PostEx Fulfillment Alert', 'Sent to admin when order is pushed to PostEx', 'Order fulfilled via PostEx: #{{order_id}}')
ON CONFLICT (email_type) DO NOTHING;

-- ============================================================
-- RLS FOR SECTIONS / SUBSCRIBERS / TEMPLATES / SCHEMA_VERSION (v7.0.0, S1)
-- These 4 tables previously had RLS disabled. See migration
-- 20260926140000_enable_rls_unprotected_tables.sql. Service-role bypasses RLS.
-- ============================================================
ALTER TABLE homepage_sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read homepage_sections" ON homepage_sections;
CREATE POLICY "Public read homepage_sections" ON homepage_sections FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin all homepage_sections" ON homepage_sections;
CREATE POLICY "Admin all homepage_sections" ON homepage_sections FOR ALL USING (auth.role() = 'authenticated');

ALTER TABLE whatsapp_subscribers ENABLE ROW LEVEL SECURITY;
-- Public may INSERT a signup only (NO public SELECT → subscriber PII protected).
DROP POLICY IF EXISTS "Public insert whatsapp_subscribers" ON whatsapp_subscribers;
CREATE POLICY "Public insert whatsapp_subscribers" ON whatsapp_subscribers FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Admin all whatsapp_subscribers" ON whatsapp_subscribers;
CREATE POLICY "Admin all whatsapp_subscribers" ON whatsapp_subscribers FOR ALL USING (auth.role() = 'authenticated');

ALTER TABLE email_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin all email_templates" ON email_templates;
CREATE POLICY "Admin all email_templates" ON email_templates FOR ALL USING (auth.role() = 'authenticated');

ALTER TABLE schema_version ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read schema_version" ON schema_version;
CREATE POLICY "Authenticated read schema_version" ON schema_version FOR SELECT USING (auth.role() = 'authenticated');

-- ============================================================
-- SEO & MEDIA LIBRARY (ZAYNAHS SEO + AI SYSTEM)
-- ============================================================

CREATE TABLE IF NOT EXISTS seo_meta (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  seo_title TEXT,
  meta_description TEXT,
  focus_keyword TEXT,
  secondary_keywords TEXT,
  lsi_tags TEXT,
  og_title TEXT,
  og_description TEXT,
  twitter_title TEXT,
  twitter_description TEXT,
  image_alt TEXT,
  long_description TEXT,
  faq_schema JSONB DEFAULT '[]'::jsonb,
  pinterest_description TEXT,
  canonical_url TEXT,
  og_image TEXT,
  og_image_alt TEXT,
  is_optimized BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seo_meta_entity ON seo_meta (entity_type, entity_id);

ALTER TABLE seo_meta ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read seo_meta" ON seo_meta;
CREATE POLICY "Public read seo_meta" ON seo_meta FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin all seo_meta" ON seo_meta;
CREATE POLICY "Admin all seo_meta" ON seo_meta FOR ALL USING (auth.role() = 'authenticated');

CREATE TABLE IF NOT EXISTS media_library (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_filename TEXT,
  seo_filename TEXT,
  file_url TEXT NOT NULL,
  alt_text TEXT,
  title TEXT,
  description TEXT,
  caption TEXT,
  ai_generated BOOLEAN DEFAULT false,
  ai_enabled BOOLEAN DEFAULT true,
  bucket TEXT,
  file_size BIGINT,
  mime_type TEXT,
  sort_order INTEGER DEFAULT 0,
  review_id UUID REFERENCES public.reviews(id) ON DELETE CASCADE,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.media_library ADD COLUMN IF NOT EXISTS review_id UUID REFERENCES public.reviews(id) ON DELETE CASCADE;
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS images TEXT[] DEFAULT '{}'::text[];

CREATE INDEX IF NOT EXISTS idx_media_library_url ON media_library (file_url);
CREATE INDEX IF NOT EXISTS idx_media_library_review_id ON media_library (review_id);

ALTER TABLE media_library ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read media_library" ON media_library;
CREATE POLICY "Public read media_library" ON media_library FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin all media_library" ON media_library;
CREATE POLICY "Admin all media_library" ON media_library FOR ALL USING (auth.role() = 'authenticated');


CREATE TABLE IF NOT EXISTS ai_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ai_enabled BOOLEAN DEFAULT false,
  ai_model_credentials JSONB DEFAULT '{}'::jsonb,
  ai_persona_config JSONB DEFAULT '{}'::jsonb,
  content_provider TEXT DEFAULT 'groq',
  content_model TEXT DEFAULT 'llama-3.3-70b-versatile',
  content_keys TEXT DEFAULT '',
  vision_provider TEXT DEFAULT 'gemini',
  vision_model TEXT DEFAULT 'gemini-2.0-flash',
  vision_keys TEXT DEFAULT '',
  brand_name TEXT DEFAULT '',
  store_type TEXT DEFAULT 'General',
  target_market TEXT DEFAULT 'Pakistan',
  tone TEXT DEFAULT 'Professional',
  language TEXT DEFAULT 'English',
  custom_instructions TEXT DEFAULT '',
  auto_content_seo BOOLEAN DEFAULT true,
  auto_media_ai BOOLEAN DEFAULT true,
  target_audiences TEXT DEFAULT 'Kids',
  product_types TEXT DEFAULT 'Clothes, Shoes',
  category_default_template TEXT DEFAULT '<p>Explore our exclusively curated <strong>{{category_name}}</strong> collection — from casual everyday wear to festive outfits. Soft fabrics, vibrant prints, and comfortable fits designed for active kids aged 1–14 years.</p>',
  product_default_template TEXT DEFAULT '<p>Give your child a style upgrade with this premium {{product_name}}. Featuring soft premium cotton fabric, comfortable fits, and a modern look — perfect for active boys and girls.</p>\n\n<h3>Key Features</h3>\n<ul>\n  <li><strong>Premium Fabric:</strong> Soft, breathable, and gentle on sensitive skin.</li>\n  <li><strong>Durable Details:</strong> Fade-resistant through regular washing.</li>\n  <li><strong>Relaxed Fit:</strong> Easy movement, designed for everyday play.</li>\n  <li><strong>Easy to Style:</strong> Pairs easily with any outfits.</li>\n</ul>\n\n<h3>Available Colors</h3>\n<p>Classic shades and vibrant patterns</p>\n\n<h3>Care Instructions</h3>\n<ul>\n  <li>Machine wash cold, inside out.</li>\n  <li>Do not iron on print.</li>\n  <li>Air dry or tumble dry low.</li>\n</ul>',
  category_description_prompt TEXT DEFAULT 'Write an engaging category overview inspired by: Explore our exclusively curated collection, featuring soft fabrics, vibrant prints, and comfortable fits designed for active kids aged 1-14 years.',
  category_description_limit INTEGER DEFAULT 80,
  product_description_prompt TEXT DEFAULT 'Write a premium, detailed product description inspired by: paragraph explaining the product style, soft fabric, and fit; a "Key Features" bullet list; "Available Colors" list; and "Care Instructions" bullet list.',
  product_description_limit INTEGER DEFAULT 150,
  product_short_prompt TEXT DEFAULT 'Write a catchy, high-conversion single-line product highlight (maximum 1 line) about the article. Include the focus keyword and make it highly optimized for SEO.',
  product_short_limit INTEGER DEFAULT 20,
  collection_default_template TEXT DEFAULT '<p>Discover our latest collection of {{collection_name}}. Premium designs and quality craftsmanship.</p>',
  collection_description_prompt TEXT DEFAULT 'Write an engaging overview for this collection highlighting style, quality, and key attributes.',
  collection_description_limit INTEGER DEFAULT 100,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ai_settings ADD COLUMN IF NOT EXISTS collection_default_template TEXT;
ALTER TABLE public.ai_settings ADD COLUMN IF NOT EXISTS collection_description_prompt TEXT;
ALTER TABLE public.ai_settings ADD COLUMN IF NOT EXISTS collection_description_limit INTEGER DEFAULT 100;

-- Seed default singleton record for AI settings if not exists
INSERT INTO ai_settings (id, ai_enabled, content_provider, content_model, content_keys, vision_provider, vision_model, vision_keys, brand_name, store_type, target_market, tone, language, custom_instructions, auto_content_seo, auto_media_ai, target_audiences, product_types, category_default_template, product_default_template, category_description_prompt, category_description_limit, product_description_prompt, product_description_limit, product_short_prompt, product_short_limit, collection_default_template, collection_description_prompt, collection_description_limit)
VALUES (
  '00000000-0000-4000-8000-000000000002',
  false,
  'groq',
  'llama-3.3-70b-versatile',
  '',
  'gemini',
  'gemini-2.0-flash',
  '',
  'Your Store',
  'General',
  'Pakistan',
  'Professional',
  'English',
  '',
  true,
  true,
  'Kids',
  'Clothes, Shoes',
  '<p>Explore our exclusively curated <strong>{{category_name}}</strong> collection — from casual everyday wear to festive outfits. Soft fabrics, vibrant prints, and comfortable fits designed for active kids aged 1–14 years.</p>',
  '<p>Give your child a style upgrade with this premium {{product_name}}. Featuring soft premium cotton fabric, comfortable fits, and a modern look — perfect for active boys and girls.</p>\n\n<h3>Key Features</h3>\n<ul>\n  <li><strong>Premium Fabric:</strong> Soft, breathable, and gentle on sensitive skin.</li>\n  <li><strong>Durable Details:</strong> Fade-resistant through regular washing.</li>\n  <li><strong>Relaxed Fit:</strong> Easy movement, designed for everyday play.</li>\n  <li><strong>Easy to Style:</strong> Pairs easily with any outfits.</li>\n</ul>\n\n<h3>Available Colors</h3>\n<p>Classic shades and vibrant patterns</p>\n\n<h3>Care Instructions</h3>\n<ul>\n  <li>Machine wash cold, inside out.</li>\n  <li>Do not iron on print.</li>\n  <li>Air dry or tumble dry low.</li>\n</ul>',
  'Write an engaging category overview inspired by: Explore our exclusively curated collection, featuring soft fabrics, vibrant prints, and comfortable fits designed for active kids aged 1-14 years.',
  80,
  'Write a premium, detailed product description inspired by: paragraph explaining the product style, soft fabric, and fit; a "Key Features" bullet list; "Available Colors" list; and "Care Instructions" bullet list.',
  150,
  'Write a catchy, high-conversion single-line product highlight (maximum 1 line) about the article. Include the focus keyword and make it highly optimized for SEO.',
  20,
  '<p>Discover our latest collection of {{collection_name}}. Premium designs and quality craftsmanship.</p>',
  'Write an engaging overview for this collection highlighting style, quality, and key attributes.',
  100
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE ai_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read ai_settings" ON ai_settings;
CREATE POLICY "Admin read ai_settings" ON ai_settings FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Admin all ai_settings" ON ai_settings;
CREATE POLICY "Admin all ai_settings" ON ai_settings FOR ALL USING (auth.role() = 'authenticated');

-- Sync triggers between store_settings and ai_settings
CREATE OR REPLACE FUNCTION sync_settings_to_ai()
RETURNS TRIGGER AS $$
BEGIN
  -- Prevent cascading recursion loops
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  UPDATE ai_settings
  SET 
    ai_enabled = NEW.ai_enabled,
    ai_model_credentials = NEW.ai_model_credentials,
    ai_persona_config = NEW.ai_persona_config,
    content_provider = NEW.content_provider,
    content_model = NEW.content_model,
    content_keys = NEW.content_keys,
    vision_provider = NEW.vision_provider,
    vision_model = NEW.vision_model,
    vision_keys = NEW.vision_keys,
    tone = NEW.ai_tone,
    language = NEW.ai_language,
    custom_instructions = NEW.ai_custom_instructions,
    auto_content_seo = NEW.auto_content_seo,
    auto_media_ai = NEW.auto_media_ai,
    target_audiences = NEW.target_audiences,
    product_types = NEW.product_types,
    category_default_template = NEW.category_default_template,
    product_default_template = NEW.product_default_template,
    brand_name = NEW.store_name,
    category_description_prompt = NEW.category_description_prompt,
    category_description_limit = NEW.category_description_limit,
    product_description_prompt = NEW.product_description_prompt,
    product_description_limit = NEW.product_description_limit,
    product_short_prompt = NEW.product_short_prompt,
    product_short_limit = NEW.product_short_limit,
    updated_at = NOW()
  WHERE id = '00000000-0000-4000-8000-000000000002';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_sync_settings_to_ai ON store_settings;
CREATE TRIGGER trigger_sync_settings_to_ai
  AFTER UPDATE ON store_settings
  FOR EACH ROW
  EXECUTE FUNCTION sync_settings_to_ai();

CREATE OR REPLACE FUNCTION sync_ai_to_settings()
RETURNS TRIGGER AS $$
BEGIN
  -- Prevent cascading recursion loops
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  UPDATE store_settings
  SET 
    ai_enabled = NEW.ai_enabled,
    ai_model_credentials = NEW.ai_model_credentials,
    ai_persona_config = NEW.ai_persona_config,
    content_provider = NEW.content_provider,
    content_model = NEW.content_model,
    content_keys = NEW.content_keys,
    vision_provider = NEW.vision_provider,
    vision_model = NEW.vision_model,
    vision_keys = NEW.vision_keys,
    ai_tone = NEW.tone,
    ai_language = NEW.language,
    ai_custom_instructions = NEW.custom_instructions,
    auto_content_seo = NEW.auto_content_seo,
    auto_media_ai = NEW.auto_media_ai,
    target_audiences = NEW.target_audiences,
    product_types = NEW.product_types,
    category_default_template = NEW.category_default_template,
    product_default_template = NEW.product_default_template,
    store_name = CASE WHEN NEW.brand_name IS NOT NULL AND NEW.brand_name <> '' THEN NEW.brand_name ELSE store_name END,
    category_description_prompt = NEW.category_description_prompt,
    category_description_limit = NEW.category_description_limit,
    product_description_prompt = NEW.product_description_prompt,
    product_description_limit = NEW.product_description_limit,
    product_short_prompt = NEW.product_short_prompt,
    product_short_limit = NEW.product_short_limit,
    updated_at = NOW()
  WHERE id = '00000000-0000-4000-8000-000000000001';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_sync_ai_to_settings ON ai_settings;
CREATE TRIGGER trigger_sync_ai_to_settings
  AFTER UPDATE ON ai_settings
  FOR EACH ROW
  EXECUTE FUNCTION sync_ai_to_settings();

-- ============================================================
-- META CATALOG CATEGORY MAPPING
-- ============================================================
CREATE TABLE IF NOT EXISTS meta_category_mapping (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  store_category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE UNIQUE,
  meta_category TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE meta_category_mapping ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read meta mappings" ON meta_category_mapping;
CREATE POLICY "Public read meta mappings" ON meta_category_mapping
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin all meta mappings" ON meta_category_mapping;
CREATE POLICY "Admin all meta mappings" ON meta_category_mapping
  FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- EMAIL SUBSCRIBERS (Newsletter footer form)
-- ============================================================
CREATE TABLE IF NOT EXISTS email_subscribers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT NOT NULL UNIQUE,
  source TEXT DEFAULT 'newsletter',
  subscribed BOOLEAN DEFAULT true,
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_subscribers_email ON email_subscribers (email);

ALTER TABLE email_subscribers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public insert email subscribers" ON email_subscribers;
CREATE POLICY "Public insert email subscribers" ON email_subscribers
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Admin all email subscribers" ON email_subscribers;
CREATE POLICY "Admin all email subscribers" ON email_subscribers
  FOR ALL USING (auth.role() = 'authenticated');

-- ============================================================
-- META SYNC LOG (2026-06-14)
-- Stores Meta Catalog sync results — prevents infinite webhook loop
-- by NEVER writing back to products table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.meta_sync_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  status      text NOT NULL CHECK (status IN ('synced', 'error', 'skipped')),
  error       text,
  action      text NOT NULL DEFAULT 'UPDATE' CHECK (action IN ('UPDATE', 'DELETE')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_sync_log_product_id ON public.meta_sync_log(product_id);
CREATE INDEX IF NOT EXISTS idx_meta_sync_log_created_at ON public.meta_sync_log(created_at DESC);

ALTER TABLE public.meta_sync_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read meta_sync_log" ON public.meta_sync_log;
CREATE POLICY "Admin read meta_sync_log"
  ON public.meta_sync_log FOR SELECT
  USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Service role insert meta_sync_log" ON public.meta_sync_log;
CREATE POLICY "Service role insert meta_sync_log"
  ON public.meta_sync_log FOR INSERT
  WITH CHECK (true);


-- ============================================================
-- VARIANT PRESETS
-- ============================================================
CREATE TABLE IF NOT EXISTS variant_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  attribute TEXT NOT NULL,  -- 'color', 'size', 'material', 'custom'
  values JSONB NOT NULL,    -- [{ "label": "Red", "hex": "#e94560", "imageUrl": null }]
  deleted_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE variant_presets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin all variant_presets" ON variant_presets;
CREATE POLICY "Admin all variant_presets" ON variant_presets
  FOR ALL USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Public read variant_presets" ON variant_presets;
CREATE POLICY "Public read variant_presets" ON variant_presets
  FOR SELECT USING (true);


-- ============================================================
-- AI USAGE (Rate Limit Tracking)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  date DATE NOT NULL,
  req_count INTEGER DEFAULT 0,
  token_count INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(provider, date)
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_provider_date ON public.ai_usage(provider, date);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_ai_usage" ON public.ai_usage;
CREATE POLICY "service_role_all_ai_usage"
  ON public.ai_usage
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_read_ai_usage" ON public.ai_usage;
CREATE POLICY "authenticated_read_ai_usage"
  ON public.ai_usage
  FOR SELECT
  TO authenticated
  USING (true);

-- RPC for atomic usage increment
CREATE OR REPLACE FUNCTION public.increment_ai_usage(
  p_provider TEXT,
  p_date DATE,
  p_tokens INTEGER DEFAULT 0
) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.ai_usage (provider, date, req_count, token_count)
  VALUES (p_provider, p_date, 1, p_tokens)
  ON CONFLICT (provider, date)
  DO UPDATE SET
    req_count = ai_usage.req_count + 1,
    token_count = ai_usage.token_count + p_tokens,
    updated_at = now();
END;
$$;

-- ============================================================
-- INDEXING LOG (Google Indexing API)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.indexing_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  url TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('URL_UPDATED', 'URL_DELETED')),
  status TEXT NOT NULL CHECK (status IN ('submitted', 'failed', 'skipped')),
  response TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_indexing_log_created_at ON public.indexing_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_indexing_log_url ON public.indexing_log(url);

ALTER TABLE public.indexing_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_indexing_log" ON public.indexing_log;
CREATE POLICY "service_role_all_indexing_log"
  ON public.indexing_log FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_read_indexing_log" ON public.indexing_log;
CREATE POLICY "authenticated_read_indexing_log"
  ON public.indexing_log FOR SELECT
  TO authenticated
  USING (true);

-- ============================================================
-- ABANDONED CARTS
-- ============================================================
CREATE TABLE IF NOT EXISTS abandoned_carts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id TEXT NOT NULL,                      -- localStorage/cookie-based session ID
  customer_name TEXT,
  customer_email TEXT,
  customer_phone TEXT,
  customer_address TEXT,                         -- Shipping address line
  customer_city TEXT,                            -- City
  customer_apartment TEXT,                       -- Apartment / Suite / Unit
  customer_postal_code TEXT,                     -- Postal / ZIP code
  items JSONB NOT NULL DEFAULT '[]',
  subtotal NUMERIC(10,2) DEFAULT 0,
  currency TEXT DEFAULT 'PKR',
  checkout_url TEXT,
  notes TEXT DEFAULT NULL,
  status_logs JSONB DEFAULT '[]'::jsonb,
  email_sent BOOLEAN DEFAULT false,
  email_sent_at TIMESTAMPTZ,
  order_placed BOOLEAN DEFAULT false,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  recovered_at TIMESTAMPTZ,
  last_activity TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for quick lookup
CREATE INDEX IF NOT EXISTS idx_abandoned_carts_session ON abandoned_carts(session_id);
CREATE INDEX IF NOT EXISTS idx_abandoned_carts_email ON abandoned_carts(customer_email);
CREATE INDEX IF NOT EXISTS idx_abandoned_carts_pending ON abandoned_carts(email_sent, order_placed, last_activity);

-- Enable RLS
ALTER TABLE abandoned_carts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public insert abandoned carts" ON abandoned_carts;
CREATE POLICY "Public insert abandoned carts" ON abandoned_carts FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Public update abandoned carts" ON abandoned_carts;
CREATE POLICY "Public update abandoned carts" ON abandoned_carts FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Admin read abandoned carts" ON abandoned_carts;
CREATE POLICY "Admin read abandoned carts" ON abandoned_carts FOR SELECT USING (auth.role() = 'authenticated');
REVOKE SELECT ON abandoned_carts FROM anon;

DROP POLICY IF EXISTS "Admin delete abandoned carts" ON abandoned_carts;
CREATE POLICY "Admin delete abandoned carts" ON abandoned_carts FOR DELETE USING (auth.role() = 'authenticated');

-- Updated At Trigger for abandoned_carts
DROP TRIGGER IF EXISTS update_abandoned_carts_updated_at ON abandoned_carts;
CREATE TRIGGER update_abandoned_carts_updated_at
  BEFORE UPDATE ON abandoned_carts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Database trigger to automatically link a newly placed order to any active abandoned cart with a matching phone number
CREATE OR REPLACE FUNCTION link_order_to_abandoned_cart()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone TEXT;
BEGIN
  BEGIN
    -- Extract digits from customer phone to perform clean comparison
    IF NEW.customer_phone IS NOT NULL THEN
      v_phone := regexp_replace(NEW.customer_phone, '\D', '', 'g');
    END IF;

    -- Match any unrecovered abandoned cart for the customer and mark as recovered/ordered
    IF v_phone IS NOT NULL AND v_phone <> '' THEN
      UPDATE abandoned_carts
      SET order_placed = true,
          order_id = NEW.id,
          recovered_at = NOW(),
          updated_at = NOW()
      WHERE order_placed = false
        AND (
          (customer_phone IS NOT NULL AND regexp_replace(customer_phone, '\D', '', 'g') = v_phone)
          OR
          (customer_phone = NEW.customer_phone)
        );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Auxiliary marketing trigger must NEVER fail or rollback a customer order
    RAISE WARNING 'link_order_to_abandoned_cart ignored exception: %', SQLERRM;
  END;
  
  RETURN NEW;
END;
$$;

GRANT EXECUTE ON FUNCTION link_order_to_abandoned_cart() TO anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trigger_link_order_to_abandoned_cart ON orders;
CREATE TRIGGER trigger_link_order_to_abandoned_cart
  AFTER INSERT ON orders
  FOR EACH ROW
  EXECUTE FUNCTION link_order_to_abandoned_cart();

-- ============================================================
-- FAILED ORDER ATTEMPTS (Admin visibility & customer recovery)
-- ============================================================
CREATE TABLE IF NOT EXISTS failed_order_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT,
  customer_phone TEXT,
  customer_email TEXT,
  cart_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(10,2) DEFAULT 0,
  total NUMERIC(10,2) DEFAULT 0,
  shipping_cost NUMERIC(10,2) DEFAULT 0,
  shipping_method_name TEXT,
  shipping_address JSONB,
  payment_method_name TEXT,
  error_code TEXT,
  error_message TEXT,
  user_agent TEXT,
  idempotency_key TEXT,
  recovered_order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  recovered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_failed_order_attempts_created_at 
  ON failed_order_attempts(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_failed_order_attempts_phone 
  ON failed_order_attempts(customer_phone);

CREATE INDEX IF NOT EXISTS idx_failed_order_attempts_idempotency 
  ON failed_order_attempts(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE failed_order_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin all failed_order_attempts" ON failed_order_attempts;
CREATE POLICY "Admin all failed_order_attempts" ON failed_order_attempts
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public insert failed_order_attempts" ON failed_order_attempts;
CREATE POLICY "Public insert failed_order_attempts" ON failed_order_attempts
  FOR INSERT TO anon, authenticated
  WITH CHECK (true);

GRANT ALL ON failed_order_attempts TO service_role;
GRANT INSERT ON failed_order_attempts TO anon, authenticated;
GRANT SELECT ON failed_order_attempts TO authenticated;


-- Schedule Abandoned Carts Daily Cleanup Cron (30-day retention)
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.unschedule('purge-abandoned-carts-30-days')
FROM cron.job
WHERE jobname = 'purge-abandoned-carts-30-days';

SELECT cron.schedule(
  'purge-abandoned-carts-30-days',
  '30 3 * * *',
  $$ DELETE FROM public.abandoned_carts WHERE last_activity < NOW() - INTERVAL '30 days' AND order_placed = false; $$
);

-- ============================================================
-- REALTIME SUBSCRIPTIONS
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE orders;
EXCEPTION WHEN OTHERS THEN NULL; END $$;


-- ============================================================
-- PRODUCT CATEGORIES (MULTI-CATEGORY JUNCTION)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.product_categories (
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  position INTEGER,  -- per-category manual order (SSOT for /shop + category reorder); independent per category, decoupled from global products.sort_order
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (product_id, category_id)
);

-- Older DBs created before the position column: add it idempotently.
ALTER TABLE public.product_categories ADD COLUMN IF NOT EXISTS position INTEGER;

-- Enable RLS on product_categories
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

-- SELECT and write policies for product_categories
DROP POLICY IF EXISTS "Allow public read access to product_categories" ON public.product_categories;
CREATE POLICY "Allow public read access to product_categories"
  ON public.product_categories FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Allow authenticated admin full write access to product_categories" ON public.product_categories;
CREATE POLICY "Allow authenticated admin full write access to product_categories"
  ON public.product_categories FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.product_categories;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- Atomic per-category reorder RPC (RULE D15). Rewrites product_categories.position
-- = array index + 1 for the given category in ONE transaction. The /shop + category
-- manual order SSOT. Decoupled from the global products.sort_order and from home
-- customizer section ordering.
CREATE OR REPLACE FUNCTION public.reorder_category_products(
  p_category_id UUID,
  p_product_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Ensure a join row exists for every product in the ordered list that is
  -- linked to this category (already joined OR via legacy products.category_id),
  -- so products without a product_categories row still get their manual order.
  INSERT INTO public.product_categories (product_id, category_id)
  SELECT pid, p_category_id
  FROM unnest(p_product_ids) AS pid
  WHERE EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = pid AND p.category_id = p_category_id
  )
  ON CONFLICT (product_id, category_id) DO NOTHING;

  UPDATE public.product_categories pc
  SET position = idx.ord
  FROM (
    SELECT unnest(p_product_ids) AS product_id,
           generate_subscripts(p_product_ids, 1) AS ord
  ) idx
  WHERE pc.category_id = p_category_id
    AND pc.product_id = idx.product_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.reorder_category_products(UUID, UUID[]) TO authenticated, service_role;


-- Index for soft delete Recycle Bin checks
CREATE INDEX IF NOT EXISTS idx_products_deleted_at ON products (deleted_at);
CREATE INDEX IF NOT EXISTS idx_categories_deleted_at ON categories (deleted_at);
CREATE INDEX IF NOT EXISTS idx_reviews_deleted_at ON reviews (deleted_at);
CREATE INDEX IF NOT EXISTS idx_orders_deleted_at ON orders (deleted_at);
CREATE INDEX IF NOT EXISTS idx_customers_deleted_at ON customers (deleted_at);
CREATE INDEX IF NOT EXISTS idx_media_library_deleted_at ON media_library (deleted_at);
CREATE INDEX IF NOT EXISTS idx_media_library_sort_order ON media_library (sort_order);
CREATE INDEX IF NOT EXISTS idx_whatsapp_subscribers_deleted_at ON whatsapp_subscribers (deleted_at);
CREATE INDEX IF NOT EXISTS idx_email_subscribers_deleted_at ON email_subscribers (deleted_at);
CREATE INDEX IF NOT EXISTS idx_size_guides_deleted_at ON size_guides (deleted_at);
CREATE INDEX IF NOT EXISTS idx_variant_presets_deleted_at ON variant_presets (deleted_at);

-- Schedule Recycle Bin Daily Cleanup Cron
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.unschedule('purge-deleted-products-30-days')
FROM cron.job
WHERE jobname = 'purge-deleted-products-30-days';

SELECT cron.schedule(
  'purge-deleted-products-30-days',
  '0 0 * * *', -- every day at midnight
  $$ DELETE FROM public.products WHERE deleted_at < NOW() - INTERVAL '1 month' $$
);

-- ============================================================
-- DATABASE WEBHOOKS (REVALIDATION TRIGGERS)
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE SCHEMA IF NOT EXISTS supabase_functions;

-- Create the trigger function in supabase_functions schema to match Dashboard UI expectations
CREATE OR REPLACE FUNCTION supabase_functions.http_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  url text := TG_ARGV[0];
  method text := TG_ARGV[1];
  headers_str text := TG_ARGV[2];
  params_str text := TG_ARGV[3];
  timeout_str text := TG_ARGV[4];
  
  headers jsonb;
  params jsonb;
  payload jsonb;
  timeout_ms integer;
  resolved_store_url text;
BEGIN
  -- Parse headers and params as jsonb
  BEGIN
    headers := headers_str::jsonb;
  EXCEPTION WHEN OTHERS THEN
    headers := '{}'::jsonb;
  END;

  BEGIN
    params := params_str::jsonb;
  EXCEPTION WHEN OTHERS THEN
    params := '{}'::jsonb;
  END;

  timeout_ms := COALESCE(timeout_str::integer, 5000);

  -- Dynamically resolve domain from store_settings
  BEGIN
    SELECT store_url INTO resolved_store_url FROM public.store_settings LIMIT 1;
    IF resolved_store_url IS NOT NULL AND resolved_store_url <> '' THEN
      resolved_store_url := rtrim(resolved_store_url, '/');
      
      -- Ensure it starts with http:// or https://
      IF NOT (resolved_store_url LIKE 'http://%' OR resolved_store_url LIKE 'https://%') THEN
        resolved_store_url := 'https://' || resolved_store_url;
      END IF;

      -- Replace any template/placeholder URLs with the user-configured domain name
      -- These patterns cover any store clone that may have been seeded with a default domain
      IF url LIKE 'https://domain.com%' THEN
        url := replace(url, 'https://domain.com', resolved_store_url);
      ELSIF url LIKE 'http://localhost%' THEN
        url := replace(url, substring(url from 'http://localhost:[0-9]*'), resolved_store_url);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Table or columns might not exist yet during initial migrations setup, fallback silently
  END;

  -- Build payload structure matching Supabase webhook event schema
  IF TG_OP = 'INSERT' THEN
    payload := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', to_jsonb(NEW),
      'old_record', NULL
    );
  ELSIF TG_OP = 'UPDATE' THEN
    payload := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', to_jsonb(NEW),
      'old_record', to_jsonb(OLD)
    );
  ELSIF TG_OP = 'DELETE' THEN
    payload := jsonb_build_object(
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA,
      'record', NULL,
      'old_record', to_jsonb(OLD)
    );
  END IF;

  -- Asynchronously enqueue HTTP request via pg_net
  PERFORM net.http_post(
    url := url,
    body := payload,
    headers := headers,
    timeout_milliseconds := timeout_ms
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

-- ============================================================
-- REVALIDATION TRIGGERS (Cache Invalidation via Webhook)
-- ⚠️  PER-PROJECT: Replace domain.com + YOUR_REVALIDATE_SECRET
--     with each store's actual domain and REVALIDATE_SECRET.
--     Run scripts/setup-triggers.mjs for automated setup.
-- ============================================================

-- 1. products
DROP TRIGGER IF EXISTS "revalidate-products" ON public.products;
CREATE TRIGGER "revalidate-products"
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"products"}', '5000');

-- 2. categories
DROP TRIGGER IF EXISTS "revalidate-categories" ON public.categories;
CREATE TRIGGER "revalidate-categories"
  AFTER INSERT OR UPDATE OR DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"categories"}', '5000');

-- 3. reviews
DROP TRIGGER IF EXISTS "revalidate-reviews" ON public.reviews;
CREATE TRIGGER "revalidate-reviews"
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"reviews"}', '5000');

-- 4. homepage_sections
DROP TRIGGER IF EXISTS "revalidate-homepage" ON public.homepage_sections;
CREATE TRIGGER "revalidate-homepage"
  AFTER INSERT OR UPDATE OR DELETE ON public.homepage_sections
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"homepage_sections"}', '5000');

-- 5. store_settings
DROP TRIGGER IF EXISTS "revalidate-settings" ON public.store_settings;
CREATE TRIGGER "revalidate-settings"
  AFTER INSERT OR UPDATE OR DELETE ON public.store_settings
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"store_settings"}', '5000');

-- 6. product_variants
DROP TRIGGER IF EXISTS "revalidate-product_variants" ON public.product_variants;
CREATE TRIGGER "revalidate-product_variants"
  AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"product_variants"}', '5000');

-- 7. product_images
DROP TRIGGER IF EXISTS "revalidate-product_images" ON public.product_images;
CREATE TRIGGER "revalidate-product_images"
  AFTER INSERT OR UPDATE OR DELETE ON public.product_images
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"product_images"}', '5000');

-- 8. product_modifiers
DROP TRIGGER IF EXISTS "revalidate-product_modifiers" ON public.product_modifiers;
CREATE TRIGGER "revalidate-product_modifiers"
  AFTER INSERT OR UPDATE OR DELETE ON public.product_modifiers
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"product_modifiers"}', '5000');

-- 9. badges
DROP TRIGGER IF EXISTS "revalidate-badges" ON public.badges;
CREATE TRIGGER "revalidate-badges"
  AFTER INSERT OR UPDATE OR DELETE ON public.badges
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"badges"}', '5000');

-- 10. social_proof
DROP TRIGGER IF EXISTS "revalidate-social_proof" ON public.social_proof;
CREATE TRIGGER "revalidate-social_proof"
  AFTER INSERT OR UPDATE OR DELETE ON public.social_proof
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"social_proof"}', '5000');

-- 11. social_proof_products
DROP TRIGGER IF EXISTS "revalidate-social_proof_products" ON public.social_proof_products;
CREATE TRIGGER "revalidate-social_proof_products"
  AFTER INSERT OR UPDATE OR DELETE ON public.social_proof_products
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"social_proof_products"}', '5000');

-- 12. size_guides
DROP TRIGGER IF EXISTS "revalidate-size_guides" ON public.size_guides;
CREATE TRIGGER "revalidate-size_guides"
  AFTER INSERT OR UPDATE OR DELETE ON public.size_guides
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"size_guides"}', '5000');

-- 13. coupons
DROP TRIGGER IF EXISTS "revalidate-coupons" ON public.coupons;
CREATE TRIGGER "revalidate-coupons"
  AFTER INSERT OR UPDATE OR DELETE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"coupons"}', '5000');

-- 14. seo_meta
DROP TRIGGER IF EXISTS "revalidate-seo_meta" ON public.seo_meta;
CREATE TRIGGER "revalidate-seo_meta"
  AFTER INSERT OR UPDATE OR DELETE ON public.seo_meta
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"seo_meta"}', '5000');

-- 15. ai_settings
DROP TRIGGER IF EXISTS "revalidate-ai_settings" ON public.ai_settings;
CREATE TRIGGER "revalidate-ai_settings"
  AFTER INSERT OR UPDATE OR DELETE ON public.ai_settings
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"ai_settings"}', '5000');

-- 16. variant_presets
DROP TRIGGER IF EXISTS "revalidate-variant_presets" ON public.variant_presets;
CREATE TRIGGER "revalidate-variant_presets"
  AFTER INSERT OR UPDATE OR DELETE ON public.variant_presets
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"variant_presets"}', '5000');

-- 17. meta_category_mapping
DROP TRIGGER IF EXISTS "revalidate-meta_category_mapping" ON public.meta_category_mapping;
CREATE TRIGGER "revalidate-meta_category_mapping"
  AFTER INSERT OR UPDATE OR DELETE ON public.meta_category_mapping
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"meta_category_mapping"}', '5000');

-- 18. shipping_methods
DROP TRIGGER IF EXISTS "revalidate-shipping_methods" ON public.shipping_methods;
CREATE TRIGGER "revalidate-shipping_methods"
  AFTER INSERT OR UPDATE OR DELETE ON public.shipping_methods
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"shipping_methods"}', '5000');

-- 19. payment_methods
DROP TRIGGER IF EXISTS "revalidate-payment_methods" ON public.payment_methods;
CREATE TRIGGER "revalidate-payment_methods"
  AFTER INSERT OR UPDATE OR DELETE ON public.payment_methods
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"payment_methods"}', '5000');

-- 20. collections
DROP TRIGGER IF EXISTS "revalidate-collections" ON public.collections;
CREATE TRIGGER "revalidate-collections"
  AFTER INSERT OR UPDATE OR DELETE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"collections"}', '5000');

-- 21. collection_categories
DROP TRIGGER IF EXISTS "revalidate-collection_categories" ON public.collection_categories;
CREATE TRIGGER "revalidate-collection_categories"
  AFTER INSERT OR UPDATE OR DELETE ON public.collection_categories
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"collection_categories"}', '5000');

-- 22. product_categories (per-category manual order position changes → purge shop/category cache)
DROP TRIGGER IF EXISTS "revalidate-product_categories" ON public.product_categories;
CREATE TRIGGER "revalidate-product_categories"
  AFTER INSERT OR UPDATE OR DELETE ON public.product_categories
  FOR EACH ROW EXECUTE FUNCTION supabase_functions.http_request(
    'https://domain.com/api/revalidate', 'POST',
    '{"Content-Type":"application/json","x-revalidate-secret":"YOUR_REVALIDATE_SECRET"}',
    '{"type":"CHANGE","table":"product_categories"}', '5000');

GRANT SELECT, INSERT, UPDATE, DELETE ON collections TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON collection_categories TO anon, authenticated, service_role;

-- ============================================================================
-- CONTACT MESSAGES (storefront "Contact Us" persistence) — added Pass 6/DB
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  subject     TEXT,
  message     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new',   -- new | read | archived
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_contact_messages_created_at ON public.contact_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_messages_status     ON public.contact_messages (status);
CREATE INDEX IF NOT EXISTS idx_contact_messages_deleted_at ON public.contact_messages (deleted_at);
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public insert contact_messages" ON public.contact_messages;
DROP POLICY IF EXISTS "no public insert contact_messages" ON public.contact_messages;
CREATE POLICY "no public insert contact_messages" ON public.contact_messages FOR INSERT TO anon, authenticated WITH CHECK (false);
-- reads/updates/inserts admin/server-only via service role (no public SELECT or INSERT)
REVOKE INSERT ON public.contact_messages FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_messages TO service_role;

-- ============================================================================
-- PAGE VIEWS — first-party traffic analytics (real data, self-cleaning)
-- Logged via /api/track; aggregated by get_traffic_stats; 90-day pg_cron purge.
-- ============================================================================
CREATE TABLE IF NOT EXISTS page_views (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  path       TEXT NOT NULL,
  country    TEXT,
  city       TEXT,
  visitor_id TEXT,
  referrer   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_page_views_created_at ON page_views (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_views_country    ON page_views (country);
CREATE INDEX IF NOT EXISTS idx_page_views_visitor_id ON page_views (visitor_id);
ALTER TABLE page_views ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public insert page_views" ON page_views;
DROP POLICY IF EXISTS "no public insert page_views" ON public.page_views;
CREATE POLICY "no public insert page_views" ON public.page_views FOR INSERT TO anon, authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "Admin all page_views" ON page_views;
CREATE POLICY "Admin all page_views" ON page_views FOR ALL USING (auth.role() = 'authenticated');
REVOKE INSERT ON page_views FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON page_views TO service_role;

CREATE OR REPLACE FUNCTION get_traffic_stats(p_start TIMESTAMPTZ, p_end TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'totalPageviews', (SELECT count(*) FROM page_views WHERE created_at >= p_start AND created_at <= p_end),
    'totalVisitors', (SELECT count(DISTINCT visitor_id) FROM page_views WHERE created_at >= p_start AND created_at <= p_end),
    'countries', COALESCE((
      SELECT jsonb_agg(row_to_json(c)) FROM (
        SELECT country AS code, count(DISTINCT visitor_id) AS visitors, count(*) AS pageviews
        FROM page_views
        WHERE created_at >= p_start AND created_at <= p_end AND country IS NOT NULL AND country <> ''
        GROUP BY country ORDER BY visitors DESC LIMIT 100
      ) c
    ), '[]'::jsonb),
    'cities', COALESCE((
      SELECT jsonb_agg(row_to_json(c)) FROM (
        SELECT city, country, count(DISTINCT visitor_id) AS visitors
        FROM page_views
        WHERE created_at >= p_start AND created_at <= p_end AND city IS NOT NULL AND city <> ''
        GROUP BY city, country ORDER BY visitors DESC LIMIT 100
      ) c
    ), '[]'::jsonb)
  );
$$;
GRANT EXECUTE ON FUNCTION get_traffic_stats(TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.unschedule('purge-page-views-90-days') FROM cron.job WHERE jobname = 'purge-page-views-90-days';
SELECT cron.schedule('purge-page-views-90-days', '0 3 * * *',
  $$ DELETE FROM public.page_views WHERE created_at < NOW() - INTERVAL '90 days' $$);

-- ============================================================================
-- PERFORMANCE INDEXES (hot query paths) — added Pass 8
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_product_categories_category ON public.product_categories (category_id);
CREATE INDEX IF NOT EXISTS idx_product_categories_category_position ON public.product_categories (category_id, position);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_coupon_id ON public.orders (coupon_id) WHERE coupon_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_discount_code ON public.orders (discount_code) WHERE discount_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_active ON public.products (is_active) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_products_featured ON public.products (is_featured) WHERE is_featured = true AND deleted_at IS NULL;

-- Guarantee premium_themes_enabled column exists even if store_settings was created earlier
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS premium_themes_enabled BOOLEAN DEFAULT false;

-- ============================================================================
-- store_settings_public — secret-free view for anon/storefront reads (Pass 6)
-- fetchSettings() reads THIS view; secrets stay server-only. Recreate this
-- block whenever a new store_settings column is added.
-- ============================================================================
DO $$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'store_settings'
    AND column_name NOT IN ('smtp_app_password','postex_api_token','content_keys','vision_keys','ai_model_credentials','resend_api_key');
  EXECUTE format('CREATE OR REPLACE VIEW public.store_settings_public AS SELECT %s FROM public.store_settings', cols);
END $$;
GRANT SELECT ON public.store_settings_public TO anon, authenticated, service_role;

-- After a fresh clone is deployed with the current app code, harden secrets:
--   REVOKE SELECT (smtp_app_password, postex_api_token, content_keys, vision_keys, ai_model_credentials)
--     ON public.store_settings FROM anon, authenticated;
-- (see supabase/migrations/20260926180000_REVIEW_revoke_secret_columns_POST_DEPLOY.sql)

-- ============================================================
-- INVENTORY STOCK ADJUSTMENT RPCs (migration 20261007140000)
-- Server-only. Granté to service_role. Revoked from anon/authenticated.
-- Called from lib/services/inventory/stock-sync.ts on cancel/edit/trash.
-- RULES: D1, D13, D15, SSOT1
-- ============================================================

-- Shared Stock Pools (migration 20270101000000): pool-aware stock functions
CREATE OR REPLACE FUNCTION recompute_product_stock(p_product_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total INTEGER := 0;
BEGIN
  SELECT COALESCE(SUM(amount), 0)::INTEGER INTO v_total
  FROM (
    SELECT DISTINCT ON (COALESCE(pv.stock_pool_id::TEXT, pv.id::TEXT))
      CASE
        WHEN pv.stock_pool_id IS NOT NULL THEN GREATEST(0, COALESCE(pool.stock, pv.stock, 0))
        ELSE GREATEST(0, COALESCE(pv.stock, 0))
      END AS amount
    FROM product_variants pv
    LEFT JOIN variant_stock_pools pool ON pool.id = pv.stock_pool_id
    WHERE pv.product_id = p_product_id
      AND pv.active = true
  ) t;

  UPDATE products
     SET stock = v_total,
         updated_at = NOW()
   WHERE id = p_product_id;

  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION apply_variant_stock_delta(
  p_product_id UUID,
  p_variant_id UUID DEFAULT NULL,
  p_delta INTEGER DEFAULT 0
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_variant RECORD;
  v_pool_stock INTEGER;
  v_variant_stock INTEGER;
  v_product_stock INTEGER;
BEGIN
  IF p_product_id IS NULL OR COALESCE(p_delta, 0) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_arguments');
  END IF;

  IF p_variant_id IS NOT NULL THEN
    SELECT id, product_id, stock_pool_id, stock
      INTO v_variant
      FROM product_variants
     WHERE id = p_variant_id
       AND product_id = p_product_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'variant_not_found');
    END IF;

    IF v_variant.stock_pool_id IS NOT NULL THEN
      UPDATE variant_stock_pools
         SET stock = GREATEST(0, stock + p_delta),
             updated_at = NOW()
       WHERE id = v_variant.stock_pool_id
       RETURNING stock INTO v_pool_stock;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'stock_pool_not_found');
      END IF;

      UPDATE product_variants
         SET stock = v_pool_stock,
             updated_at = NOW()
       WHERE stock_pool_id = v_variant.stock_pool_id;

      v_variant_stock := v_pool_stock;
    ELSE
      UPDATE product_variants
         SET stock = GREATEST(0, stock + p_delta),
             updated_at = NOW()
       WHERE id = p_variant_id
       RETURNING stock INTO v_variant_stock;
    END IF;

    v_product_stock := recompute_product_stock(p_product_id);

    RETURN jsonb_build_object(
      'ok', true,
      'product_id', p_product_id,
      'variant_id', p_variant_id,
      'stock', v_variant_stock,
      'product_stock', v_product_stock,
      'stock_pool_id', v_variant.stock_pool_id
    );
  END IF;

  UPDATE products
     SET stock = GREATEST(0, stock + p_delta),
         updated_at = NOW()
   WHERE id = p_product_id
     AND is_service = false
   RETURNING stock INTO v_product_stock;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'product_not_found');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'product_id', p_product_id,
    'stock', v_product_stock,
    'product_stock', v_product_stock
  );
END;
$$;

CREATE OR REPLACE FUNCTION apply_variant_stock_set(
  p_variant_id UUID,
  p_stock INTEGER
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_variant RECORD;
  v_stock INTEGER := GREATEST(0, COALESCE(p_stock, 0));
  v_product_stock INTEGER;
BEGIN
  SELECT id, product_id, stock_pool_id
    INTO v_variant
    FROM product_variants
   WHERE id = p_variant_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'variant_not_found');
  END IF;

  IF v_variant.stock_pool_id IS NOT NULL THEN
    UPDATE variant_stock_pools
       SET stock = v_stock,
           updated_at = NOW()
     WHERE id = v_variant.stock_pool_id;

    UPDATE product_variants
       SET stock = v_stock,
           updated_at = NOW()
     WHERE stock_pool_id = v_variant.stock_pool_id;
  ELSE
    UPDATE product_variants
       SET stock = v_stock,
           updated_at = NOW()
     WHERE id = p_variant_id;
  END IF;

  v_product_stock := recompute_product_stock(v_variant.product_id);

  RETURN jsonb_build_object(
    'ok', true,
    'product_id', v_variant.product_id,
    'variant_id', p_variant_id,
    'stock', v_stock,
    'product_stock', v_product_stock,
    'stock_pool_id', v_variant.stock_pool_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION adjust_item_stock(
  p_product_id  UUID,
  p_variant_id  UUID,
  p_delta       INTEGER
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pool_id UUID;
  v_pool_stock INTEGER;
BEGIN
  IF p_variant_id IS NOT NULL THEN
    SELECT stock_pool_id INTO v_pool_id
      FROM product_variants
     WHERE id = p_variant_id
       AND product_id = p_product_id
     FOR UPDATE;

    IF v_pool_id IS NOT NULL THEN
      UPDATE variant_stock_pools
         SET stock = GREATEST(0, stock + p_delta),
             updated_at = NOW()
       WHERE id = v_pool_id
       RETURNING stock INTO v_pool_stock;

      UPDATE product_variants
         SET stock = v_pool_stock,
             updated_at = NOW()
       WHERE stock_pool_id = v_pool_id;
    ELSE
      UPDATE product_variants
         SET stock = GREATEST(0, stock + p_delta),
             updated_at = NOW()
       WHERE id = p_variant_id
         AND product_id = p_product_id;
    END IF;

    PERFORM recompute_product_stock(p_product_id);
  ELSE
    UPDATE products
       SET stock = GREATEST(0, stock + p_delta),
           updated_at = NOW()
     WHERE id = p_product_id
       AND is_service = false;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION recompute_product_stock(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION recompute_product_stock(UUID) TO service_role;
REVOKE ALL ON FUNCTION apply_variant_stock_delta(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION apply_variant_stock_delta(UUID, UUID, INTEGER) TO service_role;
REVOKE ALL ON FUNCTION apply_variant_stock_set(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION apply_variant_stock_set(UUID, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION restore_stock_on_cancel(
  p_order_id UUID,
  p_items    JSONB
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_item       JSONB;
  v_product_id UUID;
  v_variant_id UUID;
  v_qty        INTEGER;
  v_count      INTEGER := 0;
BEGIN
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := COALESCE((v_item->>'product_id')::UUID, (v_item->'product'->>'id')::UUID);
    v_variant_id := COALESCE((v_item->>'variant_id')::UUID, (v_item->'selected_variant'->>'id')::UUID);
    v_qty        := COALESCE((v_item->>'quantity')::INTEGER, 1);
    IF v_product_id IS NOT NULL AND v_qty > 0 THEN
      PERFORM adjust_item_stock(v_product_id, v_variant_id, v_qty);
      v_count := v_count + 1;
    END IF;
  END LOOP;
  UPDATE orders
    SET status_logs = COALESCE(status_logs, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'id',         gen_random_uuid()::text,
        'type',       'status_change',
        'message',    'Inventory restored — all items returned to stock',
        'status',     'cancelled',
        'created_at', NOW()::text
      )
    ),
    updated_at = NOW()
  WHERE id = p_order_id;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION adjust_stock_on_order_edit(
  p_order_id  UUID,
  p_old_items JSONB,
  p_new_items JSONB
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_item       JSONB;
  v_product_id UUID;
  v_variant_id UUID;
  v_old_qty    INTEGER;
  v_new_qty    INTEGER;
  v_delta      INTEGER;
  v_count      INTEGER := 0;
  v_changes    TEXT    := '';
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _inv_old (product_id UUID, variant_id UUID, qty INTEGER) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _inv_new (product_id UUID, variant_id UUID, qty INTEGER) ON COMMIT DROP;
  TRUNCATE _inv_old; TRUNCATE _inv_new;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_old_items) LOOP
    v_product_id := COALESCE((v_item->>'product_id')::UUID, (v_item->'product'->>'id')::UUID);
    v_variant_id := COALESCE((v_item->>'variant_id')::UUID, (v_item->'selected_variant'->>'id')::UUID);
    v_old_qty    := COALESCE((v_item->>'quantity')::INTEGER, 1);
    IF v_product_id IS NOT NULL THEN
      INSERT INTO _inv_old(product_id, variant_id, qty) VALUES(v_product_id, v_variant_id, v_old_qty) ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_new_items) LOOP
    v_product_id := COALESCE((v_item->>'product_id')::UUID, (v_item->'product'->>'id')::UUID);
    v_variant_id := COALESCE((v_item->>'variant_id')::UUID, (v_item->'selected_variant'->>'id')::UUID);
    v_new_qty    := COALESCE((v_item->>'quantity')::INTEGER, 1);
    IF v_product_id IS NOT NULL THEN
      INSERT INTO _inv_new(product_id, variant_id, qty) VALUES(v_product_id, v_variant_id, v_new_qty) ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  FOR v_product_id, v_variant_id, v_old_qty IN
    SELECT o.product_id, o.variant_id, o.qty FROM _inv_old o
    WHERE NOT EXISTS (SELECT 1 FROM _inv_new n WHERE n.product_id = o.product_id AND (n.variant_id IS NOT DISTINCT FROM o.variant_id))
  LOOP
    PERFORM adjust_item_stock(v_product_id, v_variant_id, v_old_qty);
    v_count := v_count + 1;
  END LOOP;

  FOR v_product_id, v_variant_id, v_new_qty IN
    SELECT n.product_id, n.variant_id, n.qty FROM _inv_new n
    WHERE NOT EXISTS (SELECT 1 FROM _inv_old o WHERE o.product_id = n.product_id AND (o.variant_id IS NOT DISTINCT FROM n.variant_id))
  LOOP
    PERFORM adjust_item_stock(v_product_id, v_variant_id, -v_new_qty);
    v_count := v_count + 1;
  END LOOP;

  FOR v_product_id, v_variant_id, v_old_qty, v_new_qty IN
    SELECT o.product_id, o.variant_id, o.qty, n.qty FROM _inv_old o
    JOIN _inv_new n ON n.product_id = o.product_id AND (n.variant_id IS NOT DISTINCT FROM o.variant_id)
    WHERE o.qty <> n.qty
  LOOP
    v_delta := v_old_qty - v_new_qty;
    PERFORM adjust_item_stock(v_product_id, v_variant_id, v_delta);
    v_count := v_count + 1;
  END LOOP;

  IF v_count > 0 THEN
    UPDATE orders
      SET status_logs = COALESCE(status_logs, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object('id', gen_random_uuid()::text, 'type', 'status_change',
          'message', 'Inventory adjusted after order edit', 'created_at', NOW()::text)
      ), updated_at = NOW()
    WHERE id = p_order_id;
  END IF;
  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION adjust_item_stock(UUID, UUID, INTEGER)         TO service_role;
GRANT EXECUTE ON FUNCTION restore_stock_on_cancel(UUID, JSONB)           TO service_role;
GRANT EXECUTE ON FUNCTION adjust_stock_on_order_edit(UUID, JSONB, JSONB) TO service_role;
REVOKE EXECUTE ON FUNCTION adjust_item_stock(UUID, UUID, INTEGER)         FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION restore_stock_on_cancel(UUID, JSONB)           FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION adjust_stock_on_order_edit(UUID, JSONB, JSONB) FROM anon, authenticated;

-- ============================================================================
-- 2026-10-22 — SECURITY LOCK: public PII / secrets / admin escalation
-- Mirrors supabase/migrations/20261022000000_security_lock_public_pii.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.admin_users (
  email      TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_users FROM anon, authenticated;
GRANT ALL ON public.admin_users TO service_role;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
    OR EXISTS (
      SELECT 1
      FROM public.admin_users a
      WHERE lower(a.email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Public select orders" ON public.orders;
DROP POLICY IF EXISTS "Public insert orders" ON public.orders;
REVOKE SELECT, INSERT ON public.orders FROM anon;

DROP POLICY IF EXISTS "Public insert order_items" ON public.order_items;
REVOKE INSERT ON public.order_items FROM anon;
DROP POLICY IF EXISTS "Public insert order_addresses" ON public.order_addresses;
REVOKE INSERT ON public.order_addresses FROM anon;

REVOKE SELECT ON public.reviews FROM anon;
GRANT SELECT (
  id, product_id, customer_name, rating, comment, approved, hidden,
  is_manual, is_verified_purchase, screenshot_url, images, store_reply,
  is_featured, sort_order, helpful_count, deleted_at, created_at
) ON public.reviews TO anon;

REVOKE SELECT ON public.store_settings FROM anon;
REVOKE SELECT (smtp_app_password, postex_api_token, content_keys, vision_keys,
               ai_model_credentials, resend_api_key) ON public.store_settings FROM anon, authenticated;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname, cmd
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname <> 'Authenticated read schema_version'
      AND (
        coalesce(qual, '') LIKE '%auth.role()%authenticated%'
        OR coalesce(with_check, '') LIKE '%auth.role()%authenticated%'
      )
  LOOP
    IF r.cmd = 'INSERT' THEN
      EXECUTE format(
        'ALTER POLICY %I ON public.%I WITH CHECK (public.is_admin())',
        r.policyname, r.tablename
      );
    ELSIF r.cmd IN ('SELECT', 'DELETE') THEN
      EXECUTE format('ALTER POLICY %I ON public.%I USING (public.is_admin())', r.policyname, r.tablename);
    ELSE
      EXECUTE format('ALTER POLICY %I ON public.%I USING (public.is_admin()) WITH CHECK (public.is_admin())', r.policyname, r.tablename);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 2026-10-23 — STOCK DEDUCTION ON ORDER CREATION (opt-in, idempotent)
-- Mirrors supabase/migrations/20261023000000_stock_deduction_on_order_creation.sql
-- Enable per store with AUTO_DEDUCT_STOCK=true (default OFF = manual stock).
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stock_deducted_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.deduct_stock_for_order(p_order_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row    RECORD;
  v_count  INTEGER := 0;
  v_marked UUID;
BEGIN
  UPDATE orders
     SET stock_deducted_at = NOW(), updated_at = NOW()
   WHERE id = p_order_id AND stock_deducted_at IS NULL
  RETURNING id INTO v_marked;

  IF v_marked IS NULL THEN RETURN 0; END IF;

  FOR v_row IN
    SELECT product_id, variant_id, SUM(quantity)::INTEGER AS qty
      FROM order_items
     WHERE order_id = p_order_id AND product_id IS NOT NULL AND quantity > 0
     GROUP BY product_id, variant_id
  LOOP
    PERFORM adjust_item_stock(v_row.product_id, v_row.variant_id, -v_row.qty);

    UPDATE products
       SET sales_count = COALESCE(sales_count, 0) + v_row.qty
     WHERE id = v_row.product_id;

    v_count := v_count + 1;
  END LOOP;

  IF v_count > 0 THEN
    UPDATE orders
       SET status_logs = COALESCE(status_logs, '[]'::jsonb) || jsonb_build_array(
             jsonb_build_object('id', gen_random_uuid()::text, 'type', 'status_change',
               'message', 'Inventory deducted for ' || v_count || ' item line(s)',
               'created_at', NOW()::text))
     WHERE id = p_order_id;
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.deduct_stock_for_order(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.deduct_stock_for_order(UUID) TO service_role;
REVOKE EXECUTE ON FUNCTION public.deduct_stock_for_order(UUID) FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.restore_stock_on_cancel(
  p_order_id UUID,
  p_items    JSONB
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item         JSONB;
  v_product_id   UUID;
  v_variant_id   UUID;
  v_qty          INTEGER;
  v_count        INTEGER := 0;
  v_is_deduction BOOLEAN := FALSE;
  v_marked       UUID;
  v_deducted     TIMESTAMPTZ;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) e
     WHERE COALESCE((e->>'quantity')::INTEGER, 1) < 0
  ) INTO v_is_deduction;

  IF v_is_deduction THEN
    UPDATE orders SET stock_deducted_at = NOW(), updated_at = NOW()
     WHERE id = p_order_id AND stock_deducted_at IS NULL
    RETURNING id INTO v_marked;
    IF v_marked IS NULL THEN RETURN 0; END IF;
  ELSE
    SELECT stock_deducted_at INTO v_deducted FROM orders WHERE id = p_order_id;
    IF v_deducted IS NULL THEN RETURN 0; END IF;
    UPDATE orders SET stock_deducted_at = NULL, updated_at = NOW() WHERE id = p_order_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := COALESCE((v_item->>'product_id')::UUID, (v_item->'product'->>'id')::UUID);
    v_variant_id := COALESCE((v_item->>'variant_id')::UUID, (v_item->'selected_variant'->>'id')::UUID);
    v_qty        := COALESCE((v_item->>'quantity')::INTEGER, 1);
    IF v_product_id IS NOT NULL AND v_qty <> 0 THEN
      PERFORM adjust_item_stock(v_product_id, v_variant_id, v_qty);
      v_count := v_count + 1;
    END IF;
  END LOOP;

  UPDATE orders
     SET status_logs = COALESCE(status_logs, '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object('id', gen_random_uuid()::text, 'type', 'status_change',
             'message', CASE WHEN v_is_deduction THEN 'Inventory deducted (order re-opened)'
                             ELSE 'Inventory restored — all items returned to stock' END,
             'status', CASE WHEN v_is_deduction THEN NULL ELSE 'cancelled' END,
             'created_at', NOW()::text)),
         updated_at = NOW()
   WHERE id = p_order_id;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_stock_on_cancel(UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_stock_on_cancel(UUID, JSONB) TO service_role;
REVOKE EXECUTE ON FUNCTION public.restore_stock_on_cancel(UUID, JSONB) FROM anon, authenticated;

-- ============================================================================
-- 2026-10-24 — HARDEN RPC GRANTS + STORAGE POLICIES
-- Mirrors supabase/migrations/20261024000000_harden_rpc_and_storage.sql
-- SECURITY DEFINER RPCs = service_role only (except is_admin + admin-guarded
-- reorder_category_products). Storage writes = admin only; reads stay public.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reorder_category_products(
  p_category_id uuid,
  p_product_ids uuid[]
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.product_categories (product_id, category_id)
  SELECT pid, p_category_id
  FROM unnest(p_product_ids) AS pid
  WHERE EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = pid AND p.category_id = p_category_id
  )
  ON CONFLICT (product_id, category_id) DO NOTHING;

  UPDATE public.product_categories pc
  SET position = idx.ord
  FROM (
    SELECT unnest(p_product_ids) AS product_id,
           generate_subscripts(p_product_ids, 1) AS ord
  ) idx
  WHERE pc.category_id = p_category_id
    AND pc.product_id = idx.product_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.reorder_category_products(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reorder_category_products(uuid, uuid[]) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.reorder_category_products(uuid, uuid[]) FROM anon;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'adjust_item_stock',
        'restore_stock_on_cancel',
        'adjust_stock_on_order_edit',
        'deduct_stock_for_order',
        'get_traffic_stats',
        'increment_ai_usage',
        'recompute_all_review_stats',
        'recompute_product_review_stats',
        'update_product_reviews_stats',
        'link_order_to_abandoned_cart',
        'refresh_all_product_search_vectors',
        'generate_order_number'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Public Insert product-images"  ON storage.objects;
DROP POLICY IF EXISTS "Public Update product-images"  ON storage.objects;
DROP POLICY IF EXISTS "Public Delete product-images"  ON storage.objects;
DROP POLICY IF EXISTS "Public Read product-images"    ON storage.objects;
DROP POLICY IF EXISTS "Public read product images"    ON storage.objects;
DROP POLICY IF EXISTS "Admin upload product images"   ON storage.objects;
DROP POLICY IF EXISTS "Admin update product images"   ON storage.objects;
DROP POLICY IF EXISTS "Admin delete product images"   ON storage.objects;

CREATE POLICY "Public read product images"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'product-images');

CREATE POLICY "Admin upload product images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

CREATE POLICY "Admin update product images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

CREATE POLICY "Admin delete product images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'product-images' AND public.is_admin());

-- ============================================================
-- EMAIL CAMPAIGNS & RECIPIENTS (Bulk Offers Studio)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.email_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  headline TEXT DEFAULT '',
  promo_badge TEXT DEFAULT '',
  coupon_code TEXT DEFAULT '',
  message_body TEXT DEFAULT '',
  cta_label TEXT DEFAULT 'Shop Offer Now',
  cta_url TEXT DEFAULT '',
  product_ids UUID[] DEFAULT ARRAY[]::UUID[],
  audience_sources TEXT[] DEFAULT ARRAY[]::TEXT[],
  audience_filter JSONB DEFAULT '{}'::jsonb,
  provider_mode TEXT DEFAULT 'auto',
  status TEXT DEFAULT 'draft',
  total_count INTEGER DEFAULT 0,
  sent_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  pending_count INTEGER DEFAULT 0,
  last_error TEXT DEFAULT NULL,
  started_at TIMESTAMPTZ DEFAULT NULL,
  completed_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.email_campaign_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.email_campaigns(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT DEFAULT '',
  source_type TEXT DEFAULT 'manual',
  source_ref_id TEXT DEFAULT NULL,
  context_meta JSONB DEFAULT '{}'::jsonb,
  status TEXT DEFAULT 'pending',
  provider_used TEXT DEFAULT NULL,
  message_id TEXT DEFAULT NULL,
  error_message TEXT DEFAULT NULL,
  sent_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (campaign_id, email)
);

CREATE INDEX IF NOT EXISTS idx_email_campaigns_created_at
  ON public.email_campaigns (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_campaign_recipients_campaign_status
  ON public.email_campaign_recipients (campaign_id, status);

CREATE INDEX IF NOT EXISTS idx_email_campaign_recipients_sent_at
  ON public.email_campaign_recipients (sent_at DESC);

ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_campaign_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin all email_campaigns" ON public.email_campaigns;
CREATE POLICY "Admin all email_campaigns"
  ON public.email_campaigns FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin all email_campaign_recipients" ON public.email_campaign_recipients;
CREATE POLICY "Admin all email_campaign_recipients"
  ON public.email_campaign_recipients FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin all failed_order_attempts" ON public.failed_order_attempts;
CREATE POLICY "Admin all failed_order_attempts"
  ON public.failed_order_attempts FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Public insert failed_order_attempts" ON public.failed_order_attempts;
REVOKE INSERT ON public.failed_order_attempts FROM anon, authenticated;

DROP POLICY IF EXISTS "Public read media_library" ON public.media_library;
REVOKE SELECT ON public.media_library FROM anon;

-- ============================================================
-- SEARCH-VECTOR TRIGGERS (moved to end — fresh-clone ordering fix)
-- These reference product_variants / product_categories, so they must run
-- AFTER those tables exist. Idempotent on existing stores.
-- ============================================================
DROP TRIGGER IF EXISTS trigger_variant_search_vector ON public.product_variants;
CREATE TRIGGER trigger_variant_search_vector
AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_variant_change();

DROP TRIGGER IF EXISTS trigger_product_category_search_vector ON public.product_categories;
CREATE TRIGGER trigger_product_category_search_vector
AFTER INSERT OR UPDATE OR DELETE ON public.product_categories
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_category_change();

-- ============================================================
-- STANDARD ROLE GRANTS (fresh-clone parity)
-- A new project does not always inherit Supabase's default privileges when the
-- schema is applied via the Management API — without these, anon/authenticated
-- get `permission denied` (403) on every table and the storefront/admin break.
-- Applied LAST so the SECURITY / RLS REVOKE blocks above keep their meaning;
-- `apply-security-lock.mjs` re-asserts them afterwards (defence in depth).
-- ============================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

-- Re-tighten what the blanket GRANT above would otherwise re-open (mirrors the
-- SECURITY LOCK section of 20261022000000_security_lock_public_pii.sql).
REVOKE SELECT ON public.customers FROM anon;
REVOKE SELECT ON public.abandoned_carts FROM anon;
REVOKE SELECT ON public.media_library FROM anon;
REVOKE SELECT (resend_api_key) ON public.store_settings FROM anon, authenticated;
REVOKE ALL ON public.email_campaigns FROM anon, authenticated;
REVOKE ALL ON public.email_campaign_recipients FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_campaigns TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_campaign_recipients TO authenticated, service_role;
REVOKE INSERT ON public.failed_order_attempts FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.adjust_item_stock(UUID, UUID, INTEGER) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.restore_stock_on_cancel(UUID, JSONB) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.adjust_stock_on_order_edit(UUID, JSONB, JSONB) FROM anon, authenticated;

-- ============================================================
-- POS <-> e-store sync pairing config (server-only)
-- ============================================================
create table if not exists pos_sync_config (
  id              integer primary key check (id = 1),
  pos_sync_url    text,
  pos_sync_secret text,
  estore_secret   text,
  enabled         boolean not null default false,
  updated_at      timestamptz not null default now()
);

insert into public.pos_sync_config (id, enabled)
values (1, false)
on conflict (id) do nothing;

alter table public.pos_sync_config enable row level security;
revoke all on table public.pos_sync_config from public, anon, authenticated;
grant all on table public.pos_sync_config to service_role;

-- 20261228000000_variant_cost_price.sql: per-variant cost price
ALTER TABLE public.product_variants ADD COLUMN IF NOT EXISTS cost numeric;

-- 20261229000000_google_review_config.sql: optional smart Google Review + low-rating WhatsApp support prompt
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS google_review_config JSONB NOT NULL DEFAULT '{}'::jsonb;
DO $$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'store_settings'
    AND column_name NOT IN ('smtp_app_password','postex_api_token','content_keys','vision_keys','ai_model_credentials','resend_api_key');
  EXECUTE format('CREATE OR REPLACE VIEW public.store_settings_public AS SELECT %s FROM public.store_settings', cols);
END $$;
GRANT SELECT ON public.store_settings_public TO anon, authenticated, service_role;

-- 20261229100000_ai_assistant_foundation.sql: AI Shop Salesman opt-in config, sessions, messages & training
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS assistant_config JSONB NOT NULL DEFAULT '{}'::jsonb;
DO $$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'store_settings'
    AND column_name NOT IN ('smtp_app_password','postex_api_token','content_keys','vision_keys','ai_model_credentials','resend_api_key');
  EXECUTE format('CREATE OR REPLACE VIEW public.store_settings_public AS SELECT %s FROM public.store_settings', cols);
END $$;
GRANT SELECT ON public.store_settings_public TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.assistant_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'web',
  page_path TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  handoff_triggered BOOLEAN NOT NULL DEFAULT false,
  converted_order_id UUID,
  add_to_cart_count INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assistant_sessions_visitor ON public.assistant_sessions(visitor_id);
CREATE INDEX IF NOT EXISTS idx_assistant_sessions_updated ON public.assistant_sessions(updated_at DESC);

CREATE TABLE IF NOT EXISTS public.assistant_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.assistant_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  tool_calls JSONB,
  products_shown JSONB,
  feedback TEXT CHECK (feedback IN ('up', 'down')),
  marked_wrong BOOLEAN NOT NULL DEFAULT false,
  wrong_note TEXT,
  provider TEXT,
  model TEXT,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assistant_messages_session ON public.assistant_messages(session_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_assistant_messages_created ON public.assistant_messages(created_at DESC);

CREATE TABLE IF NOT EXISTS public.assistant_training (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('instruction', 'qa', 'synonym', 'test_case')),
  title TEXT NOT NULL DEFAULT '',
  input_text TEXT NOT NULL DEFAULT '',
  output_text TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assistant_training_kind ON public.assistant_training(kind, active, sort_order);

ALTER TABLE public.assistant_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_training ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.assistant_sessions FROM public, anon, authenticated;
REVOKE ALL ON TABLE public.assistant_messages FROM public, anon, authenticated;
REVOKE ALL ON TABLE public.assistant_training FROM public, anon, authenticated;
GRANT ALL ON TABLE public.assistant_sessions TO service_role;
GRANT ALL ON TABLE public.assistant_messages TO service_role;
GRANT ALL ON TABLE public.assistant_training TO service_role;

-- =============================================================================
-- AI ASSISTANT PHASE 0 (PERSISTENT RATE LIMITS) + PHASE 1 (BATCHED POSTGRES SEARCH)
-- Mirrors 20261230150000_ai_assistant_security_and_search.sql
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.assistant_rate_limits (
  bucket TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assistant_rate_limits_reset ON public.assistant_rate_limits (reset_at);
ALTER TABLE public.assistant_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.assistant_rate_limits FROM public, anon, authenticated;
GRANT ALL ON TABLE public.assistant_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_assistant_rate_limit(
  p_bucket TEXT,
  p_max INTEGER,
  p_window_seconds INTEGER
)
RETURNS TABLE (allowed BOOLEAN, remaining INTEGER, retry_after_seconds INTEGER)
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_reset TIMESTAMPTZ := v_now + make_interval(secs => GREATEST(1, p_window_seconds));
  v_count INTEGER;
  v_active_reset TIMESTAMPTZ;
BEGIN
  IF random() < 0.05 THEN
    DELETE FROM public.assistant_rate_limits
    WHERE bucket IN (SELECT bucket FROM public.assistant_rate_limits WHERE reset_at < v_now LIMIT 200);
  END IF;

  INSERT INTO public.assistant_rate_limits (bucket, hit_count, reset_at, updated_at)
  VALUES (p_bucket, 1, v_reset, v_now)
  ON CONFLICT (bucket) DO UPDATE
  SET
    hit_count = CASE WHEN public.assistant_rate_limits.reset_at <= v_now THEN 1 ELSE public.assistant_rate_limits.hit_count + 1 END,
    reset_at = CASE WHEN public.assistant_rate_limits.reset_at <= v_now THEN v_reset ELSE public.assistant_rate_limits.reset_at END,
    updated_at = v_now
  RETURNING public.assistant_rate_limits.hit_count, public.assistant_rate_limits.reset_at
  INTO v_count, v_active_reset;

  IF v_count <= p_max THEN
    RETURN QUERY SELECT true, GREATEST(0, p_max - v_count), 0;
  ELSE
    RETURN QUERY SELECT false, 0, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_active_reset - v_now)))::INTEGER);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.check_assistant_rate_limit(TEXT, INTEGER, INTEGER) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_assistant_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

CREATE TABLE IF NOT EXISTS public.assistant_brain_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL DEFAULT 1,
  label TEXT NOT NULL DEFAULT '',
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assistant_brain_versions_created ON public.assistant_brain_versions (created_at DESC);
ALTER TABLE public.assistant_brain_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.assistant_brain_versions FROM public, anon, authenticated;
GRANT ALL ON TABLE public.assistant_brain_versions TO service_role;

CREATE INDEX IF NOT EXISTS idx_collections_name_trgm ON public.collections USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_active_featured_created
  ON public.products (is_featured DESC, created_at DESC)
  WHERE is_active = true AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_products_lower_sku
  ON public.products (lower(sku))
  WHERE sku IS NOT NULL AND is_active = true AND deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.build_product_search_vector(p_id uuid)
RETURNS tsvector
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_vector tsvector := ''::tsvector;
  v_product record;
  v_variants text := '';
  v_categories text := '';
  v_collections text := '';
BEGIN
  SELECT p.*, c.name AS category_name INTO v_product
  FROM public.products p LEFT JOIN public.categories c ON p.category_id = c.id
  WHERE p.id = p_id;
  IF NOT FOUND THEN RETURN ''::tsvector; END IF;

  v_vector :=
    setweight(to_tsvector('simple', coalesce(v_product.name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(v_product.sku, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(v_product.short_description, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(v_product.category_name, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(array_to_string(v_product.tags, ' '), '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(v_product.description, '')), 'C');

  SELECT coalesce(string_agg(coalesce(color, '') || ' ' || coalesce(size, '') || ' ' || coalesce(material, '') || ' ' || coalesce(custom_value, '') || ' ' || coalesce(sku, ''), ' '), '')
  INTO v_variants FROM public.product_variants WHERE product_id = p_id AND active = true;
  IF v_variants <> '' THEN v_vector := v_vector || setweight(to_tsvector('simple', v_variants), 'B'); END IF;

  SELECT coalesce(string_agg(DISTINCT c.name, ' '), '')
  INTO v_categories FROM public.product_categories pc JOIN public.categories c ON pc.category_id = c.id WHERE pc.product_id = p_id;
  IF v_categories <> '' THEN v_vector := v_vector || setweight(to_tsvector('simple', v_categories), 'B'); END IF;

  SELECT coalesce(string_agg(DISTINCT col.name, ' '), '')
  INTO v_collections FROM public.collections col JOIN public.collection_categories cc ON cc.collection_id = col.id
  WHERE col.active = true AND col.deleted_at IS NULL
    AND (cc.category_id = v_product.category_id OR EXISTS (SELECT 1 FROM public.product_categories pc WHERE pc.product_id = p_id AND pc.category_id = cc.category_id));
  IF v_collections <> '' THEN v_vector := v_vector || setweight(to_tsvector('simple', v_collections), 'B'); END IF;

  RETURN v_vector;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_collection_change()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE v_col_id uuid := COALESCE(NEW.id, OLD.id);
BEGIN
  UPDATE public.products p SET search_vector = public.build_product_search_vector(p.id)
  WHERE p.id IN (
    SELECT DISTINCT pr.id FROM public.products pr
    LEFT JOIN public.product_categories pc ON pc.product_id = pr.id
    JOIN public.collection_categories cc ON cc.category_id = pr.category_id OR cc.category_id = pc.category_id
    WHERE cc.collection_id = v_col_id
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS trigger_collections_search_vector ON public.collections;
CREATE TRIGGER trigger_collections_search_vector
AFTER INSERT OR UPDATE OF name, active, deleted_at OR DELETE ON public.collections
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_collection_change();

CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_collection_category_change()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE v_cat_ids uuid[];
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.category_id IS DISTINCT FROM NEW.category_id THEN
    v_cat_ids := ARRAY[OLD.category_id, NEW.category_id];
  ELSE
    v_cat_ids := ARRAY[COALESCE(NEW.category_id, OLD.category_id)];
  END IF;
  UPDATE public.products p SET search_vector = public.build_product_search_vector(p.id)
  WHERE p.category_id = ANY(v_cat_ids) OR EXISTS (SELECT 1 FROM public.product_categories pc WHERE pc.product_id = p.id AND pc.category_id = ANY(v_cat_ids));
  RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS trigger_collection_categories_search_vector ON public.collection_categories;
CREATE TRIGGER trigger_collection_categories_search_vector
AFTER INSERT OR UPDATE OR DELETE ON public.collection_categories
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_collection_category_change();

CREATE OR REPLACE FUNCTION public.backfill_product_search_vectors_batch(p_batch_size INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE v_last_id uuid := '00000000-0000-0000-0000-000000000000'::uuid; v_updated INTEGER := 0; v_batch_ids uuid[];
BEGIN
  LOOP
    SELECT array_agg(id ORDER BY id) INTO v_batch_ids
    FROM (SELECT id FROM public.products WHERE id > v_last_id AND deleted_at IS NULL ORDER BY id LIMIT GREATEST(10, LEAST(p_batch_size, 1000))) sub;
    EXIT WHEN v_batch_ids IS NULL OR array_length(v_batch_ids, 1) IS NULL;
    UPDATE public.products p SET search_vector = public.build_product_search_vector(p.id) WHERE p.id = ANY(v_batch_ids);
    v_updated := v_updated + array_length(v_batch_ids, 1);
    v_last_id := v_batch_ids[array_length(v_batch_ids, 1)];
  END LOOP;
  RETURN v_updated;
END;
$$;
REVOKE ALL ON FUNCTION public.backfill_product_search_vectors_batch(INTEGER) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_product_search_vectors_batch(INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.search_products_for_assistant(p_queries JSONB)
RETURNS TABLE (query_key TEXT, total_matched INTEGER, has_more BOOLEAN, items JSONB)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET pg_trgm.word_similarity_threshold = 0.45 AS $$
DECLARE
  v_q JSONB; v_key TEXT; v_raw_q TEXT; v_clean_q TEXT; v_escaped_q TEXT; v_tsq tsquery;
  v_min_price NUMERIC; v_max_price NUMERIC; v_sale_only BOOLEAN; v_in_stock_only BOOLEAN;
  v_limit INTEGER; v_offset INTEGER; v_exclude_ids uuid[]; v_colors TEXT[]; v_size_tokens TEXT[];
  v_total INTEGER; v_items JSONB; v_primary_count INTEGER; v_use_trgm BOOLEAN; v_trgm_token TEXT;
BEGIN
  IF p_queries IS NULL OR jsonb_typeof(p_queries) <> 'array' THEN RETURN; END IF;
  FOR v_q IN SELECT value FROM jsonb_array_elements(p_queries) WITH ORDINALITY AS t(value, ord) WHERE ord <= 8 LOOP
    v_key := COALESCE(NULLIF(trim(v_q->>'key'), ''), 'q_0');
    v_raw_q := trim(COALESCE(v_q->>'q', ''));
    v_clean_q := regexp_replace(v_raw_q, '\s+', ' ', 'g');
    v_escaped_q := regexp_replace(v_clean_q, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g');
    v_min_price := CASE WHEN (v_q->>'min_price') ~ '^\d+(\.\d+)?$' THEN (v_q->>'min_price')::NUMERIC ELSE NULL END;
    v_max_price := CASE WHEN (v_q->>'max_price') ~ '^\d+(\.\d+)?$' THEN (v_q->>'max_price')::NUMERIC ELSE NULL END;
    v_sale_only := COALESCE((v_q->>'sale_only')::BOOLEAN, false);
    v_in_stock_only := COALESCE((v_q->>'in_stock_only')::BOOLEAN, true);
    v_limit := GREATEST(1, LEAST(COALESCE((v_q->>'limit')::INTEGER, 18), 30));
    v_offset := GREATEST(0, COALESCE((v_q->>'offset')::INTEGER, 0));
    SELECT COALESCE(array_agg(x::uuid), '{}'::uuid[]) INTO v_exclude_ids FROM jsonb_array_elements_text(COALESCE(v_q->'exclude_ids', '[]'::jsonb)) AS x WHERE x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    SELECT COALESCE(array_agg(lower(trim(x))), '{}'::TEXT[]) INTO v_colors FROM jsonb_array_elements_text(COALESCE(v_q->'colors', '[]'::jsonb)) AS x WHERE length(trim(x)) >= 2;
    SELECT COALESCE(array_agg(lower(trim(x))), '{}'::TEXT[]) INTO v_size_tokens FROM jsonb_array_elements_text(COALESCE(v_q->'size_tokens', '[]'::jsonb)) AS x WHERE length(trim(x)) >= 1;
    v_tsq := CASE WHEN v_clean_q <> '' THEN websearch_to_tsquery('simple', v_clean_q) ELSE NULL END;
    v_primary_count := 0;
    IF v_clean_q <> '' THEN
      SELECT count(*)::INTEGER INTO v_primary_count FROM (
        SELECT 1 FROM public.products p
        WHERE p.is_active = true AND p.deleted_at IS NULL
          AND (NOT v_in_stock_only OR p.stock > 0 OR COALESCE(p.is_preorder, false) = true)
          AND ((v_tsq IS NOT NULL AND p.search_vector @@ v_tsq) OR lower(p.sku) = lower(v_clean_q))
        LIMIT 1
      ) probe;
    END IF;
    v_use_trgm := (v_clean_q <> '' AND length(v_clean_q) >= 4 AND v_primary_count = 0);
    v_trgm_token := v_clean_q;
    IF v_use_trgm AND position(' ' in v_clean_q) > 0 THEN
      SELECT tok INTO v_trgm_token FROM unnest(string_to_array(v_clean_q, ' ')) AS tok WHERE length(tok) >= 4 ORDER BY length(tok) DESC LIMIT 1;
      v_trgm_token := COALESCE(v_trgm_token, v_clean_q);
    END IF;
    WITH candidate_ids AS (
      SELECT p.id FROM public.products p WHERE v_clean_q = '' AND p.is_active = true AND p.deleted_at IS NULL
      UNION
      SELECT p.id FROM public.products p WHERE v_clean_q <> '' AND NOT v_use_trgm AND p.is_active = true AND p.deleted_at IS NULL AND lower(p.sku) = lower(v_clean_q)
      UNION
      SELECT p.id FROM public.products p WHERE v_clean_q <> '' AND NOT v_use_trgm AND v_tsq IS NOT NULL AND p.is_active = true AND p.deleted_at IS NULL AND p.search_vector @@ v_tsq
      UNION
      SELECT p.id FROM public.products p WHERE v_use_trgm AND p.is_active = true AND p.deleted_at IS NULL AND v_trgm_token <% p.name
    ),
    base_candidates AS (
      SELECT p.id, p.name, p.slug, p.sku, p.price, p.compare_price, p.stock, p.is_featured, COALESCE(p.is_preorder, false) AS is_preorder,
             p.category_id, p.tags, p.short_description, p.search_vector, p.created_at
      FROM candidate_ids cid JOIN public.products p ON p.id = cid.id
      WHERE p.is_active = true AND p.deleted_at IS NULL
        AND (array_length(v_exclude_ids, 1) IS NULL OR NOT (p.id = ANY(v_exclude_ids)))
        AND (NOT v_in_stock_only OR p.stock > 0 OR COALESCE(p.is_preorder, false) = true)
        AND (v_min_price IS NULL OR p.price >= v_min_price)
        AND (v_max_price IS NULL OR p.price <= v_max_price)
        AND (NOT v_sale_only OR (p.compare_price IS NOT NULL AND p.compare_price > p.price))
        AND (NOT v_use_trgm OR word_similarity(v_trgm_token, p.name) >= 0.45)
        AND (array_length(v_colors, 1) IS NULL OR EXISTS (SELECT 1 FROM unnest(v_colors) AS col WHERE p.name ~* ('\m' || regexp_replace(col, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g') || '\M') OR EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.active = true AND (NOT v_in_stock_only OR pv.stock > 0 OR COALESCE(p.is_preorder, false) = true) AND pv.color ~* ('\m' || regexp_replace(col, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g') || '\M'))))
        AND (array_length(v_size_tokens, 1) IS NULL OR EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.active = true AND (NOT v_in_stock_only OR pv.stock > 0 OR COALESCE(p.is_preorder, false) = true) AND EXISTS (SELECT 1 FROM unnest(v_size_tokens) AS st WHERE lower(trim(COALESCE(pv.size, pv.custom_value, ''))) = st)))
    ),
    counted AS (SELECT count(*)::INTEGER AS cnt FROM base_candidates),
    shortlist AS (
      SELECT * FROM base_candidates
      ORDER BY (v_clean_q <> '' AND lower(COALESCE(sku, '')) = lower(v_clean_q)) DESC, is_featured DESC, stock DESC, created_at DESC
      LIMIT GREATEST(500, (v_offset + v_limit) * 15)
    ),
    matched AS (
      SELECT s.id, s.name, s.slug, s.sku, s.price, s.compare_price, s.stock, s.is_featured, s.is_preorder,
             s.category_id, c.name AS category_name, s.tags, s.short_description, s.created_at,
             (
               CASE WHEN v_clean_q <> '' AND lower(COALESCE(s.sku, '')) = lower(v_clean_q) THEN 140.0 ELSE 0.0 END
               + CASE WHEN v_clean_q <> '' AND s.name ~* ('\m' || v_escaped_q || '\M') THEN 100.0 ELSE 0.0 END
               + CASE WHEN v_tsq IS NOT NULL AND s.search_vector @@ v_tsq THEN 40.0 + (ts_rank_cd(s.search_vector, v_tsq) * 30.0) ELSE 0.0 END
               + CASE WHEN v_use_trgm AND word_similarity(v_clean_q, s.name) >= 0.45 THEN word_similarity(v_clean_q, s.name) * 22.0 ELSE 0.0 END
               + CASE WHEN s.is_featured THEN 5.0 ELSE 0.0 END
               + LEAST(6.0, FLOOR(GREATEST(0, COALESCE(s.stock, 0)) / 5.0))
             ) AS rank_score
      FROM shortlist s LEFT JOIN public.categories c ON c.id = s.category_id
    ),
    paged AS (SELECT * FROM matched ORDER BY rank_score DESC, is_featured DESC, created_at DESC LIMIT v_limit OFFSET v_offset)
    SELECT (SELECT cnt FROM counted), COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pg.id, 'name', pg.name, 'slug', pg.slug, 'sku', pg.sku, 'price', pg.price, 'compare_price', pg.compare_price,
        'stock', pg.stock, 'is_featured', pg.is_featured, 'is_preorder', pg.is_preorder, 'category_id', pg.category_id,
        'category_name', pg.category_name, 'tags', COALESCE(pg.tags, '{}'::TEXT[]), 'short_description', left(COALESCE(pg.short_description, ''), 240),
        'rank_score', round(pg.rank_score::numeric, 2),
        'image_url', COALESCE((SELECT pi.url FROM public.product_images pi WHERE pi.product_id = pg.id ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1), ''),
        'collection_names', COALESCE((SELECT jsonb_agg(DISTINCT col.name) FROM public.collections col JOIN public.collection_categories cc ON cc.collection_id = col.id WHERE col.active = true AND col.deleted_at IS NULL AND (cc.category_id = pg.category_id OR EXISTS (SELECT 1 FROM public.product_categories pc WHERE pc.product_id = pg.id AND pc.category_id = cc.category_id))), '[]'::jsonb),
        'variants', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', pv.id, 'size', COALESCE(pv.size, pv.custom_value), 'color', pv.color, 'material', pv.material, 'price', COALESCE(pv.price, pg.price), 'compare_price', COALESCE(pv.compare_price, pg.compare_price), 'stock', GREATEST(0, COALESCE(pv.stock, 0)), 'sku', pv.sku, 'image_url', pv.image_url) ORDER BY pv.sort_order ASC, pv.id ASC) FROM public.product_variants pv WHERE pv.product_id = pg.id AND pv.active = true), '[]'::jsonb)
      ) ORDER BY pg.rank_score DESC, pg.is_featured DESC, pg.created_at DESC) FROM paged pg
    ), '[]'::jsonb) INTO v_total, v_items;
    query_key := v_key; total_matched := COALESCE(v_total, 0); has_more := (v_offset + v_limit) < COALESCE(v_total, 0); items := COALESCE(v_items, '[]'::jsonb);
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.search_products_for_assistant(JSONB) FROM public;
GRANT EXECUTE ON FUNCTION public.search_products_for_assistant(JSONB) TO anon, authenticated, service_role;


-- ============================================================================
-- Reporting Product Groups + Order Bookers / Staff Attribution (2026-12-31)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reporting_product_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#6366f1',
  product_ids UUID[] NOT NULL DEFAULT '{}'::UUID[],
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.reporting_product_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access reporting_product_groups" ON public.reporting_product_groups;
CREATE POLICY "Admin full access reporting_product_groups"
  ON public.reporting_product_groups
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.reporting_product_groups FROM anon;
GRANT ALL ON public.reporting_product_groups TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.order_bookers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  commission_type TEXT NOT NULL DEFAULT 'fixed_per_order'
    CHECK (commission_type IN ('fixed_per_order', 'percent_of_sales')),
  commission_value NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (commission_value >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_bookers_code_lower
  ON public.order_bookers (lower(trim(code)));

ALTER TABLE public.order_bookers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access order_bookers" ON public.order_bookers;
CREATE POLICY "Admin full access order_bookers"
  ON public.order_bookers
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.order_bookers FROM anon;
GRANT ALL ON public.order_bookers TO authenticated, service_role;

-- ============================================================================
-- Universal AI Assistant Telemetry, Self-Training Proposals & Audit Log (2026-12-31)
-- ============================================================================

ALTER TABLE public.assistant_messages
  ADD COLUMN IF NOT EXISTS detected_intent TEXT,
  ADD COLUMN IF NOT EXISTS response_ms INTEGER,
  ADD COLUMN IF NOT EXISTS zero_results BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS missing_size_chart_topic TEXT,
  ADD COLUMN IF NOT EXISTS masked_query TEXT;

CREATE INDEX IF NOT EXISTS idx_assistant_messages_intent
  ON public.assistant_messages (detected_intent, created_at DESC)
  WHERE detected_intent IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assistant_messages_zero_results
  ON public.assistant_messages (created_at DESC)
  WHERE zero_results = true;

CREATE TABLE IF NOT EXISTS public.assistant_improvement_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('synonym', 'qa', 'instruction', 'test_case', 'needs_admin_answer', 'store_task')),
  title TEXT NOT NULL DEFAULT '',
  input_text TEXT NOT NULL DEFAULT '',
  output_text TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'search_logs',
  confidence NUMERIC(4, 2) NOT NULL DEFAULT 0.70,
  asked_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_proposals_status
  ON public.assistant_improvement_proposals (status, asked_count DESC, created_at DESC);

ALTER TABLE public.assistant_improvement_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access assistant_improvement_proposals" ON public.assistant_improvement_proposals;
CREATE POLICY "Admin full access assistant_improvement_proposals"
  ON public.assistant_improvement_proposals
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.assistant_improvement_proposals FROM public, anon;
GRANT ALL ON public.assistant_improvement_proposals TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.assistant_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_email TEXT,
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_audit_logs_created
  ON public.assistant_audit_logs (created_at DESC);

ALTER TABLE public.assistant_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read assistant_audit_logs" ON public.assistant_audit_logs;
CREATE POLICY "Admin read assistant_audit_logs"
  ON public.assistant_audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

REVOKE ALL ON public.assistant_audit_logs FROM public, anon;
GRANT SELECT ON public.assistant_audit_logs TO authenticated;
GRANT ALL ON public.assistant_audit_logs TO service_role;
