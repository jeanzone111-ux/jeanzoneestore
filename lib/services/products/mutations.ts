import { Product, ProductImage, ProductVariant, ProductModifier } from '@/lib/types';
import { buildProductUpdatePayload, type NullableProductFields } from './updateProductFields';
import { SHOP_CATEGORY_ID } from '@/lib/config/singleton-ids';
import { revalidateProduct, revalidateTagSafe, revalidateAfterResponse } from '@/lib/revalidate';
import { safeAction } from '@/lib/utils/serverAction';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getProductById } from './queries';
import { slugify } from '@/lib/utils/slugify';

/** Write-boundary slug sanitizer (SSOT) — always clean, lowercase, URL-safe. */
const cleanSlug = (rawSlug?: string | null, name?: string | null): string =>
  slugify(rawSlug || '') || slugify(name || '') || `product-${Date.now().toString(36)}`;

export const createProduct = async (
  product: NullableProductFields & { name: string; slug: string; price: number; stock: number; has_variants: boolean; is_service: boolean; is_featured: boolean; is_active: boolean; enable_swatches: boolean; show_swatches_on_archive: boolean; tags: string[] },
  images: Omit<ProductImage, 'id' | 'product_id' | 'created_at'>[],
  variants: Omit<ProductVariant, 'id' | 'product_id'>[],
  modifiers: Omit<ProductModifier, 'id' | 'product_id'>[]
): Promise<Product> => {
  try {
    const supabase = supabaseAdmin;

    const { data: prodData, error: prodError } = await supabase
      .from('products')
      .insert({
        name: product.name,
        slug: cleanSlug(product.slug, product.name),
        description: product.description,
        short_description: product.short_description,
        price: product.price,
        compare_price: product.compare_price,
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

    if (images.length > 0) {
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
    }

    if (product.has_variants && variants.length > 0) {
      const { error: varError } = await supabase
        .from('product_variants')
        .insert(variants.map(v => ({
          product_id: productId,
          color: v.color,
          size: v.size,
          material: v.material,
          custom_option: v.custom_option,
          custom_value: v.custom_value,
          color_hex: v.color_hex,
          price: v.price,
          compare_price: v.compare_price,
          stock: v.stock,
          sku: v.sku,
          image_url: v.image_url,
          show_image_swatch: v.show_image_swatch,
          active: v.active,
          sort_order: v.sort_order,
          inventory_threshold: v.inventory_threshold || 0
        })));
      if (varError) throw varError;
    }

    if (modifiers.length > 0) {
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
    }

    const categoryIdsToInsert = product.product_categories?.map(pc => pc.category_id) || [];
    if (categoryIdsToInsert.length === 0 && product.category_id) {
      categoryIdsToInsert.push(product.category_id);
    }
    if (!categoryIdsToInsert.includes(SHOP_CATEGORY_ID)) {
      categoryIdsToInsert.push(SHOP_CATEGORY_ID);
    }

    const { error: pcInsErr } = await supabase
      .from('product_categories')
      .insert(categoryIdsToInsert.map(categoryId => ({
        product_id: productId,
        category_id: categoryId
      })));
    if (pcInsErr) throw pcInsErr;

    const updatedProduct = await getProductById(productId);
    if (!updatedProduct) throw new Error('Product created but could not be retrieved');
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    await syncStoreProductToPos(productId);
    await revalidateProduct(updatedProduct.slug);
    return updatedProduct;
  } catch (error) {
    console.error('[products] createProduct failed:', error);
    throw error;
  }
};

export const updateProduct = async (
  id: string,
  product: NullableProductFields,
  images: Omit<ProductImage, 'id' | 'product_id' | 'created_at'>[],
  variants: Omit<ProductVariant, 'id' | 'product_id'>[],
  modifiers: Omit<ProductModifier, 'id' | 'product_id'>[]
): Promise<Product> => {
  try {
    const supabase = supabaseAdmin;

    const updatePayload = buildProductUpdatePayload(
      product,
      (rawSlug, name) => cleanSlug(rawSlug, name),
      { includeNullComparePrice: true }
    );

    const { error: prodError } = await supabase
      .from('products')
      .update(updatePayload)
      .eq('id', id);

    if (prodError) throw prodError;

    const shouldManageVariants = product.has_variants === false || (variants && variants.length > 0);

    const categoryIdsToUpdate = product.product_categories?.map(pc => pc.category_id) || [];
    if (categoryIdsToUpdate.length === 0 && product.category_id) {
      categoryIdsToUpdate.push(product.category_id);
    }
    if (!categoryIdsToUpdate.includes(SHOP_CATEGORY_ID)) {
      categoryIdsToUpdate.push(SHOP_CATEGORY_ID);
    }

    // Run independent child-table deletes in parallel (1 roundtrip instead of 4)
    const deleteTasks: PromiseLike<{ error: unknown }>[] = [
      supabase.from('product_images').delete().eq('product_id', id),
      supabase.from('product_modifiers').delete().eq('product_id', id),
      supabase.from('product_categories').delete().eq('product_id', id),
    ];
    if (shouldManageVariants) {
      deleteTasks.push(supabase.from('product_variants').delete().eq('product_id', id));
    }
    const delResults = await Promise.all(deleteTasks);
    for (const res of delResults) {
      if (res.error) throw res.error;
    }

    // Run independent child-table inserts in parallel (1 roundtrip instead of 4)
    const insertTasks: PromiseLike<{ error: unknown }>[] = [];
    if (images.length > 0) {
      insertTasks.push(
        supabase.from('product_images').insert(
          images.map(img => ({
            product_id: id,
            url: img.url,
            alt: img.alt,
            sort_order: img.sort_order,
            is_primary: img.is_primary,
          }))
        )
      );
    }
    if (shouldManageVariants && (product.has_variants ?? true) && variants.length > 0) {
      insertTasks.push(
        supabase.from('product_variants').insert(
          variants.map(v => ({
            product_id: id,
            color: v.color,
            size: v.size,
            material: v.material,
            custom_option: v.custom_option,
            custom_value: v.custom_value,
            color_hex: v.color_hex,
            price: v.price,
            compare_price: v.compare_price,
            stock: v.stock,
            sku: v.sku,
            image_url: v.image_url,
            show_image_swatch: v.show_image_swatch,
            active: v.active,
            sort_order: v.sort_order,
            inventory_threshold: v.inventory_threshold || 0,
          }))
        )
      );
    }
    if (modifiers.length > 0) {
      insertTasks.push(
        supabase.from('product_modifiers').insert(
          modifiers.map(m => ({
            product_id: id,
            name: m.name,
            price: m.price,
            active: m.active,
            sort_order: m.sort_order,
          }))
        )
      );
    }
    if (categoryIdsToUpdate.length > 0) {
      insertTasks.push(
        supabase.from('product_categories').insert(
          categoryIdsToUpdate.map(categoryId => ({
            product_id: id,
            category_id: categoryId,
          }))
        )
      );
    }
    if (insertTasks.length > 0) {
      const insResults = await Promise.all(insertTasks);
      for (const res of insResults) {
        if (res.error) throw res.error;
      }
    }

    const updatedProduct = await getProductById(id);
    if (!updatedProduct) throw new Error('Product updated but could not be retrieved');
    const { syncStoreProductToPos } = await import('@/lib/services/inventory/catalog-sync');
    await syncStoreProductToPos(id);
    await revalidateTagSafe('products');
    await revalidateAfterResponse(() => revalidateProduct(updatedProduct.slug));
    return updatedProduct;
  } catch (error) {
    console.error('[products] updateProduct failed:', error);
    throw error;
  }
};

export { updateProductFields } from './updateProductFields';

type CreateProductArgs = Parameters<typeof createProduct>;
type UpdateProductArgs = Parameters<typeof updateProduct>;

export const createProductSafe = async (
  productPayload: CreateProductArgs[0],
  images: CreateProductArgs[1],
  variants: CreateProductArgs[2],
  modifiers: CreateProductArgs[3]
) => safeAction(createProduct(productPayload, images, variants, modifiers));

export const updateProductSafe = async (
  productId: string,
  productPayload: UpdateProductArgs[1],
  images: UpdateProductArgs[2],
  variants: UpdateProductArgs[3],
  modifiers: UpdateProductArgs[4]
) => safeAction(updateProduct(productId, productPayload, images, variants, modifiers));
