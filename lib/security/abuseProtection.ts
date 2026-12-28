import { headers } from 'next/headers';
import { extractClientIp } from './rateLimit';

export { checkRateLimit, tooManyRequests, type RateLimitResult } from './rateLimit';

interface RateLimitRecord {
  count: number;
  firstTimestamp: number;
}

// In-memory sliding window cache
const ipLimiter = new Map<string, RateLimitRecord>();
const phoneLimiter = new Map<string, RateLimitRecord>();

// Clean up stale entries every 10 minutes to prevent memory leaks
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    const WINDOW_MS = 10 * 60 * 1000;
    for (const [key, val] of ipLimiter.entries()) {
      if (now - val.firstTimestamp > WINDOW_MS) ipLimiter.delete(key);
    }
    for (const [key, val] of phoneLimiter.entries()) {
      if (now - val.firstTimestamp > WINDOW_MS) phoneLimiter.delete(key);
    }
  }, 5 * 60 * 1000);
}

/**
 * Extracts real client IP safely through Cloudflare / Vercel proxy headers
 */
export async function getClientIp(): Promise<string> {
  try {
    const headersList = await headers();
    return extractClientIp((name) => headersList.get(name));
  } catch {
    // Edge/SSR fallback
  }
  return 'unknown';
}

/**
 * Shared invisible bot shield (SSOT): honeypot + minimum human interaction time.
 * Used by checkout, contact and review submit. Fail-open on bad/missing fields so
 * real humans are never blocked; callers decide the response when `allowed` is false.
 */
export function verifyBotShield(options: { honeypot?: string; renderedAt?: number }): { allowed: boolean; reason?: string } {
  try {
    if (options.honeypot && options.honeypot.trim().length > 0) {
      console.warn('[Security] Bot detected via honeypot trap');
      return { allowed: false, reason: 'Automated submission detected.' };
    }
    if (options.renderedAt && options.renderedAt > 0) {
      const duration = Date.now() - options.renderedAt;
      if (duration > 0 && duration < 700) {
        console.warn(`[Security] Automated submission detected via speed threshold: ${duration}ms`);
        return { allowed: false, reason: 'Please wait a moment before submitting.' };
      }
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export interface SecurityCheckOptions {
  phone?: string;
  honeypot?: string;
  renderedAt?: number;
  maxPerWindow?: number;
  windowMs?: number;
}

/**
 * Frictionless Human Protection Shield:
 * - 0% friction for real humans (generous limits, allows multiple normal orders, fail-open)
 * - 100% blocks automated bot spam, honeypot traps, and mass fake order scripts
 */
export async function verifyOrderSecurity(options: SecurityCheckOptions): Promise<{ allowed: boolean; reason?: string }> {
  try {
    // 1-2. Silent honeypot trap + minimum human interaction threshold (shared SSOT shield)
    const shield = verifyBotShield({ honeypot: options.honeypot, renderedAt: options.renderedAt });
    if (!shield.allowed) return shield;

    const now = Date.now();
    const windowMs = options.windowMs || 5 * 60 * 1000; // 5 minutes
    const maxAllowed = options.maxPerWindow || 15; // Max 15 orders per 5 min (generous for real buyers & families)

    // 3. IP-based Burst Guard
    const clientIp = await getClientIp();
    if (clientIp && clientIp !== 'unknown') {
      const ipRecord = ipLimiter.get(clientIp);
      if (ipRecord) {
        if (now - ipRecord.firstTimestamp < windowMs) {
          if (ipRecord.count >= maxAllowed) {
            console.warn(`[Security] Rate limit exceeded for IP: ${clientIp} (${ipRecord.count} orders in window)`);
            return {
              allowed: false,
              reason: 'Too many orders placed recently. Please wait a few minutes or contact us directly on WhatsApp.',
            };
          }
          ipRecord.count++;
        } else {
          ipLimiter.set(clientIp, { count: 1, firstTimestamp: now });
        }
      } else {
        ipLimiter.set(clientIp, { count: 1, firstTimestamp: now });
      }
    }

    // 4. Phone-based Surge Guard (Protects against proxy IP rotation targeting one victim's phone)
    const phone = (options.phone || '').replace(/\D/g, '');
    if (phone && phone.length >= 10) {
      const phoneRecord = phoneLimiter.get(phone);
      if (phoneRecord) {
        if (now - phoneRecord.firstTimestamp < windowMs) {
          if (phoneRecord.count >= maxAllowed) {
            console.warn(`[Security] Surge limit for phone: ${phone}`);
            return {
              allowed: false,
              reason: 'Multiple orders placed for this number. Please confirm your order via WhatsApp.',
            };
          }
          phoneRecord.count++;
        } else {
          phoneLimiter.set(phone, { count: 1, firstTimestamp: now });
        }
      } else {
        phoneLimiter.set(phone, { count: 1, firstTimestamp: now });
      }
    }

    return { allowed: true };
  } catch (err) {
    // Fail open for real users: if any check throws an error, NEVER break customer checkout
    console.error('[Security] verifyOrderSecurity non-fatal error:', err);
    return { allowed: true };
  }
}

// Generic per-IP rate limiter (SSOT) lives in ./rateLimit so the edge middleware
// and route handlers share one implementation without pulling in next/headers.
