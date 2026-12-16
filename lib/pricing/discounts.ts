/**
 * Shared order discount math (SSOT) — used by the cart/checkout client AND the
 * server-side createOrder validation so both sides always agree.
 */

export interface DiscountRules {
  volumeDiscountsEnabled: boolean;
  volumeDiscountThreshold: number;
  volumeDiscountPercentage: number;
}

export interface CouponLike {
  discount_type: 'percentage' | 'fixed';
  value: number;
}

export interface OrderDiscountBreakdown {
  volumeDiscountAmount: number;
  couponDiscountAmount: number;
  discountAmount: number;
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeVolumeDiscount(
  subtotal: number,
  itemCount: number,
  rules: DiscountRules
): number {
  if (!rules.volumeDiscountsEnabled) return 0;
  if (itemCount < rules.volumeDiscountThreshold) return 0;
  if (subtotal <= 0 || rules.volumeDiscountPercentage <= 0) return 0;
  return Math.round((subtotal * rules.volumeDiscountPercentage) / 100);
}

export function computeCouponDiscount(
  subtotal: number,
  coupon: CouponLike | null | undefined
): number {
  if (!coupon || subtotal <= 0) return 0;
  const value = Number(coupon.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (coupon.discount_type === 'percentage') {
    return Math.round((subtotal * value) / 100);
  }
  return Math.min(value, subtotal);
}

export function computeOrderDiscountBreakdown(params: {
  subtotal: number;
  itemCount: number;
  coupon?: CouponLike | null;
  rules: DiscountRules;
}): OrderDiscountBreakdown {
  const { subtotal, itemCount, coupon, rules } = params;
  const volumeDiscountAmount = computeVolumeDiscount(subtotal, itemCount, rules);
  const couponDiscountAmount = computeCouponDiscount(subtotal, coupon);
  return {
    volumeDiscountAmount,
    couponDiscountAmount,
    discountAmount: roundMoney(volumeDiscountAmount + couponDiscountAmount),
  };
}

export function computeFinalTotal(
  subtotal: number,
  discountAmount: number,
  shippingCost: number
): number {
  return Math.max(0, roundMoney(subtotal - discountAmount + (Number.isFinite(shippingCost) ? shippingCost : 0)));
}

/** Legacy safety net: checkout notes embed `Coupon Discount (CODE): -Rs. …`. */
export function extractCouponCodeFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const match = /Coupon Discount\s*\(([^)]+)\)/i.exec(notes);
  const code = match?.[1]?.trim().toUpperCase();
  return code ? code : null;
}
