import type { CartItem } from '@/lib/types';

export interface AuthoritativeDbVariant {
  id: string;
  price: number | null;
}

export interface AuthoritativeDbProduct {
  id: string;
  name: string;
  price: number | null;
  flash_sale_enabled?: boolean | null;
  flash_sale_start_date?: string | null;
  flash_sale_end_date?: string | null;
  flash_sale_discount_type?: 'percentage' | 'fixed' | string | null;
  flash_sale_discount_value?: number | null;
  product_variants?: AuthoritativeDbVariant[] | null;
}

export const MAX_ITEM_QUANTITY = 100;

/**
 * Validates that every cart line has a positive whole-number quantity (1..100).
 * Rejects -1, 0, fractional quantities, NaN, and absurdly large quantities.
 */
export function validateOrderQuantities(items: CartItem[]): void {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Your cart is empty.');
  }
  for (const item of items) {
    const qty = Number(item?.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_ITEM_QUANTITY) {
      throw new Error(`Invalid item quantity (${String(item?.quantity)}). Quantities must be whole numbers between 1 and ${MAX_ITEM_QUANTITY}.`);
    }
  }
}

/** Compute effective unit price for a DB product/variant, applying any currently active flash sale. */
export function computeAuthoritativeUnitPrice(
  dbProduct: AuthoritativeDbProduct,
  variantId: string | null,
  nowMs = Date.now()
): number {
  const variant = variantId
    ? (dbProduct.product_variants || []).find((v) => v.id === variantId)
    : undefined;
  const rawBase =
    variant && variant.price !== null && variant.price !== undefined && Number(variant.price) > 0
      ? Number(variant.price)
      : Number(dbProduct.price ?? 0);

  if (!Number.isFinite(rawBase) || rawBase < 0) {
    throw new Error(`Invalid database price for product "${dbProduct.name}".`);
  }

  let unit = rawBase;
  if (dbProduct.flash_sale_enabled) {
    const startMs = dbProduct.flash_sale_start_date ? Date.parse(dbProduct.flash_sale_start_date) : null;
    const endMs = dbProduct.flash_sale_end_date ? Date.parse(dbProduct.flash_sale_end_date) : null;
    const afterStart = startMs === null || Number.isNaN(startMs) || nowMs >= startMs;
    const beforeEnd = endMs === null || Number.isNaN(endMs) || nowMs <= endMs;
    const val = Number(dbProduct.flash_sale_discount_value ?? 0);
    if (afterStart && beforeEnd && Number.isFinite(val) && val > 0) {
      if (dbProduct.flash_sale_discount_type === 'fixed') {
        unit = Math.max(0, rawBase - val);
      } else {
        unit = Math.max(0, rawBase - (rawBase * Math.min(100, val)) / 100);
      }
    }
  }

  return Math.round(unit * 100) / 100;
}

/**
 * Re-prices every cart item from authoritative DB product/variant rows.
 * Client-supplied `unit_price` and `total` are NEVER trusted.
 */
export function repriceItemsFromDb(
  items: CartItem[],
  dbProductsById: Map<string, AuthoritativeDbProduct>,
  nowMs = Date.now()
): { pricedItems: CartItem[]; subtotal: number; itemCount: number } {
  validateOrderQuantities(items);

  let subtotal = 0;
  let itemCount = 0;

  const pricedItems: CartItem[] = items.map((raw) => {
    const item = raw as CartItem & { product_id?: string; variant_id?: string };
    const productId = item.product?.id ?? item.product_id ?? null;
    if (!productId) {
      throw new Error('Order item is missing a valid product ID.');
    }
    const dbProduct = dbProductsById.get(productId);
    if (!dbProduct) {
      throw new Error('One or more products in your cart could not be verified.');
    }
    const variantId = item.selected_variant?.id ?? item.variant_id ?? null;
    const qty = Number(item.quantity);
    const unitPrice = computeAuthoritativeUnitPrice(dbProduct, variantId, nowMs);
    const lineTotal = Math.round(unitPrice * qty * 100) / 100;

    subtotal += lineTotal;
    itemCount += qty;

    return {
      ...item,
      quantity: qty,
      unit_price: unitPrice,
      total: lineTotal,
    };
  });

  return {
    pricedItems,
    subtotal: Math.round(subtotal * 100) / 100,
    itemCount,
  };
}
