-- ============================================================================
-- Seasonal & event effects (single JSONB config on the settings singleton)
-- ============================================================================
-- Stores: { master_enabled, auto_lite, active_effect, effects: { [id]: {...} } }
-- Each effect keeps its own enabled / density / speed / size / opacity /
-- start_at / end_at values, so switching effects never loses settings.
-- Schedule values are ISO-8601 UTC; the storefront evaluates them live.
--
-- Additive + non-destructive. No data rewrite required.
-- ============================================================================

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS seasonal_effects JSONB;

COMMENT ON COLUMN public.store_settings.seasonal_effects IS
  'Seasonal/event particle effects config (master switch, auto-lite, active effect, per-effect controls + schedule).';

-- Recreate the secret-free public view so the new column is readable by the
-- storefront (fetchSettings() reads store_settings_public).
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
