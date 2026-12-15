/**
 * Shareable wishlist — token codec + shape validation (SSOT).
 *
 * A shared wishlist carries **product ids only**. Names, prices, images and
 * availability are re-read from the live catalog when the link is opened, so a
 * shared link can never show a stale price or a deleted product.
 */

import { asShareId, decodeSharePayload, encodeSharePayload } from '@/lib/share/token';

export const SHARED_WISHLIST_VERSION = 1;
export const MAX_SHARED_WISHLIST_ITEMS = 100;

/** Validates untrusted input into a de-duplicated, capped id list. */
export function sanitizeWishlistIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    const id = asShareId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_SHARED_WISHLIST_ITEMS) break;
  }
  return out;
}

export function encodeWishlistToken(ids: string[]): string {
  return encodeSharePayload({ v: SHARED_WISHLIST_VERSION, ids });
}

/** Decodes + sanitises a token. Malformed input returns `[]` (never throws). */
export function decodeWishlistToken(token: string): string[] {
  const parsed = decodeSharePayload<{ v?: unknown; ids?: unknown }>(token);
  if (!parsed) return [];
  return sanitizeWishlistIds(parsed.ids);
}
