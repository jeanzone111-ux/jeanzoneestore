-- =============================================================================
-- AI ASSISTANT PHASE 0 (SECURITY) + PHASE 1 (INDEXED POSTGRES BATCHED SEARCH)
-- 100% Additive, Idempotent, Multi-Store Universal, Zero Store Hardcoding.
--
-- ROLLBACK NOTE:
--   DROP TRIGGER IF EXISTS trigger_collection_categories_search_vector ON public.collection_categories;
--   DROP TRIGGER IF EXISTS trigger_collections_search_vector ON public.collections;
--   DROP FUNCTION IF EXISTS public.update_product_search_vector_on_collection_category_change();
--   DROP FUNCTION IF EXISTS public.update_product_search_vector_on_collection_change();
--   DROP FUNCTION IF EXISTS public.search_products_for_assistant(JSONB);
--   DROP FUNCTION IF EXISTS public.backfill_product_search_vectors_batch(INTEGER);
--   DROP FUNCTION IF EXISTS public.check_assistant_rate_limit(TEXT, INTEGER, INTEGER);
--   DROP TABLE IF EXISTS public.assistant_brain_versions;
--   DROP TABLE IF EXISTS public.assistant_rate_limits;
--   DROP INDEX IF EXISTS public.idx_products_lower_sku;
--   DROP INDEX IF EXISTS public.idx_collections_name_trgm;
--   DROP INDEX IF EXISTS public.idx_products_active_featured_created;
--   NOTIFY pgrst, 'reload schema';
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- -----------------------------------------------------------------------------
-- 1. PERSISTENT SHARED RATE LIMIT STORE (Phase 0 Security)
--    Shared across containers, blue/green VPS deploys, Workers, and restarts.
--    Strict RLS: service_role ONLY (never accessible to anon or authenticated).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assistant_rate_limits (
  bucket TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_rate_limits_reset
  ON public.assistant_rate_limits (reset_at);

ALTER TABLE public.assistant_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.assistant_rate_limits FROM public, anon, authenticated;
GRANT ALL ON TABLE public.assistant_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_assistant_rate_limit(
  p_bucket TEXT,
  p_max INTEGER,
  p_window_seconds INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_reset TIMESTAMPTZ := v_now + make_interval(secs => GREATEST(1, p_window_seconds));
  v_count INTEGER;
  v_active_reset TIMESTAMPTZ;
BEGIN
  -- Opportunistic lightweight cleanup of expired buckets (capped to avoid long locks)
  IF random() < 0.05 THEN
    DELETE FROM public.assistant_rate_limits
    WHERE bucket IN (
      SELECT bucket FROM public.assistant_rate_limits
      WHERE reset_at < v_now
      LIMIT 200
    );
  END IF;

  INSERT INTO public.assistant_rate_limits (bucket, hit_count, reset_at, updated_at)
  VALUES (p_bucket, 1, v_reset, v_now)
  ON CONFLICT (bucket) DO UPDATE
  SET
    hit_count = CASE
      WHEN public.assistant_rate_limits.reset_at <= v_now THEN 1
      ELSE public.assistant_rate_limits.hit_count + 1
    END,
    reset_at = CASE
      WHEN public.assistant_rate_limits.reset_at <= v_now THEN v_reset
      ELSE public.assistant_rate_limits.reset_at
    END,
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

-- -----------------------------------------------------------------------------
-- 2. JSON BRAIN VERSION HISTORY TABLE (Additive foundation for Phase 4)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assistant_brain_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL DEFAULT 1,
  label TEXT NOT NULL DEFAULT '',
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_brain_versions_created
  ON public.assistant_brain_versions (created_at DESC);

ALTER TABLE public.assistant_brain_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.assistant_brain_versions FROM public, anon, authenticated;
GRANT ALL ON TABLE public.assistant_brain_versions TO service_role;

-- -----------------------------------------------------------------------------
-- 3. UPGRADE POSTGRES PRODUCT SEARCH VECTOR TO INCLUDE COLLECTIONS + TRIGGERS
--    Uses 'simple' dictionary so English, Roman Urdu, and Urdu script tokens
--    are indexed accurately without stemming corruption.
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_collections_name_trgm
  ON public.collections USING GIN (name gin_trgm_ops);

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
  SELECT p.*, c.name AS category_name
  INTO v_product
  FROM public.products p
  LEFT JOIN public.categories c ON p.category_id = c.id
  WHERE p.id = p_id;

  IF NOT FOUND THEN
    RETURN ''::tsvector;
  END IF;

  -- Weight A: Product title + SKU (highest priority)
  v_vector :=
    setweight(to_tsvector('simple', coalesce(v_product.name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(v_product.sku, '')), 'A');

  -- Weight B: Short description, primary category, extra categories, collections, variant attributes & SKUs
  v_vector := v_vector ||
    setweight(to_tsvector('simple', coalesce(v_product.short_description, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(v_product.category_name, '')), 'B');

  -- Weight C: Tags + full description
  v_vector := v_vector ||
    setweight(to_tsvector('simple', coalesce(array_to_string(v_product.tags, ' '), '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(v_product.description, '')), 'C');

  -- Active variants (color, size, material, custom_value, sku)
  SELECT coalesce(
    string_agg(
      coalesce(color, '') || ' ' || coalesce(size, '') || ' ' ||
      coalesce(material, '') || ' ' || coalesce(custom_value, '') || ' ' ||
      coalesce(sku, ''),
      ' '
    ),
    ''
  )
  INTO v_variants
  FROM public.product_variants
  WHERE product_id = p_id AND active = true;

  IF v_variants <> '' THEN
    v_vector := v_vector || setweight(to_tsvector('simple', v_variants), 'B');
  END IF;

  -- Extra categories via product_categories
  SELECT coalesce(string_agg(DISTINCT c.name, ' '), '')
  INTO v_categories
  FROM public.product_categories pc
  JOIN public.categories c ON pc.category_id = c.id
  WHERE pc.product_id = p_id;

  IF v_categories <> '' THEN
    v_vector := v_vector || setweight(to_tsvector('simple', v_categories), 'B');
  END IF;

  -- Collections linked via collection_categories -> product's primary OR junction categories
  SELECT coalesce(string_agg(DISTINCT col.name, ' '), '')
  INTO v_collections
  FROM public.collections col
  JOIN public.collection_categories cc ON cc.collection_id = col.id
  WHERE col.active = true
    AND col.deleted_at IS NULL
    AND (
      cc.category_id = v_product.category_id
      OR EXISTS (
        SELECT 1
        FROM public.product_categories pc
        WHERE pc.product_id = p_id AND pc.category_id = cc.category_id
      )
    );

  IF v_collections <> '' THEN
    v_vector := v_vector || setweight(to_tsvector('simple', v_collections), 'B');
  END IF;

  RETURN v_vector;
END;
$$;

-- Trigger: keep search_vector synced when a collection is renamed/toggled/deleted
CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_collection_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_col_id uuid := COALESCE(NEW.id, OLD.id);
BEGIN
  UPDATE public.products p
  SET search_vector = public.build_product_search_vector(p.id)
  WHERE p.id IN (
    SELECT DISTINCT pr.id
    FROM public.products pr
    LEFT JOIN public.product_categories pc ON pc.product_id = pr.id
    JOIN public.collection_categories cc
      ON cc.category_id = pr.category_id OR cc.category_id = pc.category_id
    WHERE cc.collection_id = v_col_id
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trigger_collections_search_vector ON public.collections;
CREATE TRIGGER trigger_collections_search_vector
AFTER INSERT OR UPDATE OF name, active, deleted_at OR DELETE ON public.collections
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_collection_change();

-- Trigger: keep search_vector synced when collection_categories mapping changes (INSERT / UPDATE / DELETE)
CREATE OR REPLACE FUNCTION public.update_product_search_vector_on_collection_category_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_cat_ids uuid[];
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.category_id IS DISTINCT FROM NEW.category_id THEN
    v_cat_ids := ARRAY[OLD.category_id, NEW.category_id];
  ELSE
    v_cat_ids := ARRAY[COALESCE(NEW.category_id, OLD.category_id)];
  END IF;

  UPDATE public.products p
  SET search_vector = public.build_product_search_vector(p.id)
  WHERE p.category_id = ANY(v_cat_ids)
     OR EXISTS (
       SELECT 1 FROM public.product_categories pc
       WHERE pc.product_id = p.id AND pc.category_id = ANY(v_cat_ids)
     );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trigger_collection_categories_search_vector ON public.collection_categories;
CREATE TRIGGER trigger_collection_categories_search_vector
AFTER INSERT OR UPDATE OR DELETE ON public.collection_categories
FOR EACH ROW EXECUTE FUNCTION public.update_product_search_vector_on_collection_category_change();

-- -----------------------------------------------------------------------------
-- 4. BATCHED BACKFILL WITHOUT LONG TABLE LOCKS
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.backfill_product_search_vectors_batch(
  p_batch_size INTEGER DEFAULT 200
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_last_id uuid := '00000000-0000-0000-0000-000000000000'::uuid;
  v_updated INTEGER := 0;
  v_batch_ids uuid[];
BEGIN
  LOOP
    SELECT array_agg(id ORDER BY id)
    INTO v_batch_ids
    FROM (
      SELECT id
      FROM public.products
      WHERE id > v_last_id
        AND deleted_at IS NULL
      ORDER BY id
      LIMIT GREATEST(10, LEAST(p_batch_size, 1000))
    ) sub;

    EXIT WHEN v_batch_ids IS NULL OR array_length(v_batch_ids, 1) IS NULL;

    UPDATE public.products p
    SET search_vector = public.build_product_search_vector(p.id)
    WHERE p.id = ANY(v_batch_ids);

    v_updated := v_updated + array_length(v_batch_ids, 1);
    v_last_id := v_batch_ids[array_length(v_batch_ids, 1)];
  END LOOP;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.backfill_product_search_vectors_batch(INTEGER) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_product_search_vectors_batch(INTEGER) TO service_role;

-- -----------------------------------------------------------------------------
-- 5. SINGLE BATCHED READ-ONLY POSTGRES SEARCH RPC FOR AI ASSISTANT
--    - SECURITY INVOKER (never bypasses RLS!)
--    - Returns ONLY active, published products (is_active = true, deleted_at IS NULL)
--      and strictly PUBLIC storefront fields (zero cost/margin/private fields).
--    - Accepts a JSONB array of sub-queries (e.g. multi-item message in 1 round-trip).
--    - Strict 3-tier ranking:
--        Tier 1: Exact SKU / POSIX word-boundary title match (\m...\M) -> "miu" NEVER matches "premium"!
--        Tier 2: GIN Full-Text Search (search_vector @@ websearch_to_tsquery('simple', q))
--        Tier 3: pg_trgm fallback ONLY when Tier 1 + Tier 2 < limit AND query length >= 4
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_products_for_assistant(
  p_queries JSONB
)
RETURNS TABLE (
  query_key TEXT,
  total_matched INTEGER,
  has_more BOOLEAN,
  items JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET pg_trgm.word_similarity_threshold = 0.45
AS $$
DECLARE
  v_q JSONB;
  v_key TEXT;
  v_raw_q TEXT;
  v_clean_q TEXT;
  v_escaped_q TEXT;
  v_tsq tsquery;
  v_min_price NUMERIC;
  v_max_price NUMERIC;
  v_sale_only BOOLEAN;
  v_in_stock_only BOOLEAN;
  v_limit INTEGER;
  v_offset INTEGER;
  v_exclude_ids uuid[];
  v_colors TEXT[];
  v_size_tokens TEXT[];
  v_total INTEGER;
  v_items JSONB;
  v_primary_count INTEGER;
  v_use_trgm BOOLEAN;
  v_trgm_token TEXT;
BEGIN
  IF p_queries IS NULL OR jsonb_typeof(p_queries) <> 'array' THEN
    RETURN;
  END IF;

  -- Cap array length to 8 sub-queries per message to prevent DoS amplification
  FOR v_q IN
    SELECT value FROM jsonb_array_elements(p_queries) WITH ORDINALITY AS t(value, ord)
    WHERE ord <= 8
  LOOP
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

    SELECT COALESCE(array_agg(x::uuid), '{}'::uuid[])
    INTO v_exclude_ids
    FROM jsonb_array_elements_text(COALESCE(v_q->'exclude_ids', '[]'::jsonb)) AS x
    WHERE x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

    SELECT COALESCE(array_agg(lower(trim(x))), '{}'::TEXT[])
    INTO v_colors
    FROM jsonb_array_elements_text(COALESCE(v_q->'colors', '[]'::jsonb)) AS x
    WHERE length(trim(x)) >= 2;

    SELECT COALESCE(array_agg(lower(trim(x))), '{}'::TEXT[])
    INTO v_size_tokens
    FROM jsonb_array_elements_text(COALESCE(v_q->'size_tokens', '[]'::jsonb)) AS x
    WHERE length(trim(x)) >= 1;

    v_tsq := CASE
      WHEN v_clean_q <> '' THEN websearch_to_tsquery('simple', v_clean_q)
      ELSE NULL
    END;

    -- Index-backed fast check for Tier 1 + Tier 2 matches before allowing pg_trgm typo fallback
    -- Uses ONLY idx_products_search_vector (GIN) and idx_products_lower_sku (btree) -> zero Seq Scan!
    v_primary_count := 0;
    IF v_clean_q <> '' THEN
      SELECT count(*)::INTEGER
      INTO v_primary_count
      FROM (
        SELECT 1
        FROM public.products p
        WHERE p.is_active = true
          AND p.deleted_at IS NULL
          AND (NOT v_in_stock_only OR p.stock > 0 OR COALESCE(p.is_preorder, false) = true)
          AND (
            (v_tsq IS NOT NULL AND p.search_vector @@ v_tsq)
            OR lower(p.sku) = lower(v_clean_q)
          )
        LIMIT 1
      ) probe;
    END IF;

    -- Enable pg_trgm typo fallback ONLY when strict SKU/FTS found 0 matches AND query length >= 4
    -- (guarantees short exact tokens like "miu" NEVER fall back to fuzzy matches like "premium",
    --  and exact SKU/FTS hits never pay trigram scan cost!)
    v_use_trgm := (v_clean_q <> '' AND length(v_clean_q) >= 4 AND v_primary_count = 0);
    v_trgm_token := v_clean_q;
    IF v_use_trgm AND position(' ' in v_clean_q) > 0 THEN
      SELECT tok INTO v_trgm_token
      FROM unnest(string_to_array(v_clean_q, ' ')) AS tok
      WHERE length(tok) >= 4
      ORDER BY length(tok) DESC
      LIMIT 1;
      v_trgm_token := COALESCE(v_trgm_token, v_clean_q);
    END IF;

    WITH candidate_ids AS (
      -- Pure index-backed branches (never mixes runtime boolean + trigram inside one OR -> zero Seq Scan at 50k+!)
      SELECT p.id
      FROM public.products p
      WHERE v_clean_q = ''
        AND p.is_active = true
        AND p.deleted_at IS NULL
      UNION
      SELECT p.id
      FROM public.products p
      WHERE v_clean_q <> ''
        AND NOT v_use_trgm
        AND p.is_active = true
        AND p.deleted_at IS NULL
        AND lower(p.sku) = lower(v_clean_q)
      UNION
      SELECT p.id
      FROM public.products p
      WHERE v_clean_q <> ''
        AND NOT v_use_trgm
        AND v_tsq IS NOT NULL
        AND p.is_active = true
        AND p.deleted_at IS NULL
        AND p.search_vector @@ v_tsq
      UNION
      SELECT p.id
      FROM public.products p
      WHERE v_use_trgm
        AND p.is_active = true
        AND p.deleted_at IS NULL
        AND v_trgm_token <% p.name
    ),
    base_candidates AS (
      SELECT
        p.id,
        p.name,
        p.slug,
        p.sku,
        p.price,
        p.compare_price,
        p.stock,
        p.is_featured,
        COALESCE(p.is_preorder, false) AS is_preorder,
        p.category_id,
        p.tags,
        p.short_description,
        p.search_vector,
        p.created_at
      FROM candidate_ids cid
      JOIN public.products p ON p.id = cid.id
      WHERE p.is_active = true
        AND p.deleted_at IS NULL
        AND (array_length(v_exclude_ids, 1) IS NULL OR NOT (p.id = ANY(v_exclude_ids)))
        AND (NOT v_in_stock_only OR p.stock > 0 OR COALESCE(p.is_preorder, false) = true)
        AND (v_min_price IS NULL OR p.price >= v_min_price)
        AND (v_max_price IS NULL OR p.price <= v_max_price)
        AND (NOT v_sale_only OR (p.compare_price IS NOT NULL AND p.compare_price > p.price))
        AND (NOT v_use_trgm OR word_similarity(v_trgm_token, p.name) >= 0.45)
        -- Multi-color OR filter (strict word boundary on title OR variant color — never substring!)
        AND (
          array_length(v_colors, 1) IS NULL
          OR EXISTS (
            SELECT 1 FROM unnest(v_colors) AS col
            WHERE p.name ~* ('\m' || regexp_replace(col, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g') || '\M')
               OR EXISTS (
                 SELECT 1 FROM public.product_variants pv
                 WHERE pv.product_id = p.id
                   AND pv.active = true
                   AND (NOT v_in_stock_only OR pv.stock > 0 OR COALESCE(p.is_preorder, false) = true)
                   AND pv.color ~* ('\m' || regexp_replace(col, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g') || '\M')
               )
          )
        )
        -- Multi-size OR filter on active variants
        AND (
          array_length(v_size_tokens, 1) IS NULL
          OR EXISTS (
            SELECT 1 FROM public.product_variants pv
            WHERE pv.product_id = p.id
              AND pv.active = true
              AND (NOT v_in_stock_only OR pv.stock > 0 OR COALESCE(p.is_preorder, false) = true)
              AND EXISTS (
                SELECT 1 FROM unnest(v_size_tokens) AS st
                WHERE lower(trim(COALESCE(pv.size, pv.custom_value, ''))) = st
              )
          )
        )
    ),
    counted AS (
      -- 100% honest exact match count across the entire catalog before fine-ranking cap
      SELECT count(*)::INTEGER AS cnt FROM base_candidates
    ),
    shortlist AS (
      -- Cap expensive ts_rank_cd + POSIX word-boundary regex to top 500 candidates (or 15x page window)
      -- Selective queries (<= 500 matches): 100% full-ranked with zero trade-off.
      -- Broad queries (> 500 matches on 50k+ catalogs): exact SKU, featured, high-stock & newest shortlisted first.
      SELECT *
      FROM base_candidates
      ORDER BY
        (v_clean_q <> '' AND lower(COALESCE(sku, '')) = lower(v_clean_q)) DESC,
        is_featured DESC,
        stock DESC,
        created_at DESC
      LIMIT GREATEST(500, (v_offset + v_limit) * 15)
    ),
    matched AS (
      SELECT
        s.id,
        s.name,
        s.slug,
        s.sku,
        s.price,
        s.compare_price,
        s.stock,
        s.is_featured,
        s.is_preorder,
        s.category_id,
        c.name AS category_name,
        s.tags,
        s.short_description,
        s.created_at,
        (
          -- Tier 1: Exact SKU / POSIX word-boundary title match (highest rank)
          CASE WHEN v_clean_q <> '' AND lower(COALESCE(s.sku, '')) = lower(v_clean_q) THEN 140.0 ELSE 0.0 END
          + CASE WHEN v_clean_q <> '' AND s.name ~* ('\m' || v_escaped_q || '\M') THEN 100.0 ELSE 0.0 END
          -- Tier 2: Indexed Full-Text Search (title, SKU, categories, collections, variants, tags, description)
          + CASE WHEN v_tsq IS NOT NULL AND s.search_vector @@ v_tsq
                 THEN 40.0 + (ts_rank_cd(s.search_vector, v_tsq) * 30.0)
                 ELSE 0.0 END
          -- Tier 3: Trigram typo fallback (only when enabled for 4+ char queries)
          + CASE WHEN v_use_trgm AND word_similarity(v_clean_q, s.name) >= 0.45
                 THEN word_similarity(v_clean_q, s.name) * 22.0
                 ELSE 0.0 END
          -- Availability & stock tie-breaker
          + CASE WHEN s.is_featured THEN 5.0 ELSE 0.0 END
          + LEAST(6.0, FLOOR(GREATEST(0, COALESCE(s.stock, 0)) / 5.0))
        ) AS rank_score
      FROM shortlist s
      LEFT JOIN public.categories c ON c.id = s.category_id
    ),
    paged AS (
      SELECT *
      FROM matched
      ORDER BY rank_score DESC, is_featured DESC, created_at DESC
      LIMIT v_limit OFFSET v_offset
    )
    SELECT
      (SELECT cnt FROM counted),
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', pg.id,
              'name', pg.name,
              'slug', pg.slug,
              'sku', pg.sku,
              'price', pg.price,
              'compare_price', pg.compare_price,
              'stock', pg.stock,
              'is_featured', pg.is_featured,
              'is_preorder', pg.is_preorder,
              'category_id', pg.category_id,
              'category_name', pg.category_name,
              'tags', COALESCE(pg.tags, '{}'::TEXT[]),
              'short_description', left(COALESCE(pg.short_description, ''), 240),
              'rank_score', round(pg.rank_score::numeric, 2),
              'image_url', COALESCE(
                (
                  SELECT pi.url
                  FROM public.product_images pi
                  WHERE pi.product_id = pg.id
                  ORDER BY pi.is_primary DESC, pi.sort_order ASC
                  LIMIT 1
                ),
                ''
              ),
              'collection_names', COALESCE(
                (
                  SELECT jsonb_agg(DISTINCT col.name)
                  FROM public.collections col
                  JOIN public.collection_categories cc ON cc.collection_id = col.id
                  WHERE col.active = true
                    AND col.deleted_at IS NULL
                    AND (
                      cc.category_id = pg.category_id
                      OR EXISTS (
                        SELECT 1 FROM public.product_categories pc
                        WHERE pc.product_id = pg.id AND pc.category_id = cc.category_id
                      )
                    )
                ),
                '[]'::jsonb
              ),
              'variants', COALESCE(
                (
                  SELECT jsonb_agg(
                    jsonb_build_object(
                      'id', pv.id,
                      'size', COALESCE(pv.size, pv.custom_value),
                      'color', pv.color,
                      'material', pv.material,
                      'price', COALESCE(pv.price, pg.price),
                      'compare_price', COALESCE(pv.compare_price, pg.compare_price),
                      'stock', GREATEST(0, COALESCE(pv.stock, 0)),
                      'sku', pv.sku,
                      'image_url', pv.image_url
                    )
                    ORDER BY pv.sort_order ASC, pv.id ASC
                  )
                  FROM public.product_variants pv
                  WHERE pv.product_id = pg.id AND pv.active = true
                ),
                '[]'::jsonb
              )
            )
            ORDER BY pg.rank_score DESC, pg.is_featured DESC, pg.created_at DESC
          )
          FROM paged pg
        ),
        '[]'::jsonb
      )
    INTO v_total, v_items;

    query_key := v_key;
    total_matched := COALESCE(v_total, 0);
    has_more := (v_offset + v_limit) < COALESCE(v_total, 0);
    items := COALESCE(v_items, '[]'::jsonb);
    RETURN NEXT;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.search_products_for_assistant(JSONB) FROM public;
GRANT EXECUTE ON FUNCTION public.search_products_for_assistant(JSONB) TO anon, authenticated, service_role;

-- Safe batched backfill on existing rows (small 200-row batches, no long table lock)
SELECT public.backfill_product_search_vectors_batch(200);

NOTIFY pgrst, 'reload schema';
