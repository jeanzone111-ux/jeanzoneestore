/**
 * Appends Supabase Storage image transformation params (?width=&quality=)
 * to display URLs so browsers download only the size they need.
 *
 * - Only transforms URLs on `*.supabase.co` (product/banner storage).
 * - Other hosts (Unsplash, custom CDN) are returned unchanged.
 * - If the URL already has a `width` param, it is left untouched.
 * - If the project does not support image transformation, Supabase simply
 *   ignores the extra params and serves the original — graceful degradation.
 */

declare global {
  interface Window {
    __R2_CDN_URL__?: string;
  }
}

function getEdgeMediaCdnBase(): string {
  if (typeof window !== 'undefined' && typeof window.__R2_CDN_URL__ === 'string') {
    return window.__R2_CDN_URL__.trim().replace(/\/+$/, '');
  }
  return (
    process.env.R2_CDN_URL ||
    process.env.NEXT_PUBLIC_IMAGE_CDN_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
}

/**
 * Rewrites `https://img.<domain>/...` media URLs to a faster regional edge
 * media CDN worker URL (when `R2_CDN_URL` is configured at runtime), keeping
 * canonical URLs intact inside the database and admin editors.
 */
export function rewriteToEdgeMediaCdn(url: string): string {
  if (!url || typeof url !== 'string' || url.startsWith('data:') || url.startsWith('blob:')) {
    return url || '';
  }
  const cdnBase = getEdgeMediaCdnBase();
  if (!cdnBase) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.startsWith('img.') && parsed.pathname.startsWith('/')) {
      return `${cdnBase}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // ignore relative or malformed URLs
  }
  return url;
}

/**
 * Cloudflare Image Resizing for this store's own R2 media host (`img.<domain>`).
 *
 * WHY: R2 ignores `?width=`/`?quality=` — the browser downloads the full-size
 * WebP (measured 86 KB for a 200 px card). Cloudflare's `/cdn-cgi/image/` path
 * returns the same file at the requested width (measured 14 KB at width=300),
 * cached at the edge for a year.
 *
 * Opt-in per store: `NEXT_PUBLIC_CF_IMAGE_RESIZE=true` (RULE ISO-ALL1 — a zone
 * without Transform enabled would 404, so this is never switched on globally
 * until that store's zone is verified).
 */
function cfImageResizeEnabled(): boolean {
  return (process.env.NEXT_PUBLIC_CF_IMAGE_RESIZE || '').trim().toLowerCase() === 'true';
}

/** True only for this store's R2 media host (`img.*` or the configured media base). */
function isOwnMediaHost(hostname: string): boolean {
  if (!hostname) return false;
  if (hostname.startsWith('img.')) return true;
  const mediaBase = (process.env.R2_PUBLIC_BASE || process.env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE || '').trim();
  if (!mediaBase) return false;
  try {
    return new URL(mediaBase).hostname === hostname;
  } catch {
    return false;
  }
}

export const IMAGE_PRESETS = {
  micro: { width: 80, quality: 70 },
  admin_thumb: { width: 120, quality: 78 },
  card: { width: 500, quality: 82 },
  banner: { width: 1280, quality: 85 },
  zoom: { width: 1400, quality: 88 },
  hero: { width: 1920, quality: 88 },
  logo: { width: 250, quality: 92 }, // Higher quality for text clarity
} as const;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

export const getPresetImageUrl = (url: string, preset: ImagePreset): string => {
  const p = IMAGE_PRESETS[preset];
  return getOptimizedImageUrl(url, p.width, p.quality);
};

/**
 * Appends a cache-busting `v` param to an image/asset URL WITHOUT breaking
 * existing query strings (e.g. Supabase transform params `?width=&quality=`).
 *
 * BUG THIS PREVENTS: naive `${url}?v=${ts}` produced
 * `...webp?width=250&quality=90?v=123` → Supabase returns 400
 * `querystring/quality must be integer` → broken logo/image icon.
 */
export const withCacheBuster = (
  url: string | null | undefined,
  version?: string | number | null
): string => {
  const base = (url || '').trim();
  if (!base) return '';
  if (base.startsWith('data:') || base.startsWith('blob:')) return base;
  const v = version === null || version === undefined ? '' : String(version).trim();
  if (!v) return base;

  const hashIndex = base.indexOf('#');
  const hash = hashIndex >= 0 ? base.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? base.slice(0, hashIndex) : base;
  const separator = withoutHash.includes('?') ? '&' : '?';
  return `${withoutHash}${separator}v=${v}${hash}`;
};

export const getOptimizedImageUrl = (url: string, width: number, quality = 80): string => {
  if (!url || typeof url !== 'string' || url.startsWith('data:') || url.startsWith('blob:')) return url || '';

  // R2 media on this store's own host has no native transform — use Cloudflare
  // Image Resizing before any edge-CDN rewrite so the origin stays `img.<domain>`.
  if (cfImageResizeEnabled()) {
    try {
      const original = new URL(url);
      if (isOwnMediaHost(original.hostname) && !original.pathname.startsWith('/cdn-cgi/image/')) {
        const options = `width=${Math.max(1, Math.round(width))},quality=${Math.max(1, Math.min(100, Math.round(quality)))},format=webp`;
        return `${original.origin}/cdn-cgi/image/${options}${original.pathname}`;
      }
    } catch {
      // relative or malformed URL — fall through to the existing behaviour
    }
  }

  const rewritten = rewriteToEdgeMediaCdn(url);
  try {
    const isSupabase = rewritten.includes('supabase.co');
    const isRelativeStorage = rewritten.startsWith('/storage/');

    if (!isSupabase && !isRelativeStorage) return rewritten;

    const proxyBase = (process.env.NEXT_PUBLIC_SUPABASE_PROXY_URL || '').trim().replace(/\/+$/, '');

    if (isRelativeStorage) {
      const supabaseUrl = (proxyBase || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ziucrfpebpxijqhwmqre.supabase.co').replace(/\/+$/, '');
      const pathAfterStorage = rewritten.replace(/^\/storage\//, '');
      const fullUrl = `${supabaseUrl}/storage/v1/object/public/${pathAfterStorage}`;
      const u = new URL(fullUrl);
      if (!u.searchParams.has('width')) u.searchParams.set('width', String(width));
      if (!u.searchParams.has('quality')) u.searchParams.set('quality', String(quality));
      return u.toString();
    }

    const u = new URL(rewritten);
    if (!u.hostname.includes('supabase.co')) return rewritten;

    if (proxyBase) {
      const proxied = new URL(`${proxyBase}${u.pathname}${u.search}`);
      if (!proxied.searchParams.has('width')) proxied.searchParams.set('width', String(width));
      if (!proxied.searchParams.has('quality')) proxied.searchParams.set('quality', String(quality));
      return proxied.toString();
    }

    if (!u.searchParams.has('width')) u.searchParams.set('width', String(width));
    if (!u.searchParams.has('quality')) u.searchParams.set('quality', String(quality));
    return u.toString();
  } catch {
    return rewritten;
  }
};
