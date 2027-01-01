import { ProductVariant } from '@/lib/types';
import { revalidateProduct, revalidateTagSafe, revalidateAfterResponse } from '@/lib/revalidate';
import { staticSupabase } from './mappers';

export const updateProductVariantFields = async (
  variantId: string,
  fields: Partial<ProductVariant>
): Promise<void> => {
  try {
    const supabase = staticSupabase;
    const updatePayload: Record<string, unknown> = {};
    if (fields.price !== undefined) updatePayload.price = fields.price;
    if (fields.compare_price !== undefined) updatePayload.compare_price = fields.compare_price;
    if (fields.inventory_threshold !== undefined) updatePayload.inventory_threshold = fields.inventory_threshold;
    if (fields.sku !== undefined) updatePayload.sku = fields.sku;
    if (fields.active !== undefined) updatePayload.active = fields.active;
    if ('stock_pool_id' in fields) updatePayload.stock_pool_id = fields.stock_pool_id || null;

    const { data: varData } = await supabase
      .from('product_variants')
      .select('product_id, stock_pool_id, stock')
      .eq('id', variantId)
      .single();

    if (Object.keys(updatePayload).length > 0) {
      const { error } = await supabase
        .from('product_variants')
        .update(updatePayload)
        .eq('id', variantId);
      if (error) throw error;
    }

    let pooledStockChanged = false;
    let variantStockDelta = 0;
    if (fields.stock !== undefined) {
      const nextStock = Math.max(0, Math.trunc(Number(fields.stock) || 0));
      variantStockDelta = nextStock - Math.trunc(Number(varData?.stock ?? 0));
      const { error } = await supabase.rpc('apply_variant_stock_set', {
        p_variant_id: variantId,
        p_stock: nextStock,
      });
      if (error) throw error;
      pooledStockChanged = true;
    }
    if ('stock_pool_id' in fields || pooledStockChanged) {
      if (varData?.product_id) {
        const { error } = await supabase.rpc('recompute_product_stock', { p_product_id: varData.product_id });
        if (error) throw error;
      }
    }

    const { syncStoreVariantToPos, syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    if (fields.active === false) {
      await syncStoreVariantToPos(variantId, 'delete');
    } else if ('stock_pool_id' in fields && varData?.product_id) {
      // Linking/unlinking changes sibling stock payloads too — push full product catalog.
      await syncStoreProductToPos(varData.product_id);
    } else {
      await syncStoreVariantToPos(variantId, 'upsert');
    }
    if (pooledStockChanged && varData?.product_id) {
      if (variantStockDelta !== 0) {
        const { pushOrderStockDeltaToPos } = await import('@/lib/services/inventory/stock-sync');
        void pushOrderStockDeltaToPos(`admin-var-${variantId}-${Date.now()}`, [
          {
            product_id: varData.product_id,
            variant_id: variantId,
            delta: variantStockDelta,
            notes: 'Store admin manual variant stock edit',
          },
        ]).catch((err) => console.error('[products] manual variant stock delta push to POS failed:', err));
      }
      const { data: sibs } = await supabase
        .from('product_variants')
        .select('id, stock_pool_id')
        .eq('product_id', varData.product_id);
      const linkedSibs = (sibs || []).filter((s: { id: string; stock_pool_id?: string | null }) => s.id !== variantId && s.stock_pool_id);
      if (linkedSibs.length > 0) {
        await syncStoreProductToPos(varData.product_id);
      }
    }

    if (varData?.product_id) {
      const { data: prodData } = await supabase
        .from('products')
        .select('slug')
        .eq('id', varData.product_id)
        .single();

      if (prodData?.slug) {
        const slug = prodData.slug;
        await revalidateAfterResponse(async () => {
          await revalidateProduct(slug);
        });
      }
    }
    revalidateTagSafe('products');
  } catch (error) {
    console.error('[products] updateProductVariantFields failed:', error);
    throw error;
  }
};

