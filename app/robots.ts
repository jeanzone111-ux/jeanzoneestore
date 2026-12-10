import { MetadataRoute } from 'next';
import { getSettings } from '@/lib/services/settings';
import { getSiteUrl } from '@/lib/site-url-server';

export default async function robots(): Promise<MetadataRoute.Robots> {
  let siteUrl = '';
  try {
    const settings = await getSettings();
    siteUrl = await getSiteUrl(settings);
  } catch (e) {
    console.warn('Failed to load settings in robots:', e);
  }

  const disallowedPaths = [
    '/admin',
    '/admin/',
    '/cart',
    '/checkout',
    '/account',
    '/account/',
    '/login',
    '/signup',
    '/reset-password',
    '/wishlist',
    '/track-order',
    '/api',
    '/api/',
    '/*?*sort=',
    '/*?*page=',
    '/*?*filter=',
    '/*?*search=',
    '/*?*q=',
    '/*?*_rsc=',
    '/*?*fbclid=',
    '/*?*utm_',
  ];

  // Search engines & social link preview bots only — no heavy AI/SEO scraper bots
  const allowedBots = [
    'Googlebot',
    'Googlebot-Image',
    'Bingbot',
    'Applebot',
    'facebookexternalhit',
    'Facebot',
    'Twitterbot',
    'WhatsApp',
  ];

  // Block heavy AI training / SEO scraper crawlers that drain serverless CPU
  const blockedScraperBots = [
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'PerplexityBot',
    'Perplexity-User',
    'Google-Extended',
    'ClaudeBot',
    'anthropic-ai',
    'Claude-Web',
    'Amazonbot',
    'CCBot',
    'cohere-ai',
    'YouBot',
    'DuckAssistBot',
    'Bytespider',
    'Diffbot',
    'AhrefsBot',
    'SemrushBot',
    'MJ12bot',
    'DotBot',
    'BLEXBot',
    'DataForSeoBot',
  ];

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: disallowedPaths,
      },
      ...allowedBots.map((bot) => ({
        userAgent: bot,
        allow: '/',
        disallow: disallowedPaths,
      })),
      ...blockedScraperBots.map((bot) => ({
        userAgent: bot,
        disallow: '/',
      })),
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl || undefined,
  };
}
