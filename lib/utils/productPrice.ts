import type { StoreSettings } from '@/lib/types';

export interface PriceVariantLike {
  active: boolean;
  price?: number;
  compare_price?: number;
}

export interface PriceProductLike {
  price: number;
  compare_price?: number;
  variants?: PriceVariantLike[];
}

export interface EffectiveProductPrice {
  price: number;
  comparePrice?: number;
  minPrice: number;
  maxPrice: number;
  hasPriceRange: boolean;
}

/**
 * Single Source of Truth (RULE SSOT1) for storefront & AJAX search display pricing.
 * Matches product cards and PDP by resolving active default variant pricing before
 * falling back to parent product price/compare_price.
 */
export function getEffectiveProductPrice(
  product: PriceProductLike,
  settings?: Pick<StoreSettings, 'default_variant_index'> | null
): EffectiveProductPrice {
  const activeVariants = (product.variants || []).filter((v) => v.active);
  const defaultIndex = Math.max(0, (settings?.default_variant_index || 1) - 1);
  const defaultVariant = activeVariants[defaultIndex] || activeVariants[0];

  const activePrices = activeVariants
    .map((v) => v.price)
    .filter((p): p is number => typeof p === 'number' && p > 0);

  const minPrice = activePrices.length > 0 ? Math.min(...activePrices) : product.price;
  const maxPrice = activePrices.length > 0 ? Math.max(...activePrices) : product.price;
  const hasPriceRange = minPrice !== maxPrice;

  const price =
    defaultVariant?.price && defaultVariant.price > 0
      ? defaultVariant.price
      : product.price;

  const comparePrice =
    defaultVariant?.compare_price && defaultVariant.compare_price > 0
      ? defaultVariant.compare_price
      : product.compare_price;

  return { price, comparePrice, minPrice, maxPrice, hasPriceRange };
}
