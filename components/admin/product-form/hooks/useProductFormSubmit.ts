'use client';

import { useRouter } from 'next/navigation';
import { Product, ProductImage, ProductVariant, ProductModifier } from '@/lib/types';
import { createProductSafe, updateProductSafe } from '@/lib/services/products/actions';
import { toast } from 'sonner';
import { buildVariantCombinations } from './useProductVariantsState';
import type { VariantAxis } from '../variants-section';
import { slugify } from '@/lib/utils/slugify';
import { sanitizeVariantImages } from '@/lib/utils/formatVariant';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface ProductSubmitPayloadParams {
  name: string;
  slug: string;
  sku: string;
  barcode: string;
  price: string;
  comparePrice: string;
  cost: string;
  selectedCategoryIds: string[];
  inventoryThreshold: string;
  stock: string;
  hasVariants: boolean;
  isService: boolean;
  isFeatured: boolean;
  isActive: boolean;
  enableSwatches: boolean;
  showSwatchesOnArchive: boolean;
  customBadgeId: string;
  badgeEnabled: boolean;
  sizeGuideId: string;
  frequentlyBoughtTogetherIds: string[];
  flashSaleEnabled: boolean;
  flashSaleStartDate: string;
  flashSaleEndDate: string;
  flashSaleDiscountType: 'percentage' | 'fixed';
  flashSaleDiscountValue: number;
  isPreorder: boolean;
  preorderEndDate: string;
  preorderDispatchDate: string;
  preorderLimit: number | '';
  tagInput: string;
  description: string;
  shortDescription: string;
  rating: string;
  reviewsCount: string;
  isEdit: boolean;
  initialProduct?: Product | null;
  images: Omit<ProductImage, 'id' | 'product_id' | 'created_at'>[];
  variants: Omit<ProductVariant, 'id' | 'product_id'>[];
  modifiers: Omit<ProductModifier, 'id' | 'product_id'>[];
  variantAxes: VariantAxis[];
}

export function useProductFormSubmit() {
  const router = useRouter();
  const { isBusy: isSubmitting, run } = useSingleFlightAction();

  const handleSubmit = async (
    e: React.FormEvent,
    params: ProductSubmitPayloadParams
  ) => {
    e.preventDefault();

    if (!params.name.trim()) return toast.error('Product Name is required.');
    if (!params.slug.trim()) return toast.error('Product Slug is required.');
    if (params.selectedCategoryIds.length === 0)
      return toast.error('Please select at least one Category.');

    await run('product-save', async () => {
    try {
      const parsedTags = params.tagInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      let finalVariants = sanitizeVariantImages([...(params.variants || [])], params.images || []);

      if (params.hasVariants) {
        const validAxes = (params.variantAxes || []).filter((a) => a.values && a.values.length > 0);

        // Auto-generate combinations if merchant added attribute values but didn't press Generate All Combinations
        if (finalVariants.length === 0 && validAxes.length > 0) {
          finalVariants = buildVariantCombinations(
            params.variantAxes,
            parseFloat(params.price) || 0,
            params.comparePrice.trim() ? parseFloat(params.comparePrice) : undefined,
            parseInt(params.stock) || 0,
            params.sku.trim(),
            parseInt(params.inventoryThreshold) || 0,
            [],
            params.cost.trim() ? parseFloat(params.cost) : undefined
          );
        }

        // Safeguard: If hasVariants is turned on but no variation values exist at all
        if (finalVariants.length === 0 && validAxes.length === 0) {
          toast.error('Please add variation values (e.g. Sizes or Colors) before saving, or uncheck "This product has multiple options".');
          return;
        }
      }

      const computedStock = params.hasVariants
        ? (() => {
            // Shared stock pools are counted once (never double-count linked siblings).
            const seenPools = new Set<string>();
            let total = 0;
            for (const v of finalVariants) {
              const poolId = v.stock_pool_id && !String(v.stock_pool_id).startsWith('pool-') ? v.stock_pool_id : '';
              if (poolId) {
                if (seenPools.has(poolId)) continue;
                seenPools.add(poolId);
              }
              total += Math.max(0, Number(v.stock) || 0);
            }
            return total;
          })()
        : parseInt(params.stock) || 0;

      const parsedParentPrice = parseFloat(params.price) || 0;
      const variantPositivePrices = finalVariants
        .map((v) => Number(v.price))
        .filter((n) => Number.isFinite(n) && n > 0);
      const resolvedParentPrice = parsedParentPrice > 0
        ? parsedParentPrice
        : (variantPositivePrices.length > 0 ? Math.min(...variantPositivePrices) : 0);
      const parsedParentCompare = params.comparePrice.trim() ? parseFloat(params.comparePrice) : null;
      const variantPositiveCompare = finalVariants
        .map((v) => Number(v.compare_price))
        .filter((n) => Number.isFinite(n) && n > 0);
      const resolvedParentCompare = parsedParentCompare && parsedParentCompare > 0
        ? parsedParentCompare
        : (variantPositiveCompare.length > 0 ? Math.min(...variantPositiveCompare) : null);

      const productPayload = {
        name: params.name.trim(),
        slug: slugify(params.slug.trim()) || params.slug.trim(),
        sku: params.sku.trim() || null,
        barcode: params.barcode.trim().toUpperCase() || null,
        price: resolvedParentPrice,
        compare_price: resolvedParentCompare,
        cost: parseFloat(params.cost) || 0,
        category_id: params.selectedCategoryIds[0] || null,

        product_categories: params.selectedCategoryIds.map((categoryId) => ({
          product_id: params.isEdit && params.initialProduct ? params.initialProduct.id : '',
          category_id: categoryId,
        })),
        inventory_threshold: parseInt(params.inventoryThreshold) || 0,
        stock: computedStock,
        has_variants: params.hasVariants,
        is_service: params.isService,
        is_featured: params.isFeatured,
        is_active: params.isActive,
        enable_swatches: params.enableSwatches,
        show_swatches_on_archive: params.showSwatchesOnArchive,
        custom_badge_id: params.customBadgeId || null,
        badge_enabled: params.badgeEnabled,
        size_guide_id: params.sizeGuideId || null,
        frequently_bought_together_ids: params.frequentlyBoughtTogetherIds,
        flash_sale_enabled: params.flashSaleEnabled,
        flash_sale_start_date: params.flashSaleStartDate
          ? new Date(params.flashSaleStartDate).toISOString()
          : null,
        flash_sale_end_date: params.flashSaleEndDate
          ? new Date(params.flashSaleEndDate).toISOString()
          : null,
        flash_sale_discount_type: params.flashSaleDiscountType,
        flash_sale_discount_value: params.flashSaleDiscountValue,
        is_preorder: params.isPreorder,
        preorder_end_date: params.preorderEndDate
          ? new Date(params.preorderEndDate).toISOString()
          : null,
        preorder_dispatch_date: params.preorderDispatchDate.trim() || null,
        preorder_limit: params.preorderLimit !== '' ? Number(params.preorderLimit) : null,
        tags: parsedTags,
        description: params.description.trim() || null,
        short_description: params.shortDescription.trim() || null,
        rating: parseFloat(params.rating) || 5.0,
        reviews_count: parseInt(params.reviewsCount) || 0,
        variation_order: params.variantAxes.map((a) => a.type),
      };

      if (params.isEdit && params.initialProduct) {
        const result = await updateProductSafe(
          params.initialProduct.id,
          productPayload,
          params.images,
          finalVariants,
          params.modifiers
        );
        if (!result.success) {
          const msg = (typeof result.error === 'string' && result.error.trim())
            ? result.error.trim()
            : 'Failed to update product. Please check the product details and try again.';
          toast.error(msg);
          return;
        }
        toast.success('Product updated successfully!');
      } else {
        const result = await createProductSafe(
          productPayload,
          params.images,
          finalVariants,
          params.modifiers
        );
        if (!result.success) {
          const msg = (typeof result.error === 'string' && result.error.trim())
            ? result.error.trim()
            : 'Failed to create product. Please check the product details and try again.';
          toast.error(msg);
          return;
        }
        const newProduct = result.data;
        toast.success('Product created successfully!');
        router.push(`/admin/products/${newProduct.id}`);
        router.refresh();
      }
    } catch (err: unknown) {
      console.error(err);
      let errMsg = 'Failed to save product. An unexpected error occurred.';
      if (typeof err === 'string' && err.trim()) {
        errMsg = err.trim();
      } else if (err instanceof Error && err.message?.trim()) {
        errMsg = err.message.trim();
      }
      toast.error(errMsg);
    }
    });
  };

  return {
    isSubmitting,
    handleSubmit,
  };
}
