import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';
import { decodeSharedCartToken } from '@/lib/cart/share-token';
import { getProductsByIds } from '@/lib/services/products';
import type { CartItem, ProductModifier } from '@/lib/types';

/**
 * GET /api/cart/restore?token=<share token>
 * → { success, items: CartItem[], skipped: [{ name, reason }], itemCount }
 *
 * Rebuilds a shared cart against the LIVE catalog: prices come from the DB,
 * quantities are clamped to current stock, and deleted/inactive products are
 * reported instead of silently disappearing. Nothing here trusts the link.
 */
export async function GET(request: NextRequest) {
  const rl = checkRateLimit(`cart-restore:${await getClientIp()}`, { max: 30, windowMs: 60_000 });
  if (!rl.allowed) return tooManyRequests(rl.retryAfter);

  const token = request.nextUrl.searchParams.get('token') || '';
  const lines = decodeSharedCartToken(token);
  if (!lines.length) {
    return NextResponse.json(
      { success: false, error: 'This cart link is invalid or expired' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const products = await getProductsByIds(lines.map((l) => l.product_id));
  const byId = new Map(products.map((p) => [p.id, p]));

  const items: CartItem[] = [];
  const skipped: Array<{ name: string; reason: 'unavailable' | 'out_of_stock' }> = [];

  for (const line of lines) {
    const product = byId.get(line.product_id);
    if (!product) {
      skipped.push({ name: 'An item', reason: 'unavailable' });
      continue;
    }

    const variant = line.variant_id
      ? product.variants?.find((v) => v.id === line.variant_id)
      : undefined;
    if (line.variant_id && (!variant || variant.active === false)) {
      skipped.push({ name: product.name, reason: 'unavailable' });
      continue;
    }

    const modifiers: ProductModifier[] = [];
    let modifierMissing = false;
    for (const modifierId of line.modifier_ids) {
      const found = product.modifiers?.find((m) => m.id === modifierId && m.active !== false);
      if (!found) {
        modifierMissing = true;
        break;
      }
      modifiers.push(found);
    }
    if (modifierMissing) {
      skipped.push({ name: product.name, reason: 'unavailable' });
      continue;
    }

    const isExempt = Boolean(product.is_service || product.is_preorder);
    const availableStock =
      typeof variant?.stock === 'number'
        ? variant.stock
        : typeof product.stock === 'number'
          ? product.stock
          : 999;

    if (!isExempt && availableStock <= 0) {
      skipped.push({ name: product.name, reason: 'out_of_stock' });
      continue;
    }

    const quantity = isExempt ? line.quantity : Math.max(1, Math.min(line.quantity, availableStock));
    const unitPrice = (variant?.price ?? product.price) + modifiers.reduce((sum, m) => sum + (m.price || 0), 0);

    items.push({
      id: `${product.id}-${variant?.id ?? 'base'}-${modifiers.map((m) => m.id).join('-')}`,
      product,
      selected_variant: variant,
      selected_modifiers: modifiers,
      quantity,
      unit_price: unitPrice,
      total: unitPrice * quantity,
    });
  }

  return NextResponse.json(
    {
      success: true,
      items,
      skipped,
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
