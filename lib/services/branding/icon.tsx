import { ImageResponse } from 'next/og';
import { loadSharp } from '@/lib/platform/sharp-loader';
import type { StoreSettings } from '@/lib/types';

export const DEFAULT_ICON_ACCENT = '#1a1a2e';
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 5000;

export function safeIconColor(value: string | undefined): string {
  const raw = (value || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
  if (/^rgb(a)?\([0-9,\s.%]+\)$/.test(raw)) return raw;
  return DEFAULT_ICON_ACCENT;
}

export function brandInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/** The configured brand mark (favicon first, then logo). */
export function getBrandingSourceUrl(settings: StoreSettings | null | undefined): string | null {
  const url = (settings?.favicon_url || settings?.logo_url || '').trim();
  return url.length > 0 ? url : null;
}

export interface FetchedBrandingSource {
  buffer: Buffer;
  contentType: string;
  url: string;
}

/**
 * Fetches the configured brand image server-side (relative URLs resolved
 * against the incoming request origin). Never throws; returns null on failure.
 */
export async function fetchBrandingSource(
  url: string | null | undefined,
  baseOrigin: string
): Promise<FetchedBrandingSource | null> {
  const raw = (url || '').trim();
  if (!raw) return null;

  let absolute: URL;
  try {
    absolute = raw.startsWith('/') ? new URL(raw, baseOrigin) : new URL(raw);
  } catch {
    return null;
  }
  if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(absolute.toString(), {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'image/*' },
    });
    if (!res.ok) return null;

    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (contentType.startsWith('text/') || contentType.includes('html') || contentType.includes('json')) {
      return null;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_SOURCE_BYTES) return null;

    return {
      buffer,
      contentType: contentType || 'application/octet-stream',
      url: absolute.toString(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Converts any raster/SVG brand mark to a square PNG at `size` via Sharp.
 * Returns null when Sharp is unavailable (edge runtime) or conversion fails,
 * so callers can fall back to the branded initials tile.
 */
export async function renderBrandingPng(
  source: Buffer,
  size: number,
  paddingRatio = 0
): Promise<Buffer | null> {
  try {
    const sharp = await loadSharp();
    if (!sharp) return null;

    const safePadding = Math.min(Math.max(paddingRatio, 0), 0.25);
    const inner = Math.max(1, Math.round(size * (1 - safePadding * 2)));

    let pipeline = sharp(source, { failOnError: false, animated: false })
      .rotate()
      .resize(inner, inner, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
        withoutEnlargement: false,
      });

    if (inner !== size) {
      pipeline = sharp(await pipeline.png().toBuffer(), { failOnError: false }).extend({
        top: Math.floor((size - inner) / 2),
        bottom: Math.ceil((size - inner) / 2),
        left: Math.floor((size - inner) / 2),
        right: Math.ceil((size - inner) / 2),
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });
    }

    const png = await pipeline.png({ compressionLevel: 9 }).toBuffer();
    return png;
  } catch {
    return null;
  }
}

/**
 * Branded initials tile rendered as a real PNG via next/og — the last-resort
 * fallback when no brand image is configured or Sharp cannot run.
 */
export function renderInitialsIconResponse(
  storeName: string,
  accent: string,
  size: number,
  cacheControl = 'public, max-age=3600, stale-while-revalidate=86400'
): Response {
  const label = brandInitials(storeName);
  const fontSize = Math.round(size * 0.42);
  const radius = Math.round(size * 0.22);

  const response = new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: `linear-gradient(135deg, ${accent} 0%, #0f0f1b 100%)`,
          color: '#ffffff',
          borderRadius: radius,
          fontFamily: 'sans-serif',
          fontWeight: 900,
          fontSize,
          letterSpacing: '-0.04em',
        }}
      >
        {label}
      </div>
    ),
    { width: size, height: size }
  );

  response.headers.set('Content-Type', 'image/png');
  response.headers.set('Cache-Control', cacheControl);
  return response;
}

export function pngResponse(buffer: Buffer, cacheControl: string): Response {
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': cacheControl,
    },
  });
}
