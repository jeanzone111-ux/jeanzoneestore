import type { NextConfig } from "next";

// Report-only first (never breaks checkout/auth); switch to enforcing after
// reviewing reports. Supabase auth/rest goes same-origin via /api proxy or https.
const CONTENT_SECURITY_POLICY_REPORT_ONLY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ');

const PERMISSIONS_POLICY =
  'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.NEXT_OUTPUT_STANDALONE === 'true' ? { output: 'standalone' as const } : {}),
  images: {
    unoptimized: true,
    minimumCacheTTL: 2592000, // 30 days
    deviceSizes: [375, 640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
      },
    ],
  },
  // Allow large HEIC/RAW file uploads to the image API route (up to 25MB)
  experimental: {
    // Keep client router cache warm so Back/Forward navigation is instant (0ms) with zero reload flash
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
    serverActions: {
      bodySizeLimit: '25mb',
    },
    optimizePackageImports: [
      'lucide-react',
      'date-fns',
      '@radix-ui/react-dialog',
      '@radix-ui/react-select',
      '@radix-ui/react-tabs',
      '@radix-ui/react-switch',
      'embla-carousel-react',
      'embla-carousel-autoplay',
    ],
  },
  async headers() {
    const rules: Array<{ source: string; headers: Array<{ key: string; value: string }> }> = [];

    // NOTE: Do NOT override Cache-Control on /_next/static/* here; Next.js natively applies
    // "public, max-age=31536000, immutable" only to 200 chunk responses without caching 404s.

    rules.push(
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'Permissions-Policy',
            value: PERMISSIONS_POLICY,
          },
          {
            key: 'Content-Security-Policy-Report-Only',
            value: CONTENT_SECURITY_POLICY_REPORT_ONLY,
          },
        ],
      },
      {
        source: '/fonts/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/cart',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store',
          },
        ],
      },
      {
        source: '/checkout',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store',
          },
        ],
      },
      {
        source: '/account',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
          {
            key: 'CDN-Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
        ],
      },
      {
        source: '/account/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
          {
            key: 'CDN-Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
        ],
      },
      {
        source: '/login',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
          {
            key: 'CDN-Cache-Control',
            value: 'no-store, no-cache, must-revalidate',
          },
        ],
      },
      {
        source: '/admin',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet',
          },
        ],
      },
      {
        source: '/admin/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet',
          },
        ],
      },
      {
        source: '/storage/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
          {
            key: 'CDN-Cache-Control',
            value: 'public, s-maxage=31536000, immutable',
          },
        ],
      },
      {
        source: '/product/:slug*',
        headers: [
          {
            key: 'Cache-Tag',
            value: 'product, products',
          },
        ],
      },
      {
        source: '/category/:slug*',
        headers: [
          {
            key: 'Cache-Tag',
            value: 'category, categories',
          },
        ],
      },
      {
        source: '/shop',
        headers: [
          {
            key: 'Cache-Tag',
            value: 'shop, products',
          },
        ],
      },
      {
        source: '/',
        headers: [
          {
            key: 'Cache-Tag',
            value: 'homepage, banners',
          },
        ],
      },
      {
        source: '/((?!api|_next|static|fonts|storage|cart|checkout|account|login|admin).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, s-maxage=2592000, must-revalidate',
          },
          {
            key: 'CDN-Cache-Control',
            value: 'public, s-maxage=2592000, stale-while-revalidate=86400',
          },
        ],
      },
    );

    return rules;
  },
  async rewrites() {
    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
    const r2Base = (process.env.R2_PUBLIC_BASE || '').replace(/\/+$/, '');

    // Reverse proxy for storage images. One switch flips every stored
    // Supabase URL to R2 without touching the database (reversible mapping):
    //   R2_PUBLIC_BASE set  -> /storage/* served from R2
    //   R2_PUBLIC_BASE empty-> /storage/* served from Supabase
    const storageDestination = r2Base
      ? `${r2Base}/:path*`
      : supabaseUrl
        ? `${supabaseUrl}/storage/v1/object/public/:path*`
        : '';

    const storageRewrites = storageDestination
      ? [
          {
            source: '/storage/v1/object/public/:path*',
            destination: storageDestination,
          },
          {
            source: '/storage/:path*',
            destination: storageDestination,
          },
        ]
      : [];

    return [
      ...storageRewrites,
      {
        source: '/:key.txt',
        destination: '/api/indexnow/key?key=:key',
      },
      {
        source: '/google:code.html',
        destination: '/api/google-verify?code=:code',
      },
      {
        source: '/catalog.xml',
        destination: '/api/meta/catalog.xml',
      },
      {
        source: '/api/meta/feed.xml',
        destination: '/api/meta/catalog.xml',
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/adim',
        destination: '/admin',
        permanent: true,
      },
      {
        source: '/admi',
        destination: '/admin',
        permanent: true,
      },
      {
        source: '/admn',
        destination: '/admin',
        permanent: true,
      },
      {
        source: '/adminn',
        destination: '/admin',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
