'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Product, ProductImage, ProductVariant, ProductModifier } from '@/lib/types';
import { createProductSafe, updateProductSafe } from '@/lib/services/products/actions';
import { toast } from 'sonner';
import { buildVariantCombinations } from './useProductVariantsState';
import type { VariantAxis } from '../variants-section';
import { slugify } from '@/lib/utils/slugify';
import { sanitizeVariantImages } from '@/lib/utils/formatVariant';

interface ProductSubmitPayloadParams {
  name: string;
  slug: string;
  sku: string;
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
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (
    e: React.FormEvent,
    params: ProductSubmitPayloadParams
  ) => {
    e.preventDefault();

    if (!params.name.trim()) return toast.error('Product Name is required.');
    if (!params.slug.trim()) return toast.error('Product Slug is required.');
    if (params.selectedCategoryIds.length === 0)
      return toast.error('Please select at least one Category.');

    setIsSubmitting(true);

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
            []
          );
        }

        // Safeguard: If hasVariants is turned on but no variation values exist at all
        if (finalVariants.length === 0 && validAxes.length === 0) {
          toast.error('Please add variation values (e.g. Sizes or Colors) before saving, or uncheck "This product has multiple options".');
          setIsSubmitting(false);
          return;
        }
      }

      const computedStock = params.hasVariants
        ? finalVariants.reduce((sum, v) => sum + (v.stock || 0), 0)
        : parseInt(params.stock) || 0;

      const productPayload = {
        name: params.name.trim(),
        slug: slugify(params.slug.trim()) || params.slug.trim(),
        sku: params.sku.trim() || null,
        price: parseFloat(params.price) || 0,
        compare_price: params.comparePrice.trim() ? parseFloat(params.comparePrice) : null,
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
          setIsSubmitting(false);
          return;
        }
        toast.success('Product updated successfully!');
        router.refresh();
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
          setIsSubmitting(false);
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
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    isSubmitting,
    handleSubmit,
  };
}
