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

export const revalidate = 0; // Fully dynamic — reads from store settings

const FAVICON_CACHE = 'public, max-age=300, stale-while-revalidate=3600';
const FAVICON_SIZE = 64;

function isIcoContentType(contentType: string): boolean {
  return contentType === 'image/x-icon' || contentType === 'image/vnd.microsoft.icon';
}

/**
 * Dynamic favicon.
 *  - A real `.ico` source is served as-is (never renamed).
 *  - Any raster/SVG source is converted to a crisp square PNG via Sharp.
 *  - If Sharp is unavailable but the source is already an image, it is served
 *    with its real content type.
 *  - With no configured favicon/logo, a branded initials PNG is generated —
 *    never a transparent 1x1 placeholder.
 */
export async function GET(request: Request) {
  let storeName = process.env.NEXT_PUBLIC_BRAND_NAME || 'Store';
  let accent = DEFAULT_ICON_ACCENT;
  let sourceUrl: string | null = null;

  try {
    const settings = await getSettings();
    storeName = settings.store_name || storeName;
    accent = safeIconColor(settings.header_top_bar_bg);
    sourceUrl = getBrandingSourceUrl(settings);
  } catch {
    // use env brand + default accent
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
      if (isIcoContentType(source.contentType)) {
        return new Response(new Uint8Array(source.buffer), {
          headers: {
            'Content-Type': 'image/x-icon',
            'Cache-Control': FAVICON_CACHE,
          },
        });
      }

      const png = await renderBrandingPng(source.buffer, FAVICON_SIZE, 0.04);
      if (png) return pngResponse(png, FAVICON_CACHE);

      // Sharp unavailable (edge): serve the original image bytes if raster/SVG.
      if (
        source.contentType.startsWith('image/') &&
        !isIcoContentType(source.contentType)
      ) {
        return new Response(new Uint8Array(source.buffer), {
          headers: {
            'Content-Type': source.contentType,
            'Cache-Control': FAVICON_CACHE,
          },
        });
      }
    }
  }

  return renderInitialsIconResponse(storeName, accent, FAVICON_SIZE, FAVICON_CACHE);
}
