import { Product } from '@/lib/types';
import { SHOP_CATEGORY_ID } from '@/lib/config/singleton-ids';
import { revalidateProduct, revalidateTagSafe, revalidateAfterResponse } from '@/lib/revalidate';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { slugify } from '@/lib/utils/slugify';

export type NullableProductFields = {
  [K in keyof Product]?: Product[K] | null;
};

export function buildProductUpdatePayload(
  fields: NullableProductFields,
  resolveSlug: (rawSlug: string, name?: string | null) => string | undefined,
  options: { includeNullComparePrice?: boolean } = {}
): Record<string, unknown> {
  const updatePayload: Record<string, unknown> = {};
  if (fields.name !== undefined) updatePayload.name = fields.name;
  if (fields.slug !== undefined) {
    const clean = resolveSlug(fields.slug || '', fields.name);
    if (clean) updatePayload.slug = clean;
  }
  if (fields.description !== undefined) updatePayload.description = fields.description || null;
  if (fields.short_description !== undefined) updatePayload.short_description = fields.short_description || null;
  if (fields.price !== undefined) updatePayload.price = fields.price;
  if (options.includeNullComparePrice) {
    updatePayload.compare_price = fields.compare_price ?? null;
  } else if (fields.compare_price !== undefined) {
    updatePayload.compare_price = fields.compare_price ?? null;
  }
  if (fields.cost !== undefined) updatePayload.cost = fields.cost;
  if (fields.sku !== undefined) updatePayload.sku = fields.sku || null;
  if (fields.barcode !== undefined) updatePayload.barcode = fields.barcode || null;
  if (fields.category_id !== undefined) updatePayload.category_id = fields.category_id || null;
  if (fields.stock !== undefined) updatePayload.stock = fields.stock;
  if (fields.has_variants !== undefined) updatePayload.has_variants = fields.has_variants;
  if (fields.is_service !== undefined) updatePayload.is_service = fields.is_service;
  if (fields.is_featured !== undefined) updatePayload.is_featured = fields.is_featured;
  if (fields.is_active !== undefined) updatePayload.is_active = fields.is_active;
  if (fields.enable_swatches !== undefined) updatePayload.enable_swatches = fields.enable_swatches;
  if (fields.show_swatches_on_archive !== undefined) updatePayload.show_swatches_on_archive = fields.show_swatches_on_archive;
  if (fields.custom_badge_id !== undefined) updatePayload.custom_badge_id = fields.custom_badge_id || null;
  if (fields.badge_enabled !== undefined) updatePayload.badge_enabled = fields.badge_enabled;
  if (fields.size_guide_id !== undefined) updatePayload.size_guide_id = fields.size_guide_id || null;
  if (fields.frequently_bought_together_ids !== undefined) updatePayload.frequently_bought_together_ids = fields.frequently_bought_together_ids;
  if (fields.flash_sale_enabled !== undefined) updatePayload.flash_sale_enabled = fields.flash_sale_enabled;
  if (fields.flash_sale_start_date !== undefined) updatePayload.flash_sale_start_date = fields.flash_sale_start_date || null;
  if (fields.flash_sale_end_date !== undefined) updatePayload.flash_sale_end_date = fields.flash_sale_end_date || null;
  if (fields.flash_sale_discount_type !== undefined) updatePayload.flash_sale_discount_type = fields.flash_sale_discount_type;
  if (fields.flash_sale_discount_value !== undefined) updatePayload.flash_sale_discount_value = fields.flash_sale_discount_value;
  if (fields.is_preorder !== undefined) updatePayload.is_preorder = fields.is_preorder;
  if (fields.preorder_end_date !== undefined) updatePayload.preorder_end_date = fields.preorder_end_date || null;
  if (fields.preorder_dispatch_date !== undefined) updatePayload.preorder_dispatch_date = fields.preorder_dispatch_date || null;
  if (fields.preorder_limit !== undefined) updatePayload.preorder_limit = fields.preorder_limit ?? null;
  if (fields.tags !== undefined) updatePayload.tags = fields.tags;
  if (fields.rating !== undefined) updatePayload.rating = fields.rating;
  if (fields.reviews_count !== undefined) updatePayload.reviews_count = fields.reviews_count;
  if (fields.inventory_threshold !== undefined) updatePayload.inventory_threshold = fields.inventory_threshold;
  if (fields.variation_order !== undefined) updatePayload.variation_order = fields.variation_order;
  if (fields.sort_order !== undefined) updatePayload.sort_order = fields.sort_order;
  return updatePayload;
}

export const updateProductFields = async (
  id: string,
  fields: NullableProductFields
): Promise<void> => {
  try {
    const supabase = supabaseAdmin;
    // Write-boundary slug sanitize (SSOT) — never store spaces/caps/pipes.
    const updatePayload = buildProductUpdatePayload(fields, (rawSlug, name) => (
      slugify(rawSlug) || slugify(name || '') || undefined
    ));

    const { data: prodData } = await supabase
      .from('products')
      .select('slug, stock, has_variants')
      .eq('id', id)
      .maybeSingle();

    const { error } = await supabase
      .from('products')
      .update(updatePayload)
      .eq('id', id);

    if (error) throw error;

    if (fields.stock !== undefined && prodData && !prodData.has_variants) {
      const delta = Math.max(0, Math.trunc(Number(fields.stock) || 0)) - Math.trunc(Number(prodData.stock ?? 0));
      if (delta !== 0) {
        const { pushOrderStockDeltaToPos } = await import('@/lib/services/inventory/stock-sync');
        void pushOrderStockDeltaToPos(`admin-field-${id}-${Date.now()}`, [
          { product_id: id, variant_id: null, delta, notes: 'Store admin manual stock edit' },
        ]).catch((err) => console.error('[products] manual stock delta push to POS failed:', err));
      }
    }

    if (fields.product_categories !== undefined || fields.category_id !== undefined) {
      const categoryIdsToUpdate = fields.product_categories?.map(pc => pc.category_id) || [];
      if (categoryIdsToUpdate.length === 0 && fields.category_id) {
        categoryIdsToUpdate.push(fields.category_id);
      }
      if (!categoryIdsToUpdate.includes(SHOP_CATEGORY_ID)) {
        categoryIdsToUpdate.push(SHOP_CATEGORY_ID);
      }

      const { error: pcDelError } = await supabase
        .from('product_categories')
        .delete()
        .eq('product_id', id);
      if (pcDelError) throw pcDelError;

      if (categoryIdsToUpdate.length > 0) {
        const { error: pcInsError } = await supabase
          .from('product_categories')
          .insert(categoryIdsToUpdate.map(categoryId => ({
            product_id: id,
            category_id: categoryId
          })));
        if (pcInsError) throw pcInsError;
      }
    }

    try {
      const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
      await syncStoreProductToPos(id, fields.is_active === false ? 'delete' : 'upsert');
    } catch (syncErr) {
      console.warn('[products] non-blocking POS sync skipped in updateProductFields:', syncErr);
    }
    if (prodData?.slug) {
      const slug = prodData.slug;
      revalidateTagSafe('products');
      await revalidateAfterResponse(async () => {
        await revalidateProduct(slug);
      });
    } else {
      revalidateTagSafe('products');
    }
  } catch (error) {
    console.error('[products] updateProductFields failed:', error);
    throw error;
  }
};

