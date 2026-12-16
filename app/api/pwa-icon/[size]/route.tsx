import { getSettings } from '@/lib/services/settings';
import {
  DEFAULT_ICON_ACCENT,
  fetchBrandingSource,
  getBrandingSourceUrl,
  pngResponse,
  renderBrandingPng,
  renderInitialsIconResponse,
  safeIconColor,
} from '@/lib/services/branding/icon';

export const revalidate = 0;

const ALLOWED_SIZES = new Set([180, 192, 512]);
const ICON_CACHE = 'public, max-age=3600, stale-while-revalidate=86400';

/**
 * Dynamic branded PWA / apple-touch icon (real PNG, any requested size).
 * Converts the store's configured favicon/logo to a square PNG via Sharp; only
 * falls back to a branded initials tile when no brand mark exists or Sharp is
 * unavailable on the runtime. Used by /manifest.json, /admin-manifest.json and
 * the root layout icons so the browser never receives a fake renamed icon.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size: rawSize } = await params;
  const parsed = Number.parseInt(rawSize, 10);
  const size = ALLOWED_SIZES.has(parsed) ? parsed : 192;

  let storeName = process.env.NEXT_PUBLIC_BRAND_NAME || 'Store';
  let accent = DEFAULT_ICON_ACCENT;
  let sourceUrl: string | null = null;

  try {
    const settings = await getSettings();
    storeName = settings.store_name || storeName;
    accent = safeIconColor(settings.header_top_bar_bg);
    sourceUrl = getBrandingSourceUrl(settings);
  } catch {
    // Fall back to env brand + default accent when settings are unavailable.
  }

  if (sourceUrl) {
    let origin = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
    try {
      origin = new URL(request.url).origin || origin;
    } catch {
      // keep env fallback
    }
    const source = await fetchBrandingSource(sourceUrl, origin);
    if (source) {
      const png = await renderBrandingPng(source.buffer, size, size === 192 || size === 512 ? 0.08 : 0.06);
      if (png) return pngResponse(png, ICON_CACHE);
    }
  }

  return renderInitialsIconResponse(storeName, accent, size, ICON_CACHE);
}
