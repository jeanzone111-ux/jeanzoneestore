/**
 * Share-link token core (SSOT) — used by every "share this list" feature
 * (cart, wishlist, future lists).
 *
 * Wire format: base64url(JSON) with a hard size cap. Callers own the payload
 * shape and its validation; this module only guarantees a safe, URL-clean,
 * failure-tolerant round-trip (malformed input always decodes to `null`).
 */

const MAX_TOKEN_CHARS = 8_000;

export function encodeSharePayload(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeSharePayload<T = unknown>(token: string): T | null {
  if (!token || token.length > MAX_TOKEN_CHARS) return null;
  try {
    const parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as T;
  } catch {
    return null;
  }
}

/** Permissive id check: UUID PKs today, but clones/imports must never break a link. */
export const SHARE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function asShareId(value: unknown): string | null {
  return typeof value === 'string' && SHARE_ID_RE.test(value) ? value : null;
}
