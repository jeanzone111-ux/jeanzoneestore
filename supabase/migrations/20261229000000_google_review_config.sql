-- Additive smart Google Review + Low-Rating WhatsApp Support config on store_settings.
-- 100% opt-in (defaults to empty JSON object, disabled).
-- Rollback (if ever needed):
--   ALTER TABLE public.store_settings DROP COLUMN IF EXISTS google_review_config;
--   (then recreate store_settings_public view & NOTIFY pgrst, 'reload schema')

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS google_review_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Recreate store_settings_public view excluding secret columns so google_review_config is readable on storefront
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

NOTIFY pgrst, 'reload schema';
