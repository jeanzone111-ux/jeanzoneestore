import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { getSettings } from '@/lib/services/settings';
import { getSiteUrl } from '@/lib/site-url-server';

export const dynamic = 'force-dynamic';

function parseHexRgb(raw: string | null): [number, number, number] {
  const clean = (raw || '').replace(/^#/, '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [255, 255, 255];
}

/**
 * Serves the store logo as a trimmed, email-client-safe 32-bit transparent PNG.
 * Gmail's image proxy frequently flattens WebP alpha pixels whose RGB is (0,0,0)
 * into a solid black box; normalizing 0-alpha RGB bytes + serving PNG prevents
 * both black and white boxes across Gmail, Apple Mail, and Outlook.
 */
export async function GET(request: NextRequest) {
  try {
    const settings = await getSettings();
    const rawLogo = (settings.logo_url || '').trim();
    if (!rawLogo) {
      return NextResponse.json({ error: 'Logo not configured' }, { status: 404 });
    }

    const baseUrl = await getSiteUrl({ store_url: settings.store_url });
    const absLogoUrl = /^https?:\/\//i.test(rawLogo)
      ? rawLogo
      : `${baseUrl.replace(/\/$/, '')}${rawLogo.startsWith('/') ? '' : '/'}${rawLogo}`;

    const upstream = await fetch(absLogoUrl, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: 'image/*' },
    });

    if (!upstream.ok) {
      return NextResponse.json({ error: 'Failed to fetch upstream logo' }, { status: 502 });
    }

    const inputBuffer = Buffer.from(await upstream.arrayBuffer());
    const [matteR, matteG, matteB] = parseHexRgb(request.nextUrl.searchParams.get('bg'));

    let pipeline = sharp(inputBuffer);
    try {
      const trimmed = await sharp(inputBuffer).trim({ threshold: 2 }).toBuffer();
      if (trimmed.length > 0) {
        pipeline = sharp(trimmed);
      }
    } catch {
      // Keep original image if trim fails on uniform images
    }

    const { data, info } = await pipeline
      .resize({ width: 360, height: 144, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Replace hidden RGB values on transparent pixels so alpha-stripping proxies
    // blend cleanly to the theme surface instead of solid black (0,0,0).
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] <= 8) {
        data[i] = matteR;
        data[i + 1] = matteG;
        data[i + 2] = matteB;
        data[i + 3] = 0;
      }
    }

    const pngBuffer = await sharp(data, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png({ compressionLevel: 9, palette: false })
      .toBuffer();

    return new NextResponse(new Uint8Array(pngBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: unknown) {
    console.error('[API email-logo] failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Logo processing failed' },
      { status: 500 }
    );
  }
}
