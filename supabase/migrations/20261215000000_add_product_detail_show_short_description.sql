-- Product Detail customizer → "Show Short Description" toggle.
--
-- Adds ONE store-agnostic setting (works for every clone, no per-store hardcode):
--   product_detail_show_short_description BOOLEAN DEFAULT true
--
-- true  = current behaviour (product.short_description renders above variations)
-- false = short description is hidden on the Product Detail page + Quick View
--
-- Additive + non-destructive: no data is dropped, every existing row keeps the
-- description visible. Also recreates `store_settings_public` so the storefront
-- (anon) can read the new column.

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS product_detail_show_short_description BOOLEAN DEFAULT true;

-- Backfill any row created before the default existed.
UPDATE public.store_settings
   SET product_detail_show_short_description = true
 WHERE product_detail_show_short_description IS NULL;

COMMENT ON COLUMN public.store_settings.product_detail_show_short_description IS
  'Product Detail customizer: render the product short description above the variations (default true).';

-- Recreate the secret-free storefront view so the new column is exposed.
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
