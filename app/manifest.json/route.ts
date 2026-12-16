import { getSettings } from '@/lib/services/settings';

export const revalidate = 0; // Serve dynamically to ensure dynamic branding updates

export async function GET() {
  try {
    const settings = await getSettings();
    const brandName = settings.store_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Your Store';
    const description = settings.meta_description || settings.tagline || `${brandName} - Online Store`;

    // Use only settings-driven URLs — /favicon.ico itself reads from settings dynamically
    const faviconUrl = settings.favicon_url || settings.logo_url || '/favicon.ico';
    const logoUrl = settings.logo_url || settings.favicon_url || '/favicon.ico';

    const manifestData = {
      id: '/',
      name: `${brandName} - Online Store`,
      short_name: brandName,
      description: description,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#1a1a2e',
      theme_color: '#1a1a2e',
      orientation: 'portrait',
      icons: [
        {
          src: '/api/pwa-icon/192',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any'
        },
        {
          src: '/api/pwa-icon/192',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable'
        },
        {
          src: '/api/pwa-icon/512',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any'
        },
        {
          src: '/api/pwa-icon/512',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable'
        }
      ]
    };

    return new Response(JSON.stringify(manifestData), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
    });
  } catch (error) {
    console.error('Failed to generate dynamic manifest:', error);
    return new Response(JSON.stringify({}), { status: 500 });
  }
}

