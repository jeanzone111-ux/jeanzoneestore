import { ImageResponse } from 'next/og';
import { getSettings } from '@/lib/services/settings';

export const revalidate = 0;

const ALLOWED_SIZES = new Set([180, 192, 512]);
const DEFAULT_ACCENT = '#1a1a2e';

function safeColor(value: string | undefined): string {
  const raw = (value || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
  if (/^rgb(a)?\([0-9,\s.%]+\)$/.test(raw)) return raw;
  return DEFAULT_ACCENT;
}

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Dynamic branded PWA / apple-touch icon (real PNG, any requested size).
 * Used by /manifest.json, /admin-manifest.json and the root layout icons so the
 * browser always receives a valid raster icon — never an SVG/ICO renamed 192/512.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size: rawSize } = await params;
  const parsed = Number.parseInt(rawSize, 10);
  const size = ALLOWED_SIZES.has(parsed) ? parsed : 192;

  let storeName = process.env.NEXT_PUBLIC_BRAND_NAME || 'Store';
  let accent = DEFAULT_ACCENT;
  try {
    const settings = await getSettings();
    storeName = settings.store_name || storeName;
    accent = safeColor(settings.header_top_bar_bg);
  } catch {
    // Fall back to env brand + default accent when settings are unavailable.
  }

  const label = initials(storeName);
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
  response.headers.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  return response;
}
