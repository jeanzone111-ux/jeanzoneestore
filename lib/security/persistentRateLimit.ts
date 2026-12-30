import { supabaseAdmin } from '@/lib/supabase/admin';
import { checkRateLimit, type RateLimitResult } from './rateLimit';

/**
 * Shared persistent Postgres rate limiter backed by `public.check_assistant_rate_limit`.
 * Works consistently across multiple containers, Workers, and cold starts.
 * Falls back gracefully to in-memory `checkRateLimit` ONLY if the DB RPC is not yet
 * applied on an un-migrated clone (never fails open).
 */
export async function checkPersistentRateLimit(
  bucket: string,
  options: { max: number; windowMs: number }
): Promise<RateLimitResult> {
  const windowSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
  try {
    const { data, error } = await supabaseAdmin.rpc('check_assistant_rate_limit', {
      p_bucket: bucket.slice(0, 160),
      p_max: options.max,
      p_window_seconds: windowSeconds,
    });

    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row.allowed === 'boolean') {
        return {
          allowed: row.allowed,
          retryAfter: Number(row.retry_after_seconds ?? 0),
        };
      }
    }
  } catch {
    // Fall through to in-memory limiter if RPC is not yet migrated
  }

  return checkRateLimit(bucket, options);
}
