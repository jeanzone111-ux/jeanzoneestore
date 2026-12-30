-- ============================================================================
-- Migration: 20261231000000_reporting_groups_and_bookers.sql
-- Purpose:
--   1. Admin-only persistent custom product groups for /admin/reporting (Product Sales tab)
--   2. Admin-only preset team / order bookers note-tag keywords & commission rates
-- Safety:
--   100% additive, idempotent, zero edits to orders/storefront tables, strict public.is_admin() RLS.
-- Rollback:
--   DROP TABLE IF EXISTS public.reporting_product_groups;
--   DROP TABLE IF EXISTS public.order_bookers;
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
