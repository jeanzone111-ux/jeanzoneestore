-- 20261228000000_variant_cost_price.sql
-- Adds per-variant purchase cost column to product_variants (synced to POS product_variants.cost_price).

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS cost numeric;
