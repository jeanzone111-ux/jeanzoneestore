import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';
import { decodeWishlistToken } from '@/lib/wishlist/share-token';
import { getProductsByIds } from '@/lib/services/products';

/**
 * GET /api/wishlist/restore?token=<share token>
 * → { success, ids: string[], skipped: number, itemCount }
 *
 * Returns only products that are still sellable right now (active, not deleted,
 * not trashed) — so a shared wishlist never re-adds dead products. Nothing here
 * trusts the link: ids are re-validated against the live catalog.
 */
export async function GET(request: NextRequest) {
  const rl = checkRateLimit(`wishlist-restore:${await getClientIp()}`, { max: 30, windowMs: 60_000 });
  if (!rl.allowed) return tooManyRequests(rl.retryAfter);

  const token = request.nextUrl.searchParams.get('token') || '';
  const requested = decodeWishlistToken(token);
  if (!requested.length) {
    return NextResponse.json(
      { success: false, error: 'This wishlist link is invalid or expired' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const products = await getProductsByIds(requested);
  const valid = new Set(products.map((p) => p.id));
  const ids = requested.filter((id) => valid.has(id));

  return NextResponse.json(
    {
      success: true,
      ids,
      skipped: requested.length - ids.length,
      itemCount: ids.length,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
