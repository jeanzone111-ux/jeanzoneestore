import 'server-only';
import type { NextRequest } from 'next/server';
import { checkRateLimit, tooManyRequests } from '@/lib/security/abuseProtection';

/** Server-to-server sync endpoint rate limit (per route + caller IP). */
export function syncRateLimit(req: NextRequest, route: string, max = 300): Response | null {
  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'sync').split(',')[0].trim();
  const result = checkRateLimit(`sync:${route}:${ip}`, { max, windowMs: 60_000 });
  if (!result.allowed) return tooManyRequests(result.retryAfter);
  return null;
}
