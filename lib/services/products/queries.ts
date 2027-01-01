import 'server-only';
import { cache } from 'react';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { Product } from '@/lib/types';
import {
  staticSupabase,
  mapProduct,
  applyFlashSaleDiscounts,
  getCachedProducts,
  getCachedProductsLimited,
  DBProductRow
} from './mappers';

export const getProducts = async (categoryId?: string, limit?: number) => {
  if (limit && limit > 0) {
    return getCachedProductsLimited(categoryId, limit);
  }
  return getCachedProducts(categoryId);
};

const fetchRelatedProducts = async (productId: string, categoryId?: string, limit = 4): Promise<Product[]> => {
  try {
    let related: DBProductRow[] = [];
    if (categoryId) {
      const { data, error } = await staticSupabase
        .from('products')
        .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
        .is('deleted_at', null)
        .eq('is_active', true)
        .eq('category_id', categoryId)
        .neq('id', productId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) {
        console.error('[Products Error Debug] fetchRelatedProducts failed:', error);
        throw error;
      }
      related = data ?? [];
    }

    if (related.length < limit) {
      const needed = limit - related.length;
      const excludeIds = [productId, ...related.map(r => r.id)];
      const { data, error } = await staticSupabase
        .from('products')
        .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
        .is('deleted_at', null)
        .eq('is_active', true)
        .not('id', 'in', `(${excludeIds.join(',')})`)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(needed);
      if (error) {
        console.error('[Products Error Debug] fetchRelatedProducts fallback failed:', error);
        throw error;
      }
      related = [...related, ...(data ?? [])];
    }

    const products = related.map(mapProduct);
    return applyFlashSaleDiscounts(products);
  } catch (err) {
    console.error('[Products Error Debug] fetchRelatedProducts caught error:', err);
    return [];
  }
};

export const getRelatedProducts = cache(async (productId: string, categoryId?: string, limit = 4) => {
  if (typeof window !== 'undefined') {
    return fetchRelatedProducts(productId, categoryId, limit);
  }
  try {
    const { unstable_cache } = await import('next/cache');
    const cachedFn = unstable_cache(
      async () => fetchRelatedProducts(productId, categoryId, limit),
      [`related-products-${productId}-${categoryId || 'none'}-${limit}`],
      { revalidate: 300, tags: [`product-${productId}`, 'products'] }
    );
    return cachedFn();
  } catch {
    return fetchRelatedProducts(productId, categoryId, limit);
  }
});

const fetchProductBySlug = async (slug: string): Promise<Product | null> => {
  try {
    let decodedSlug = slug;
    try {
      decodedSlug = decodeURIComponent(slug);
    } catch {}

    // First try decoded slug
    let { data, error } = await staticSupabase
      .from('products')
      .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
      .eq('slug', decodedSlug)
      .is('deleted_at', null)
      .eq('is_active', true)
      .maybeSingle();

    // If not found and raw slug is different, fallback to querying raw slug
    if (!data && decodedSlug !== slug) {
      const fallback = await staticSupabase
        .from('products')
        .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
        .eq('slug', slug)
        .is('deleted_at', null)
        .eq('is_active', true)
        .maybeSingle();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      console.error('[Products Error Debug] fetchProductBySlug failed:', error);
      throw error;
    }
    if (!data) return null;
    const product = mapProduct(data);
    const discounted = await applyFlashSaleDiscounts([product]);
    return discounted[0] || null;
  } catch (err) {
    console.error('[Products Error Debug] fetchProductBySlug caught error:', err);
    throw err;
  }
};

export const getProductBySlug = cache(async (slug: string) => {
  let decodedSlug = slug;
  try {
    decodedSlug = decodeURIComponent(slug);
  } catch {}

  if (typeof window !== 'undefined') {
    return fetchProductBySlug(decodedSlug);
  }
  try {
    const { unstable_cache } = await import('next/cache');
    const safeTag = decodedSlug.replace(/[^a-zA-Z0-9-_]/g, '_');
    const cachedFn = unstable_cache(
      async () => fetchProductBySlug(decodedSlug),
      [`product-by-slug-${safeTag}`],
      { revalidate: 300, tags: [`product-${safeTag}`, 'products'] }
    );
    return cachedFn();
  } catch {
    return fetchProductBySlug(decodedSlug);
  }
});

const SLUG_FILLER_TOKENS = new Set([
  'set', 'for', 'with', 'and', 'the', 'of', 'in', 'to', 'a', 'an',
  'premium', 'quality', 'winter', 'summer', 'wear', 'outfit', 'kids', 'children',
]);

/**
 * Fallback resolver called ONLY on a 404 product-slug miss (zero queries on normal hits).
 * Matches renamed slugs (e.g. old wishlist/shared links) to the active product slug so
 * shoppers get a clean 308 permanent redirect instead of a dead 404 page.
 */
export async function resolveOldProductSlug(missingSlug: string): Promise<string | null> {
  try {
    const clean = missingSlug.toLowerCase().trim();
    if (!clean) return null;
    const rawTokens = clean.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    const coreTokens = new Set(rawTokens.filter((t) => !SLUG_FILLER_TOKENS.has(t)));
    if (coreTokens.size < 2) return null;

    const wantBoys = rawTokens.includes('boys');
    const wantGirls = rawTokens.includes('girls');

    const { data, error } = await supabaseAdmin
      .from('products')
      .select('slug')
      .eq('is_active', true)
      .is('deleted_at', null)
      .limit(500);

    if (error || !data || data.length === 0) return null;

    let bestSlug: string | null = null;
    let bestScore = 0;

    for (const row of data) {
      const candidate = String(row.slug || '').toLowerCase();
      if (!candidate) continue;
      if (candidate.startsWith(clean) || clean.startsWith(candidate)) {
        return row.slug;
      }
      const candRaw = candidate.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
      if (wantBoys && !wantGirls && candRaw.includes('girls') && !candRaw.includes('boys')) continue;
      if (wantGirls && !wantBoys && candRaw.includes('boys') && !candRaw.includes('girls')) continue;

      const candCore = new Set(candRaw.filter((t) => !SLUG_FILLER_TOKENS.has(t)));
      if (candCore.size === 0) continue;

      let shared = 0;
      for (const tok of candCore) {
        if (coreTokens.has(tok)) shared++;
      }
      const minLen = Math.min(coreTokens.size, candCore.size);
      const coverage = shared / Math.max(1, minLen);
      if (shared >= 3 && coverage >= 0.6) {
        const score = coverage * 100 + shared;
        if (score > bestScore) {
          bestScore = score;
          bestSlug = row.slug;
        }
      }
    }

    return bestSlug;
  } catch {
    return null;
  }
}

export const getProductById = async (id: string): Promise<Product | null> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const product = mapProduct(data);

    const { data: logs, error: logsError } = await supabaseAdmin
      .from('meta_sync_log')
      .select('status, error, created_at')
      .eq('product_id', id)
      .order('created_at', { ascending: false })
      .limit(1);

    if (!logsError && logs && logs.length > 0) {
      const latestLog = logs[0];
      product.meta_sync_status = latestLog.status as Product['meta_sync_status'];
      product.meta_sync_error = latestLog.error || undefined;
      product.meta_last_synced_at = latestLog.created_at;
    } else if (!product.meta_sync_status) {
      product.meta_sync_status = 'pending';
      product.meta_sync_error = undefined;
      product.meta_last_synced_at = undefined;
    }

    return product;
  } catch (error) {
    console.error('[products] getProductById failed, returning null fallback:', error);
    return null;
  }
};

/**
 * Batch fetch for cart restore / shared-cart links: one query for N ids.
 * Only publicly sellable products are returned (not deleted, active).
 */
export const getProductsByIds = async (ids: string[]): Promise<Product[]> => {
  const cleanIds = Array.from(new Set((ids || []).filter(Boolean))).slice(0, 50);
  if (!cleanIds.length) return [];

  try {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
      .in('id', cleanIds)
      .is('deleted_at', null)
      .eq('is_active', true);

    if (error) throw error;
    if (!data || !data.length) return [];

    const products = data.map(mapProduct);
    return applyFlashSaleDiscounts(products);
  } catch (error) {
    console.error('[products] getProductsByIds failed, returning empty list:', error);
    return [];
  }
};

const ADMIN_LIST_SELECT = `
  id, name, slug, short_description, description, price, compare_price, cost, sku, barcode,
  category_id, stock, has_variants, is_service, is_featured, is_active,
  enable_swatches, show_swatches_on_archive, custom_badge_id, badge_enabled, tags,
  rating, reviews_count, sales_count, sort_order, variation_order, inventory_threshold,
  meta_sync_status, meta_sync_error, meta_last_synced_at,
  flash_sale_enabled, flash_sale_start_date, flash_sale_end_date,
  flash_sale_discount_type, flash_sale_discount_value,
  is_preorder, preorder_end_date, preorder_dispatch_date, preorder_limit,
  deleted_at, created_at, updated_at,
  product_images(id, product_id, url, alt, sort_order, is_primary, size, mime_type, created_at),
  product_variants(id, product_id, color, size, material, custom_option, custom_value, color_hex, price, compare_price, stock, stock_pool_id, sku, image_url, show_image_swatch, active, sort_order, inventory_threshold),
  categories!category_id(id, name, slug),
  product_categories(category_id, position, categories(id, name, slug))
`;

const fetchAdminProducts = async (): Promise<Product[]> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select(ADMIN_LIST_SELECT)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map((row) => mapProduct(row as unknown as DBProductRow));
  } catch (error) {
    console.error('[products] getAllProductsAdmin failed, returning empty fallback list:', error);
    return [];
  }
};

export const getAllProductsAdmin = async (): Promise<Product[]> => {
  if (typeof window !== 'undefined') return fetchAdminProducts();
  try {
    const { unstable_cache } = await import('next/cache');
    const cachedFn = unstable_cache(fetchAdminProducts, ['admin-products-list-v1'], {
      tags: ['products-admin'],
      revalidate: 60,
    });
    return await cachedFn();
  } catch {
    return fetchAdminProducts();
  }
};

/**
 * Lightweight product + variant picker for Order Editor / Admin pickers.
 * Avoids heavy description, categories, and product_categories joins (~15x smaller payload).
 */
export const getProductsPickerAdmin = async (): Promise<Product[]> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select(
        'id,name,slug,price,compare_price,cost,sku,barcode,stock,has_variants,is_service,is_active,created_at,updated_at,product_images(id,product_id,url,sort_order,is_primary),product_variants(id,product_id,color,size,material,custom_option,custom_value,color_hex,price,compare_price,stock,stock_pool_id,sku,image_url,active,sort_order)'
      )
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return ((data ?? []) as unknown as DBProductRow[]).map(mapProduct);
  } catch (error) {
    console.error('[products] getProductsPickerAdmin failed, returning empty fallback list:', error);
    return [];
  }
};

export const getProductsByCategoryId = async (categoryId: string): Promise<Product[]> => {
  try {
    const { data: catRelations, error: relError } = await staticSupabase
      .from('product_categories')
      .select('product_id, position')
      .eq('category_id', categoryId);

    if (relError) throw relError;

    const relProductIds = (catRelations || []).map(r => r.product_id);
    // per-category manual order position map (SSOT; decoupled from global sort_order)
    const positionMap = new Map<string, number | null>(
      (catRelations || []).map((r): [string, number | null] => [r.product_id, r.position ?? null])
    );

    let query = staticSupabase
      .from('products')
      .select('*, product_images(*), product_variants(*), product_modifiers(*), categories!category_id(*), product_categories(*, categories(*)), badges(*), size_guides(*)')
      .is('deleted_at', null)
      .eq('is_active', true);

    if (relProductIds.length > 0) {
      query = query.or(`category_id.eq.${categoryId},id.in.(${relProductIds.join(',')})`);
    } else {
      query = query.eq('category_id', categoryId);
    }

    const { data, error } = await query
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) throw error;
    const products = (data ?? []).map(mapProduct).map((p) => {
      // surface this category's manual position for applySort('manual', positions)
      const pos = positionMap.get(p.id);
      return typeof pos === 'number' ? { ...p, sort_order: pos } : p;
    });
    // order by per-category position (nulls last), stable tiebreaker newest→id
    products.sort((a, b) => {
      const pa = positionMap.get(a.id);
      const pb = positionMap.get(b.id);
      const oa = typeof pa === 'number' ? pa : Number.MAX_SAFE_INTEGER;
      const ob = typeof pb === 'number' ? pb : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      const ta = new Date(a.created_at || 0).getTime();
      const tb = new Date(b.created_at || 0).getTime();
      if (ta !== tb) return tb - ta;
      return a.id.localeCompare(b.id);
    });
    return applyFlashSaleDiscounts(products);
  } catch (err) {
    console.error('[Products Error Debug] getProductsByCategoryId failed:', err);
    return [];
  }
};
