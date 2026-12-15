/**
 * Shareable cart — token codec + shape validation (SSOT).
 *
 * A shared cart link carries only the *identity* of what was picked:
 *   product id + variant id + modifier ids + quantity
 * Never prices, never customer data. Prices/stock are re-read from the DB when
 * the link is opened (`/api/cart/restore`), so a shared link can never lock in
 * an old price or oversell a sold-out variant.
 *
 * Wire format: base64url(JSON) → `/cart?share=<token>`
 */

import { asShareId, decodeSharePayload, encodeSharePayload } from '@/lib/share/token';

export const SHARED_CART_VERSION = 1;
export const MAX_SHARED_CART_LINES = 50;
export const MAX_SHARED_LINE_QTY = 99;

export interface SharedCartLine {
  product_id: string;
  variant_id: string | null;
  modifier_ids: string[];
  quantity: number;
}

/** Id validation lives in `lib/share/token.ts` (one rule for every share link). */
const asString = asShareId;

function clampQty(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(MAX_SHARED_LINE_QTY, Math.floor(n)));
}

/**
 * Validates untrusted input (link payload or request body) into clean lines.
 * Invalid lines are dropped instead of failing the whole cart; duplicate lines
 * (same product/variant/modifiers) are merged so the cart can never show the
 * same thing twice.
 */
export function sanitizeSharedCartLines(input: unknown): SharedCartLine[] {
  if (!Array.isArray(input)) return [];

  const merged = new Map<string, SharedCartLine>();

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;

    const productId = asString(row.product_id ?? row.productId);
    if (!productId) continue;

    const variantId = asString(row.variant_id ?? row.variantId);

    const rawModifiers = row.modifier_ids ?? row.modifierIds;
    const modifierIds = Array.isArray(rawModifiers)
      ? Array.from(
          new Set(
            rawModifiers
              .map((m) => asString(m))
              .filter((m): m is string => Boolean(m))
          )
        ).sort()
      : [];

    const quantity = clampQty(row.quantity ?? row.qty);
    const key = `${productId}|${variantId ?? ''}|${modifierIds.join(',')}`;

    const existing = merged.get(key);
    if (existing) {
      existing.quantity = Math.min(MAX_SHARED_LINE_QTY, existing.quantity + quantity);
    } else if (merged.size < MAX_SHARED_CART_LINES) {
      merged.set(key, { product_id: productId, variant_id: variantId, modifier_ids: modifierIds, quantity });
    }
  }

  return [...merged.values()];
}

/** Encodes validated lines into a URL-safe token. */
export function encodeSharedCartToken(lines: SharedCartLine[]): string {
  return encodeSharePayload({ v: SHARED_CART_VERSION, l: lines });
}

/**
 * Decodes + sanitises a token. Returns `[]` for anything malformed — callers
 * must treat an empty result as "this link has nothing usable".
 */
export function decodeSharedCartToken(token: string): SharedCartLine[] {
  const parsed = decodeSharePayload<{ v?: unknown; l?: unknown }>(token);
  if (!parsed) return [];
  return sanitizeSharedCartLines(parsed.l);
}
