import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';
import { encodeWishlistToken, sanitizeWishlistIds } from '@/lib/wishlist/share-token';
import { getSiteUrl } from '@/lib/site-url-server';

/**
 * POST /api/wishlist/share  { ids: string[] }
 * → { url, token, itemCount }
 *
 * Builds the shareable wishlist link. Identities only — no prices, no customer
 * data. One encoder for every client.
 */
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`wishlist-share:${await getClientIp()}`, { max: 20, windowMs: 60_000 });
  if (!rl.allowed) return tooManyRequests(rl.retryAfter);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
  }

  const ids = sanitizeWishlistIds((body as { ids?: unknown } | null)?.ids);
  if (!ids.length) {
    return NextResponse.json({ success: false, error: 'Your wishlist is empty' }, { status: 400 });
  }

  const token = encodeWishlistToken(ids);
  const originHeader = request.headers.get('origin');
  const base = (originHeader || (await getSiteUrl())).replace(/\/+$/, '');
  const url = `${base}/wishlist?share=${token}`;

  return NextResponse.json(
    { success: true, url, token, itemCount: ids.length },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
