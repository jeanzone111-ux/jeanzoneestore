-- 20270101000000_shared_variant_stock_pools.sql
-- Shared Stock Pool / Linked Variants:
-- Variants that point to the same stock_pool_id share ONE physical stock number.
-- Product stock counts every pool once (never double-counts linked siblings).
-- Non-linked variants keep the exact previous behaviour.

CREATE TABLE IF NOT EXISTS variant_stock_pools (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Shared Stock',
  stock INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variant_stock_pools_product ON variant_stock_pools(product_id);

ALTER TABLE product_variants
  ADD COLUMN IF NOT EXISTS stock_pool_id UUID REFERENCES variant_stock_pools(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_variants_stock_pool ON product_variants(stock_pool_id);

DROP TRIGGER IF EXISTS update_variant_stock_pools_updated_at ON variant_stock_pools;
CREATE TRIGGER update_variant_stock_pools_updated_at
  BEFORE UPDATE ON variant_stock_pools
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE variant_stock_pools ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin all variant_stock_pools" ON variant_stock_pools;
CREATE POLICY "Admin all variant_stock_pools" ON variant_stock_pools
  FOR ALL USING (auth.role() = 'authenticated');

-- Product stock = sum of active variant stocks, but every shared pool is counted ONCE.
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

-- Authoritative pooled delta used by storefront orders, cancel/refund restores,
-- order edit and the POS -> Store stock-delta API.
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

-- Absolute set used by admin bulk inventory + variant quick-edit.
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

-- Replace adjust_item_stock with pool-aware version (used by order deduct/restore/edit).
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
REVOKE ALL ON FUNCTION adjust_item_stock(UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION adjust_item_stock(UUID, UUID, INTEGER) TO service_role;
