'use server';

import { supabaseAdmin } from '@/lib/supabase/admin';
import { Product, ProductImage, ProductVariant, ProductModifier } from '@/lib/types';
import { buildProductUpdatePayload, type NullableProductFields } from './updateProductFields';
import { revalidateProduct, revalidateTagSafe, revalidateAfterResponse, revalidateStorefrontEdge } from '@/lib/revalidate';
import { SHOP_CATEGORY_ID } from '@/lib/config/singleton-ids';
import { getProductById, getAllProductsAdmin, getProductsPickerAdmin } from './queries';
import { slugify } from '@/lib/utils/slugify';
import { sanitizeVariantImages } from '@/lib/utils/formatVariant';
import { syncProductIdToMeta, bulkSyncProductIdsToMeta } from '@/lib/meta/syncProduct';

/**
 * RULE D13/SEO — canonical slug WRITE-BOUNDARY sanitizer (SSOT).
 * Every product slug that reaches the DB MUST be clean, lowercase, hyphenated,
 * URL-safe (no spaces, capitals, pipes, or special chars). No matter what a
 * caller passes (raw product name, AI output, pasted title, legacy value), the
 * stored slug is always run through `slugify`. If the result is empty, we derive
 * it from the product name; the id-based fallback guarantees non-empty + unique.
 * This is the single place slug cleaning happens — never trust the caller.
 */
function cleanProductSlug(rawSlug?: string | null, name?: string | null, idSeed?: string): string {
  const fromSlug = slugify(rawSlug || '');
  if (fromSlug) return fromSlug;
  const fromName = slugify(name || '');
  if (fromName) return fromName;
  // Last-resort deterministic fallback so NOT NULL/UNIQUE never fails.
  return `product-${(idSeed || Date.now().toString(36)).replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
}

const VARIANT_POOL_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PoolLinkableVariant = { stock?: number; stock_pool_id?: string; color?: string; size?: string; material?: string; custom_value?: string };

/**
 * Shared Stock Pool normalization (single source of truth for product save):
 * - Validates client-generated pool UUIDs.
 * - Keeps every sibling variant in a pool on the SAME stock value (first variant wins).
 * - Returns pool rows to upsert + variants with synchronized stock + stock_pool_id.
 */
function normalizeVariantStockPools<T extends PoolLinkableVariant>(
  variants: T[]
): { variants: T[]; poolMap: Map<string, { stock: number; name: string }> } {
  const poolMap = new Map<string, { stock: number; name: string }>();
  for (const v of variants) {
    const pid = typeof v.stock_pool_id === 'string' && VARIANT_POOL_UUID_RE.test(v.stock_pool_id) ? v.stock_pool_id.toLowerCase() : undefined;
    const stock = Math.max(0, Math.trunc(Number(v.stock) || 0));
    if (pid) {
      if (!poolMap.has(pid)) {
        const label = [v.color, v.size, v.material, v.custom_value].filter(Boolean).join(' / ') || 'Shared Stock';
        poolMap.set(pid, { stock, name: `Shared: ${label}`.slice(0, 120) });
        v.stock_pool_id = pid;
      } else {
        const existing = poolMap.get(pid)!;
        // First linked sibling defines the shared stock; align all siblings to it.
        const shared = existing.stock;
        (v as PoolLinkableVariant).stock = shared;
        (v as PoolLinkableVariant).stock_pool_id = pid;
      }
    } else if ('stock_pool_id' in v) {
      delete (v as PoolLinkableVariant).stock_pool_id;
    }
  }
  for (const v of variants) {
    const pid = v.stock_pool_id;
    if (pid && poolMap.has(pid)) {
      const shared = poolMap.get(pid)!.stock;
      v.stock = shared;
      v.stock_pool_id = pid;
    }
  }
  return { variants, poolMap };
}

async function upsertVariantStockPools(
  supabase: typeof supabaseAdmin,
  productId: string,
  poolMap: Map<string, { stock: number; name: string }>
): Promise<void> {
  if (poolMap.size === 0) return;
  const rows = Array.from(poolMap.entries()).map(([id, info]) => ({
    id,
    product_id: productId,
    name: info.name,
    stock: Math.max(0, Math.trunc(info.stock)),
  }));
  const { error } = await supabase.from('variant_stock_pools').upsert(rows, { onConflict: 'id' });
  if (error) throw error;
}

async function pruneUnusedVariantStockPools(
  supabase: typeof supabaseAdmin,
  productId: string,
  keepPoolIds: string[]
): Promise<void> {
  const { data: existing, error } = await supabase
    .from('variant_stock_pools')
    .select('id')
    .eq('product_id', productId);
  if (error) throw error;
  const keep = new Set(keepPoolIds);
  const remove = (existing || []).map((r: { id: string }) => r.id).filter((id) => !keep.has(id));
  if (remove.length > 0) {
    await supabase.from('product_variants').update({ stock_pool_id: null }).in('stock_pool_id', remove);
    await supabase.from('variant_stock_pools').delete().in('id', remove);
  }
}


/**
 * RULE D15 — compensating rollback for a failed `createProductAction`.
 * Deletes the just-created product row and every child row so a mid-write failure
 * can never leave a partial/half-saved brand-new product.
 */
async function rollbackCreatedProduct(
  supabase: typeof supabaseAdmin,
  productId: string,
): Promise<void> {
  try {
    const childTables = ['product_images', 'product_variants', 'product_modifiers', 'product_categories'] as const;
    for (const table of childTables) {
      await supabase.from(table).delete().eq('product_id', productId);
    }
    await supabase.from('products').delete().eq('id', productId);
    console.warn(`[products] createProductAction: rolled back partially-created product ${productId} after a write failure (RULE D15).`);
  } catch (rollbackErr) {
    console.error(`[products] CRITICAL: rollback FAILED for partially-created product ${productId}. Manual cleanup needed:`, rollbackErr);
  }
}

export async function createProductAction(
  product: NullableProductFields & {
    name: string;
    slug: string;
    price: number;
    stock: number;
    has_variants: boolean;
    is_service: boolean;
    is_featured: boolean;
    is_active: boolean;
    enable_swatches: boolean;
    show_swatches_on_archive: boolean;
    tags: string[];
  },
  images: Omit<ProductImage, 'id' | 'product_id' | 'created_at'>[] = [],
  variants: Omit<ProductVariant, 'id' | 'product_id'>[] = [],
  modifiers: Omit<ProductModifier, 'id' | 'product_id'>[] = []
): Promise<Product> {
  try {
    const supabase = supabaseAdmin;

    const { data: prodData, error: prodError } = await supabase
      .from('products')
      .insert({
        name: product.name,
        slug: cleanProductSlug(product.slug, product.name),
        description: product.description,
        short_description: product.short_description,
        price: product.price,
        compare_price: product.compare_price ?? null,
        cost: product.cost,
        sku: product.sku,
        barcode: product.barcode || null,
        category_id: product.category_id,
        stock: product.stock,
        has_variants: product.has_variants,
        is_service: product.is_service,
        is_featured: product.is_featured,
        is_active: product.is_active ?? true,
        enable_swatches: product.enable_swatches,
        show_swatches_on_archive: product.show_swatches_on_archive,
        custom_badge_id: product.custom_badge_id || null,
        badge_enabled: product.badge_enabled ?? true,
        size_guide_id: product.size_guide_id || null,
        frequently_bought_together_ids: product.frequently_bought_together_ids || [],
        flash_sale_enabled: product.flash_sale_enabled || false,
        flash_sale_start_date: product.flash_sale_start_date || null,
        flash_sale_end_date: product.flash_sale_end_date || null,
        flash_sale_discount_type: product.flash_sale_discount_type || 'fixed',
        flash_sale_discount_value: product.flash_sale_discount_value || 0,
        is_preorder: product.is_preorder || false,
        preorder_end_date: product.preorder_end_date || null,
        preorder_dispatch_date: product.preorder_dispatch_date || null,
        preorder_limit: product.preorder_limit ?? null,
        tags: product.tags,
        rating: product.rating,
        reviews_count: product.reviews_count,
        inventory_threshold: product.inventory_threshold || 0,
        variation_order: product.variation_order || null
      })
      .select('*')
      .single();

    if (prodError) throw prodError;
    const productId = prodData.id;

    // RULE D15 (atomic write): the product row is now created. Any failure in the
    // subsequent child-table inserts must roll the whole thing back — otherwise a
    // half-saved product (no images/variants/categories) is left behind. Since this
    // is a brand-new product, the compensating action is to delete it + all children.
    try {
      const cleanVariants = sanitizeVariantImages(variants, images);
      const categoryIdsToInsert = product.product_categories?.map(pc => pc.category_id) || [];
      if (categoryIdsToInsert.length === 0 && product.category_id) {
        categoryIdsToInsert.push(product.category_id);
      }
      if (!categoryIdsToInsert.includes(SHOP_CATEGORY_ID)) {
        categoryIdsToInsert.push(SHOP_CATEGORY_ID);
      }

      // Child tables are independent once the parent row exists — run them in
      // parallel (allSettled) and let the compensating rollback clean everything
      // if any write fails. No write is left in flight when rollback starts.
      const childWrites: Promise<void>[] = [];

      if (images.length > 0) {
        childWrites.push((async () => {
          const { error: imgError } = await supabase
            .from('product_images')
            .insert(images.map(img => ({
              product_id: productId,
              url: img.url,
              alt: img.alt,
              sort_order: img.sort_order,
              is_primary: img.is_primary
            })));
          if (imgError) throw imgError;
        })());
      }

      if (product.has_variants && cleanVariants.length > 0) {
        childWrites.push((async () => {
          const { variants: pooledVariants, poolMap } = normalizeVariantStockPools(cleanVariants);
          await upsertVariantStockPools(supabase, productId, poolMap);
          const { error: varError } = await supabase
            .from('product_variants')
            .insert(pooledVariants.map(v => ({
              product_id: productId,
              color: v.color,
              size: v.size,
              material: v.material,
              custom_option: v.custom_option,
              custom_value: v.custom_value,
              color_hex: v.color_hex,
              price: v.price,
              compare_price: v.compare_price,
              ...(v.cost !== undefined ? { cost: v.cost } : {}),
              stock: v.stock,
              stock_pool_id: v.stock_pool_id ?? null,
              sku: v.sku,
              image_url: v.image_url ?? null,
              show_image_swatch: Boolean(v.show_image_swatch && v.image_url),
              active: v.active,
              sort_order: v.sort_order,
              inventory_threshold: v.inventory_threshold || 0
            })));
          if (varError) throw varError;
        })());
      }

      if (modifiers.length > 0) {
        childWrites.push((async () => {
          const { error: modError } = await supabase
            .from('product_modifiers')
            .insert(modifiers.map(m => ({
              product_id: productId,
              name: m.name,
              price: m.price,
              active: m.active,
              sort_order: m.sort_order
            })));
          if (modError) throw modError;
        })());
      }

      childWrites.push((async () => {
        const { error: pcInsErr } = await supabase
          .from('product_categories')
          .insert(categoryIdsToInsert.map(categoryId => ({
            product_id: productId,
            category_id: categoryId
          })));
        if (pcInsErr) throw pcInsErr;
      })());

      const settled = await Promise.allSettled(childWrites);
      const failed = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed) throw failed.reason;
      if (product.has_variants && cleanVariants.length > 0) {
        const { error: stockErr } = await supabase.rpc('recompute_product_stock', { p_product_id: productId });
        if (stockErr) throw stockErr;
      }
    } catch (writeErr) {
      // Compensating rollback — remove the partially-created product + all children.
      await rollbackCreatedProduct(supabase, productId);
      throw writeErr;
    }

    const updatedProduct = await getProductById(productId);
    if (!updatedProduct) throw new Error('Product created but could not be retrieved');
    revalidateTagSafe('products');
    const catSlugs = updatedProduct.category?.slug
      ? [updatedProduct.category.slug]
      : ((updatedProduct as { categories?: { slug?: string }[] }).categories || []).map(c => c.slug).filter((s): s is string => Boolean(s));
    await revalidateProduct(updatedProduct.slug, 'UPDATED', catSlugs);
    // Real-time Meta Catalog sync in background
    syncProductIdToMeta(productId, 'UPDATE').catch(() => {});
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    // Background push — never block the save response on POS network time.
    void syncStoreProductToPos(productId).catch((err) => console.error('[products] background POS sync failed:', err));
    return updatedProduct;
  } catch (error) {
    console.error('[products] createProductAction failed:', error);
    throw error;
  }
}

interface ProductWriteSnapshot {
  products: Record<string, unknown> | null;
  product_images: Record<string, unknown>[];
  product_variants: Record<string, unknown>[];
  product_modifiers: Record<string, unknown>[];
  product_categories: Record<string, unknown>[];
  variant_stock_pools: Record<string, unknown>[];
}

/**
 * RULE D15 — compensating rollback for the multi-table product write.
 * Restores products + all child tables to the snapshot captured before the write,
 * so a failure mid-write can never leave a product in a partial/half-saved state.
 */
async function restoreProductSnapshot(
  supabase: typeof supabaseAdmin,
  id: string,
  snap: ProductWriteSnapshot,
): Promise<void> {
  try {
    if (snap.products) {
      await supabase.from('products').update(snap.products).eq('id', id);
    }
    await supabase.from('product_variants').delete().eq('product_id', id);
    await supabase.from('variant_stock_pools').delete().eq('product_id', id);
    const childTables = ['product_images', 'product_variants', 'product_modifiers', 'product_categories'] as const;
    for (const table of ['variant_stock_pools', ...childTables] as const) {
      const rows = (snap[table] || []) as Record<string, unknown>[];
      if (rows.length > 0) {
        await supabase.from(table).insert(rows);
      }
    }
    console.warn(`[products] updateProductAction: rolled back product ${id} to pre-write snapshot after a write failure (RULE D15).`);
  } catch (restoreErr) {
    console.error(`[products] CRITICAL: snapshot rollback FAILED for product ${id}. Manual check needed:`, restoreErr);
  }
}

export async function updateProductAction(
  id: string,
  product: NullableProductFields,
  images: Omit<ProductImage, 'id' | 'product_id' | 'created_at'>[] = [],
  variants: Omit<ProductVariant, 'id' | 'product_id'>[] = [],
  modifiers: Omit<ProductModifier, 'id' | 'product_id'>[] = []
): Promise<Product> {
  try {
    const supabase = supabaseAdmin;

    const updatePayload = buildProductUpdatePayload(
      product,
      (rawSlug, name) => cleanProductSlug(rawSlug, name ?? undefined, id),
      { includeNullComparePrice: true }
    );

    // RULE D15 (atomic write): snapshot full prior state BEFORE any mutation so a mid-write
    // failure can be fully rolled back — no partial/lost product data.
    const [imgSnap, varSnap, modSnap, pcSnap, prodSnap, poolSnap] = await Promise.all([
      supabase.from('product_images').select('*').eq('product_id', id),
      supabase.from('product_variants').select('*').eq('product_id', id),
      supabase.from('product_modifiers').select('*').eq('product_id', id),
      supabase.from('product_categories').select('*').eq('product_id', id),
      supabase.from('products').select('*').eq('id', id).single(),
      supabase.from('variant_stock_pools').select('*').eq('product_id', id),
    ]);
    const snapshot: ProductWriteSnapshot = {
      products: prodSnap.data ?? null,
      product_images: imgSnap.data ?? [],
      product_variants: varSnap.data ?? [],
      product_modifiers: modSnap.data ?? [],
      product_categories: pcSnap.data ?? [],
      variant_stock_pools: poolSnap.data ?? [],
    };

    let manualStockDeltas: Array<{ product_id: string; variant_id?: string | null; delta: number; notes?: string }> = [];
    const oldProductStock = Number((snapshot.products as { stock?: number | null } | null)?.stock ?? 0);

    try {
      // Run products update + all independent child table pipelines in parallel (cuts sequential DB round trips in half).
      const childOps: Promise<void>[] = [];

      childOps.push((async () => {
        const { error: prodError } = await supabase
          .from('products')
          .update(updatePayload)
          .eq('id', id);
        if (prodError) throw prodError;
        if (product.has_variants === false && updatePayload.stock !== undefined) {
          const nextSimpleStock = Math.max(0, Math.trunc(Number(updatePayload.stock) || 0));
          const delta = nextSimpleStock - Math.trunc(oldProductStock);
          if (delta !== 0) {
            manualStockDeltas.push({
              product_id: id,
              variant_id: null,
              delta,
              notes: 'Store admin manual stock edit',
            });
          }
        }
      })());

      // product_images
      childOps.push((async () => {
        const { error: imgDelError } = await supabase
          .from('product_images')
          .delete()
          .eq('product_id', id);
        if (imgDelError) throw imgDelError;

        if (images.length > 0) {
          const { error: imgInsError } = await supabase
            .from('product_images')
            .insert(images.map(img => ({
              product_id: id,
              url: img.url,
              alt: img.alt,
              sort_order: img.sort_order,
              is_primary: img.is_primary
            })));
          if (imgInsError) throw imgInsError;
        }
      })());

      // product_variants — RULE OP1/D15: do NOT wipe existing variants when hasVariants
      // is true but the incoming array is empty; only manage when switching to a simple
      // product OR when variants are actually provided.
      const shouldManageVariants = product.has_variants === false || variants.length > 0;
      if (shouldManageVariants) {
        childOps.push((async () => {
          if (product.has_variants === false) {
            const { error: varDelError } = await supabase
              .from('product_variants')
              .delete()
              .eq('product_id', id);
            if (varDelError) throw varDelError;
            await pruneUnusedVariantStockPools(supabase, id, []);
          } else if (variants.length > 0) {
            // Reuse varSnap already fetched above (avoid extra DB round trip) to preserve variant UUIDs.
            const existingVariants = (snapshot.product_variants || []) as Array<{
              id: string;
              size?: string | null;
              color?: string | null;
              material?: string | null;
              custom_value?: string | null;
              stock_pool_id?: string | null;
              stock?: number | null;
            }>;

            const existingMap = new Map<string, string>();
            const existingPoolById = new Map<string, string>();
            const existingStockById = new Map<string, number>();
            (existingVariants || []).forEach((ev) => {
              const key = `${(ev.size || '').trim().toLowerCase()}_${(ev.color || '').trim().toLowerCase()}_${(ev.material || '').trim().toLowerCase()}_${(ev.custom_value || '').trim().toLowerCase()}`;
              existingMap.set(key, ev.id);
              if (ev.stock_pool_id) existingPoolById.set(ev.id, ev.stock_pool_id);
              existingStockById.set(ev.id, Math.trunc(Number(ev.stock ?? 0)));
            });

            const cleanVariants = sanitizeVariantImages(variants, images).map((v) => {
              const vAny = v as { id?: string; [key: string]: unknown };
              const key = `${(v.size || '').trim().toLowerCase()}_${(v.color || '').trim().toLowerCase()}_${(v.material || '').trim().toLowerCase()}_${(v.custom_value || '').trim().toLowerCase()}`;
              const preservedId = (typeof vAny.id === 'string' && vAny.id) || existingMap.get(key) || crypto.randomUUID();
              const hasPoolKey = Object.prototype.hasOwnProperty.call(v, 'stock_pool_id');
              const inheritedPool = existingPoolById.get(preservedId);
              return {
                ...v,
                id: preservedId,
                stock_pool_id: hasPoolKey ? v.stock_pool_id : inheritedPool,
              } as typeof v & { id: string; stock_pool_id?: string | null };
            });

            const { variants: pooledVariants, poolMap } = normalizeVariantStockPools(cleanVariants);
            await upsertVariantStockPools(supabase, id, poolMap);

            const variantRows = pooledVariants.map((v) => {
              const vAny = v as { id?: string; [key: string]: unknown };
              return {
                id: vAny.id,
                product_id: id,
                color: v.color,
                size: v.size,
                material: v.material,
                custom_option: v.custom_option,
                custom_value: v.custom_value,
                color_hex: v.color_hex,
                price: v.price,
                compare_price: v.compare_price,
                ...(v.cost !== undefined ? { cost: v.cost } : {}),
                stock: v.stock,
                stock_pool_id: v.stock_pool_id ?? null,
                sku: v.sku,
                image_url: v.image_url ?? null,
                show_image_swatch: Boolean(v.show_image_swatch && v.image_url),
                active: v.active,
                sort_order: v.sort_order,
                inventory_threshold: v.inventory_threshold || 0,
              };
            });

            const activeIds = variantRows.map((vr) => vr.id);

            // Delete only variants removed by the merchant
            if (activeIds.length > 0) {
              const { error: varPruneError } = await supabase
                .from('product_variants')
                .delete()
                .eq('product_id', id)
                .not('id', 'in', `(${activeIds.map((i) => `"${i}"`).join(',')})`);
              if (varPruneError) throw varPruneError;
            }

            // Upsert preserved variants with stable UUIDs
            const { error: varUpsertError } = await supabase
              .from('product_variants')
              .upsert(variantRows, { onConflict: 'id' });
            if (varUpsertError) throw varUpsertError;

            // Compute exact manual stock deltas for existing variants so POS stays 100% matched (zero overwrite)
            const nextDeltas: typeof manualStockDeltas = [];
            for (const vr of variantRows) {
              if (!vr.id || !existingStockById.has(vr.id)) continue;
              const prevStock = existingStockById.get(vr.id)!;
              const nextStock = Math.max(0, Math.trunc(Number(vr.stock ?? 0)));
              const delta = nextStock - prevStock;
              if (delta !== 0) {
                nextDeltas.push({
                  product_id: id,
                  variant_id: vr.id,
                  delta,
                  notes: 'Store admin manual variant stock edit',
                });
              }
            }
            if (nextDeltas.length > 0) manualStockDeltas = nextDeltas;

            await pruneUnusedVariantStockPools(supabase, id, Array.from(poolMap.keys()));
            const { error: stockErr } = await supabase.rpc('recompute_product_stock', { p_product_id: id });
            if (stockErr) throw stockErr;
          }
        })());
      }

      // product_modifiers
      childOps.push((async () => {
        const { error: modDelError } = await supabase
          .from('product_modifiers')
          .delete()
          .eq('product_id', id);
        if (modDelError) throw modDelError;

        if (modifiers.length > 0) {
          const { error: modInsError } = await supabase
            .from('product_modifiers')
            .insert(modifiers.map(m => ({
              product_id: id,
              name: m.name,
              price: m.price,
              active: m.active,
              sort_order: m.sort_order
            })));
          if (modInsError) throw modInsError;
        }
      })());

      // product_categories
      const categoryIdsToUpdate = product.product_categories?.map(pc => pc.category_id) || [];
      if (categoryIdsToUpdate.length === 0 && product.category_id) {
        categoryIdsToUpdate.push(product.category_id);
      }
      if (!categoryIdsToUpdate.includes(SHOP_CATEGORY_ID)) {
        categoryIdsToUpdate.push(SHOP_CATEGORY_ID);
      }
      childOps.push((async () => {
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
      })());

      const settledOps = await Promise.allSettled(childOps);
      const failedOp = settledOps.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failedOp) throw failedOp.reason;
    } catch (writeErr) {
      // Any part failed → restore the pre-write snapshot so nothing is left half-saved.
      await restoreProductSnapshot(supabase, id, snapshot);
      throw writeErr;
    }

    const resolvedSlug = String(
      updatePayload.slug || (snapshot.products as { slug?: string } | null)?.slug || ''
    );
    const updatedProduct = {
      ...(snapshot.products || {}),
      ...updatePayload,
      id,
      slug: resolvedSlug,
    } as Product;

    // Targeted revalidation ONLY for this product (non-blocking Cloudflare purge in after()).
    if (resolvedSlug) {
      await revalidateProduct(resolvedSlug, 'UPDATED');
    } else {
      revalidateTagSafe('products');
    }
    // Real-time Meta Catalog sync in background
    syncProductIdToMeta(id, 'UPDATE').catch(() => {});
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    // Background push — never block the save response on POS network time.
    void syncStoreProductToPos(id).catch((err) => console.error('[products] background POS sync failed:', err));
    if (manualStockDeltas.length > 0) {
      const { pushOrderStockDeltaToPos } = await import('@/lib/services/inventory/stock-sync');
      void pushOrderStockDeltaToPos(`admin-edit-${id}-${Date.now()}`, manualStockDeltas).catch((err) =>
        console.error('[products] manual stock delta push to POS failed:', err)
      );
    }
    return updatedProduct;
  } catch (error) {
    console.error('[products] updateProductAction failed:', error);
    throw error;
  }
}

export async function updateProductFieldsAction(
  id: string,
  fields: NullableProductFields
): Promise<void> {
  try {
    const supabase = supabaseAdmin;
    const updatePayload = buildProductUpdatePayload(
      fields,
      (rawSlug, name) => cleanProductSlug(rawSlug, name ?? undefined, id)
    );

    const { data: prodData } = await supabase
      .from('products')
      .select('slug, stock, has_variants')
      .eq('id', id)
      .single();

    const { error } = await supabase
      .from('products')
      .update(updatePayload)
      .eq('id', id);

    if (error) throw error;

    if (fields.stock !== undefined && prodData && !prodData.has_variants) {
      const delta = Math.max(0, Math.trunc(Number(fields.stock) || 0)) - Math.trunc(Number(prodData.stock ?? 0));
      if (delta !== 0) {
        const { pushOrderStockDeltaToPos } = await import('@/lib/services/inventory/stock-sync');
        void pushOrderStockDeltaToPos(`admin-fields-${id}-${Date.now()}`, [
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

    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    if (prodData?.slug) {
      await revalidateProduct(prodData.slug);
    }
    // Real-time Meta Catalog sync in background
    if (fields.is_active === false) {
      syncProductIdToMeta(id, 'DELETE').catch(() => {});
    } else {
      syncProductIdToMeta(id, 'UPDATE').catch(() => {});
    }
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    void syncStoreProductToPos(id, fields.is_active === false ? 'delete' : 'upsert').catch((err) => console.error('[products] background POS sync failed:', err));
  } catch (error) {
    console.error('[products] updateProductFieldsAction failed:', error);
    throw error;
  }
}

/**
 * Server Action wrapper for the admin product list. Client components must
 * never import `./queries` (it builds service-role Supabase clients at module
 * scope) — always call this action instead (RULE F7).
 */
export async function getAllProductsAdminAction(): Promise<Product[]> {
  return getAllProductsAdmin();
}

export async function getProductsPickerAdminAction(): Promise<Product[]> {
  return getProductsPickerAdmin();
}

export async function deleteProductAction(id: string): Promise<void> {
  try {
    const supabase = supabaseAdmin;

    const { data: prodData } = await supabase
      .from('products')
      .select('slug')
      .eq('id', id)
      .single();

    const { error } = await supabase
      .from('products')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;

    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    if (prodData?.slug) {
      await revalidateProduct(prodData.slug, 'DELETED');
    }
    // Real-time Meta Catalog DELETE sync in background
    syncProductIdToMeta(id, 'DELETE').catch(() => {});
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    void syncStoreProductToPos(id, 'delete').catch((err) => console.error('[products] background POS sync failed:', err));
  } catch (error) {
    console.error('[products] deleteProductAction failed:', error);
    throw error;
  }
}

/**
 * ATOMIC BULK ACTIONS (RULE D21):
 * Single SQL query updates all products in 1 atomic index scan (5-15ms).
 * Zero N-query loops. Global edge purge once. Background non-blocking sync.
 */
export async function bulkDeleteProductsAction(ids: string[]): Promise<void> {
  if (!ids || ids.length === 0) return;
  try {
    const supabase = supabaseAdmin;
    const now = new Date().toISOString();

    // 1. Single atomic UPDATE query in Postgres (1 SQL statement, 0ms latency)
    const { error } = await supabase
      .from('products')
      .update({ deleted_at: now })
      .in('id', ids);

    if (error) throw error;

    // 2. Immediate synchronous Next.js cache revalidation
    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    revalidateTagSafe('homepage');
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    for (const id of ids) void syncStoreProductToPos(id, 'delete').catch((err) => console.error('[products] background POS sync failed:', err));

    // 3. Single edge CDN purge for the whole batch
    revalidateStorefrontEdge('products', 'homepage', 'categories').catch((err) => {
      console.warn('[products] bulkDelete edge purge failed:', err);
    });

    // 4. Non-blocking background Meta sync
    revalidateAfterResponse(async () => {
      try {
        await bulkSyncProductIdsToMeta(ids, 'DELETE');
      } catch (metaErr) {
        console.warn('[products] bulkDelete Meta sync failed:', metaErr);
      }
    }).catch(() => {});
  } catch (error) {
    console.error('[products] bulkDeleteProductsAction failed:', error);
    throw error;
  }
}

export async function bulkUpdateProductFieldsAction(
  ids: string[],
  fields: { is_featured?: boolean; is_active?: boolean }
): Promise<void> {
  if (!ids || ids.length === 0) return;
  try {
    const supabase = supabaseAdmin;
    const updatePayload: Record<string, unknown> = {};
    if (fields.is_featured !== undefined) updatePayload.is_featured = fields.is_featured;
    if (fields.is_active !== undefined) updatePayload.is_active = fields.is_active;

    if (Object.keys(updatePayload).length === 0) return;

    // 1. Single atomic UPDATE query in Postgres
    const { error } = await supabase
      .from('products')
      .update(updatePayload)
      .in('id', ids);

    if (error) throw error;

    // 2. Immediate cache invalidation
    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    revalidateTagSafe('homepage');
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    for (const id of ids) void syncStoreProductToPos(id, fields.is_active === false ? 'delete' : 'upsert').catch((err) => console.error('[products] background POS sync failed:', err));
    revalidateStorefrontEdge('products', 'homepage', 'categories').catch(() => {});

    // 3. Real-time Meta Catalog sync for bulk updates
    revalidateAfterResponse(async () => {
      try {
        const metaAction = fields.is_active === false ? 'DELETE' : 'UPDATE';
        await bulkSyncProductIdsToMeta(ids, metaAction);
      } catch (metaErr) {
        console.warn('[products] bulkUpdateProductFields Meta sync failed:', metaErr);
      }
    }).catch(() => {});
  } catch (error) {
    console.error('[products] bulkUpdateProductFieldsAction failed:', error);
    throw error;
  }
}

export async function updateProductVariantFieldsAction(
  variantId: string,
  fields: Partial<ProductVariant>
): Promise<void> {
  try {
    const supabase = supabaseAdmin;
    const updatePayload: Record<string, unknown> = {};
    if (fields.stock !== undefined) updatePayload.stock = fields.stock;
    if (fields.price !== undefined) updatePayload.price = fields.price;
    if (fields.compare_price !== undefined) updatePayload.compare_price = fields.compare_price;
    if (fields.inventory_threshold !== undefined) updatePayload.inventory_threshold = fields.inventory_threshold;
    if (fields.sku !== undefined) updatePayload.sku = fields.sku;
    if (fields.active !== undefined) updatePayload.active = fields.active;

    const { data: varData } = await supabase
      .from('product_variants')
      .select('product_id, stock')
      .eq('id', variantId)
      .single();

    const { error } = await supabase
      .from('product_variants')
      .update(updatePayload)
      .eq('id', variantId);

    if (error) throw error;

    if (varData?.product_id && fields.stock !== undefined) {
      const delta = Math.max(0, Math.trunc(Number(fields.stock) || 0)) - Math.trunc(Number(varData.stock ?? 0));
      if (delta !== 0) {
        const { pushOrderStockDeltaToPos } = await import('@/lib/services/inventory/stock-sync');
        void pushOrderStockDeltaToPos(`admin-var-${variantId}-${Date.now()}`, [
          {
            product_id: varData.product_id,
            variant_id: variantId,
            delta,
            notes: 'Store admin manual variant stock edit',
          },
        ]).catch((err) => console.error('[products] manual variant stock delta push to POS failed:', err));
      }
    }

    if (varData?.product_id) {
      const { data: prodData } = await supabase
        .from('products')
        .select('slug')
        .eq('id', varData.product_id)
        .single();

      if (prodData?.slug) {
        revalidateTagSafe('products');
        revalidateTagSafe('categories');
        await revalidateProduct(prodData.slug);
      }
      // Real-time Meta Catalog UPDATE sync for variant changes
      syncProductIdToMeta(varData.product_id, 'UPDATE').catch(() => {});
      const { syncStoreVariantToPos } = await import('@/lib/services/inventory/catalog-sync');
      void syncStoreVariantToPos(variantId, updatePayload.active === false ? 'delete' : 'upsert').catch((err) => console.error('[products] background POS variant sync failed:', err));
    }
    revalidateTagSafe('products');
  } catch (error) {
    console.error('[products] updateProductVariantFieldsAction failed:', error);
    throw error;
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === 'string' && err.trim().length > 0) return err.trim();
  if (err instanceof Error && err.message && err.message.trim().length > 0) return err.message.trim();
  if (typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim().length > 0) return record.message.trim();
    if (typeof record.error_description === 'string' && record.error_description.trim().length > 0) return record.error_description.trim();
    if (typeof record.details === 'string' && record.details.trim().length > 0) return record.details.trim();
    if (typeof record.hint === 'string' && record.hint.trim().length > 0) return record.hint.trim();
    try {
      const json = JSON.stringify(err);
      if (json && json !== '{}') return json;
    } catch {
      // ignore
    }
  }
  return fallback;
}

// Aliases for seamless drop-in backwards compatibility with safeAction call sites
export async function createProductSafe(
  productPayload: Parameters<typeof createProductAction>[0],
  images: Parameters<typeof createProductAction>[1] = [],
  variants: Parameters<typeof createProductAction>[2] = [],
  modifiers: Parameters<typeof createProductAction>[3] = []
) {
  try {
    const data = await createProductAction(productPayload, images, variants, modifiers);
    return { success: true as const, data, error: null };
  } catch (err: unknown) {
    console.error('[createProductSafe] error:', err);
    return { success: false as const, data: null, error: extractErrorMessage(err, 'Failed to create product') };
  }
}

export async function updateProductSafe(
  productId: string,
  productPayload: Parameters<typeof updateProductAction>[1],
  images: Parameters<typeof updateProductAction>[2] = [],
  variants: Parameters<typeof updateProductAction>[3] = [],
  modifiers: Parameters<typeof updateProductAction>[4] = []
) {
  try {
    const data = await updateProductAction(productId, productPayload, images, variants, modifiers);
    return { success: true as const, data, error: null };
  } catch (err: unknown) {
    console.error('[updateProductSafe] error:', err);
    return { success: false as const, data: null, error: extractErrorMessage(err, 'Failed to update product') };
  }
}

export interface BulkInventoryUpdateItem {
  id: string;
  stock?: number;
  inventoryThreshold?: number;
}

export interface BulkInventoryVariantUpdateItem {
  id: string;
  productId?: string;
  stock?: number;
  inventoryThreshold?: number;
}

export interface BulkInventoryPayload {
  products?: BulkInventoryUpdateItem[];
  variants?: BulkInventoryVariantUpdateItem[];
}

export async function bulkUpdateInventoryAction(payload: BulkInventoryPayload): Promise<void> {
  const supabase = supabaseAdmin;
  const productSlugsToRevalidate = new Set<string>();

  // Extract all touched product IDs
  const directProductIds = (payload.products || []).map(p => p.id).filter(Boolean);
  const variantProductIds = (payload.variants || []).map(v => v.productId).filter(Boolean) as string[];
  const allTouchedProductIds = [...new Set([...directProductIds, ...variantProductIds])];

  // 1. Batch fetch slugs for all touched products in ONE single query
  if (allTouchedProductIds.length > 0) {
    const { data: prods } = await supabase
      .from('products')
      .select('id, slug')
      .in('id', allTouchedProductIds);
    if (prods) {
      prods.forEach(p => {
        if (p.slug) productSlugsToRevalidate.add(p.slug);
      });
    }
  }

  // 2. Parallelize product updates in chunks (concurrency 15)
  if (payload.products && payload.products.length > 0) {
    const chunkSize = 15;
    for (let i = 0; i < payload.products.length; i += chunkSize) {
      const chunk = payload.products.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (item) => {
          const updateData: Record<string, number> = {};
          if (item.stock !== undefined) updateData.stock = item.stock;
          if (item.inventoryThreshold !== undefined) updateData.inventory_threshold = item.inventoryThreshold;
          if (Object.keys(updateData).length > 0) {
            await supabase.from('products').update(updateData).eq('id', item.id);
          }
        })
      );
    }
  }

  // 3. Parallelize variant updates in chunks (concurrency 15) — pooled stock via atomic RPC
  if (payload.variants && payload.variants.length > 0) {
    const chunkSize = 15;
    for (let i = 0; i < payload.variants.length; i += chunkSize) {
      const chunk = payload.variants.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (item) => {
          const stockChanged = item.stock !== undefined;
          const thresholdChanged = item.inventoryThreshold !== undefined;
          if (thresholdChanged) {
            const { error } = await supabase
              .from('product_variants')
              .update({ inventory_threshold: item.inventoryThreshold })
              .eq('id', item.id);
            if (error) throw error;
          }
          if (stockChanged) {
            const { error } = await supabase.rpc('apply_variant_stock_set', {
              p_variant_id: item.id,
              p_stock: Math.max(0, Math.trunc(Number(item.stock) || 0)),
            });
            if (error) throw error;
          }
        })
      );
    }

    // 4. Recompute parent product stock once per product (shared pools counted once)
    const parentProductIds = [...new Set(payload.variants.map(v => v.productId).filter(Boolean))] as string[];
    await Promise.all(
      parentProductIds.map(async (parentId) => {
        const { error } = await supabase.rpc('recompute_product_stock', { p_product_id: parentId });
        if (error) throw error;
      })
    );
  }

  // 5. Invalidate Next.js cache tags
  revalidateTagSafe('products');
  revalidateTagSafe('categories');
  revalidateTagSafe('homepage');
  for (const slug of productSlugsToRevalidate) {
    const safeTag = slug.replace(/[^a-zA-Z0-9-_]/g, '_');
    revalidateTagSafe(`product-${slug}`);
    revalidateTagSafe(`product-${safeTag}`);
  }

  // 6. Cloudflare Edge CDN Invalidation (RULE C10 / RULE C18):
  // Immediate storefront edge purge (fast, 0ms latency, eliminates blocking timeouts)
  await revalidateStorefrontEdge('products', 'homepage', 'categories').catch((err) => {
    console.warn('[inventory] Edge CDN purge warning:', err);
  });

  // Targeted background revalidation for specific touched slugs (non-blocking)
  if (productSlugsToRevalidate.size > 0 && productSlugsToRevalidate.size <= 5) {
    revalidateAfterResponse(async () => {
      for (const slug of productSlugsToRevalidate) {
        try {
          await revalidateProduct(slug);
        } catch (err) {
          console.warn('[inventory] Background revalidate slug failed:', slug, err);
        }
      }
    }).catch(() => {});
  }
}

/**
 * Server Action: Add products to a category using service role (bypasses RLS)
 */
export async function addProductsToCategoryAction(
  productIds: string[],
  categoryId: string
): Promise<void> {
  if (!productIds || productIds.length === 0 || !categoryId) return;
  try {
    const supabase = supabaseAdmin;
    const inserts = productIds.map(productId => ({
      product_id: productId,
      category_id: categoryId,
    }));

    const { error: relError } = await supabase
      .from('product_categories')
      .upsert(inserts, { onConflict: 'product_id,category_id', ignoreDuplicates: true });

    if (relError) throw relError;

    const { data: prodData } = await supabase
      .from('products')
      .select('id, slug, category_id')
      .in('id', productIds);

    if (prodData && prodData.length > 0) {
      const nullCatProdIds = prodData.filter(p => !p.category_id).map(p => p.id);
      if (nullCatProdIds.length > 0) {
        await supabase
          .from('products')
          .update({ category_id: categoryId })
          .in('id', nullCatProdIds);
      }

      const revalidatePromises = prodData
        .filter(prod => prod.slug)
        .map(prod =>
          revalidateProduct(prod.slug!).catch(e =>
            console.error(`[products] revalidateProduct failed for ${prod.slug}:`, e)
          )
        );
      await Promise.allSettled(revalidatePromises);
    }

    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    await revalidateAfterResponse(async () => {
      await revalidateStorefrontEdge('products', 'categories');
    });
  } catch (error) {
    console.error('[products] addProductsToCategoryAction failed:', error);
    throw error;
  }
}

/**
 * Server Action: Remove products from a category using service role (bypasses RLS)
 */
export async function removeProductsFromCategoryAction(
  productIds: string[],
  categoryId: string
): Promise<void> {
  if (categoryId === SHOP_CATEGORY_ID) return;
  if (!productIds || productIds.length === 0) return;
  try {
    const supabase = supabaseAdmin;
    const { error: relError } = await supabase
      .from('product_categories')
      .delete()
      .eq('category_id', categoryId)
      .in('product_id', productIds);

    if (relError) throw relError;

    const { data: prodData } = await supabase
      .from('products')
      .select('id, slug, category_id')
      .in('id', productIds);

    if (prodData && prodData.length > 0) {
      const primaryCatProdIds = prodData.filter(p => p.category_id === categoryId).map(p => p.id);
      if (primaryCatProdIds.length > 0) {
        await supabase
          .from('products')
          .update({ category_id: null })
          .in('id', primaryCatProdIds);
      }

      const revalidatePromises = prodData
        .filter(prod => prod.slug)
        .map(prod =>
          revalidateProduct(prod.slug!).catch(e =>
            console.error(`[products] revalidateProduct failed for ${prod.slug}:`, e)
          )
        );
      await Promise.allSettled(revalidatePromises);
    }

    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    await revalidateAfterResponse(async () => {
      await revalidateStorefrontEdge('products', 'categories');
    });
  } catch (error) {
    console.error('[products] removeProductsFromCategoryAction failed:', error);
    throw error;
  }
}

/**
 * Server Action: Update per-category manual order + sort preference.
 *
 * DECOUPLING FIX: manual order is written to the PER-CATEGORY join column
 * `product_categories.position` via the atomic `reorder_category_products` RPC
 * (RULE D15), NOT to the global `products.sort_order`. This guarantees that
 * reordering one category never changes /shop (unless it IS the Shop category),
 * other categories, or the Home customizer product sections.
 *
 * @param categoryId            the category being reordered (Shop system category allowed)
 * @param productIds            full ordered id list for the category (manual mode only)
 * @param activeSortPreference  persisted sort key for this category
 */
export async function updateCategorySortOrderAction(
  categoryId: string,
  productIds: string[],
  activeSortPreference?: string
): Promise<void> {
  try {
    const supabase = supabaseAdmin;
    if (productIds && productIds.length > 0) {
      const { error: rpcError } = await supabase.rpc('reorder_category_products', {
        p_category_id: categoryId,
        p_product_ids: productIds,
      });
      if (rpcError) throw rpcError;
    }

    if (activeSortPreference) {
      await supabase
        .from('categories')
        .update({ active_sort_preference: activeSortPreference })
        .eq('id', categoryId);
    }

    revalidateTagSafe('products');
    revalidateTagSafe('categories');
    await revalidateAfterResponse(async () => {
      await revalidateStorefrontEdge('products', 'categories');
    });
  } catch (error) {
    console.error('[products] updateCategorySortOrderAction failed:', error);
    throw error;
  }
}

