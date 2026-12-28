/**
 * Pure in-memory rate limit primitives (SSOT).
 *
 * No `next/headers` / Node-only imports here so BOTH the route handlers
 * (via lib/security/abuseProtection.ts) and the edge middleware can share the
 * exact same limiter logic. In-memory per server instance: the first wall for
 * public endpoints (VPS single-process = shared across routes), never a
 * replacement for RLS.
 */

export interface RateLimitResult {
  allowed: boolean;
  retryAfter: number;
}

const buckets = new Map<string, { count: number; resetAt: number }>();

if (typeof setInterval !== 'undefined') {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, val] of buckets.entries()) {
      if (now > val.resetAt) buckets.delete(key);
    }
  }, 5 * 60 * 1000);
  // Never keep a short-lived process alive just for cache cleanup.
  if (typeof timer === 'object' && timer !== null && 'unref' in timer) {
    (timer as { unref: () => void }).unref();
  }
}

export function checkRateLimit(
  key: string,
  { max = 30, windowMs = 60_000 }: { max?: number; windowMs?: number } = {}
): RateLimitResult {
  const now = Date.now();
  const rec = buckets.get(key);
  if (!rec || now > rec.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  if (rec.count >= max) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)) };
  }
  rec.count += 1;
  return { allowed: true, retryAfter: 0 };
}

/** Helper for route handlers: 429 response with Retry-After. */
export function tooManyRequests(retryAfter: number): Response {
  return new Response(JSON.stringify({ success: false, error: 'Too many requests. Please try again later.' }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) },
  });
}

/**
 * Extract the real client IP from proxy headers (Cloudflare → Caddy X-Real-IP → XFF).
 * `getHeader` keeps this usable from both NextRequest (middleware) and next/headers.
 */
export function extractClientIp(getHeader: (name: string) => string | null, fallback = 'unknown'): string {
  const cfIp = getHeader('cf-connecting-ip');
  if (cfIp) return cfIp.trim();

  // Caddy sets X-Real-IP from {remote_host} (not client-spoofable); prefer it before X-Forwarded-For.
  const xReal = getHeader('x-real-ip');
  if (xReal) return xReal.trim();

  const xForwarded = getHeader('x-forwarded-for');
  if (xForwarded) {
    const parts = xForwarded.split(',');
    if (parts[0] && parts[0].trim()) return parts[0].trim();
  }
  return fallback;
}
