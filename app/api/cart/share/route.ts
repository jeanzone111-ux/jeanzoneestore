import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';
import { encodeSharedCartToken, sanitizeSharedCartLines } from '@/lib/cart/share-token';
import { getSiteUrl } from '@/lib/site-url-server';

/**
 * POST /api/cart/share  { lines: [{ product_id, variant_id, modifier_ids, quantity }] }
 * → { url, token, itemCount }
 *
 * Builds the shareable cart link. Encoding lives here (not in the browser) so
 * one implementation owns the token format; the payload carries identities only
 * — no prices, no customer data.
 */
export async function POST(request: NextRequest) {
  const rl = checkRateLimit(`cart-share:${await getClientIp()}`, { max: 20, windowMs: 60_000 });
  if (!rl.allowed) return tooManyRequests(rl.retryAfter);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
  }

  const lines = sanitizeSharedCartLines((body as { lines?: unknown } | null)?.lines);
  if (!lines.length) {
    return NextResponse.json({ success: false, error: 'Your cart is empty' }, { status: 400 });
  }

  const token = encodeSharedCartToken(lines);
  // Prefer the origin the visitor actually used, then the store's canonical URL.
  const originHeader = request.headers.get('origin');
  const base = (originHeader || (await getSiteUrl())).replace(/\/+$/, '');
  const url = `${base}/cart?share=${token}`;

  return NextResponse.json(
    { success: true, url, token, itemCount: lines.reduce((sum, l) => sum + l.quantity, 0) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
