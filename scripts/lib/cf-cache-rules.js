/**
 * scripts/lib/cf-cache-rules.js — SINGLE SOURCE OF TRUTH for Cloudflare cache rules.
 *
 * Used by BOTH:
 *   - scripts/deploy-cloudflare-rules.js  (clone:setup / single store)
 *   - scripts/update-cf-cache-rules.mjs   (cf:rules:all / multi store)
 *
 * RULE CF-MANDATORY + RULE SSOT1: never duplicate the rule list again.
 *
 * IMPORTANT (2026-10-22 audit): do NOT force a short TTL here. The rule is
 * 30 days on purpose — every admin write purges the edge
 * (`revalidateStorefrontEdge` → purge_everything), so freshness does not depend
 * on the TTL. A short TTL only multiplies Vercel origin hits and burns
 * bandwidth (the exact reason this rule caches HTML at all).
 *
 * Cloudflare keeps HTML cache-eligible once a rule says `cache: true`, so if a
 * store ever serves stale pages, fix the PURGE path — never lower this TTL.
 */

'use strict';

const DYNAMIC_PATHS = [
  '/cart',
  '/checkout',
  '/account',
  '/api',
  '/admin',
  '/wishlist',
  '/order',
  '/login',
  '/signup',
  '/reset-password',
];

// Paths that must bypass cache but are NOT real pages:
//   /.well-known/ — SSL probe pings (1.4k/day fake health checks)
//   /cdn-cgi/     — Cloudflare internal (RUM analytics, etc.)
//   /s7pc/        — Third-party tracking scripts
// These are excluded from html-pages caching so they don't inflate
// "uncached HTML" metrics and waste Vercel invocations.
const PROBE_BYPASS_PATHS = [
  '/.well-known/',
  '/cdn-cgi/',
  '/s7pc/',
  // PWA shell files must always be fetched fresh, otherwise a cached `sw.js`
  // pins an old service worker (and a cached manifest hides icon/name fixes).
  '/sw.js',
  '/manifest.json',
];

const PROBE_BYPASS_EXPR = PROBE_BYPASS_PATHS.map(
  (p) => `(http.request.uri.path contains "${p}")`
).join(' or ');

const DYNAMIC_BYPASS_EXPR = DYNAMIC_PATHS.map(
  (p) => `(http.request.uri.path contains "${p}")`
).join(' or ');

// Combined expression — dynamic user routes + probe/bot paths
const ALL_BYPASS_EXPR = `${DYNAMIC_BYPASS_EXPR} or ${PROBE_BYPASS_EXPR}`;

/**
 * CRITICAL (2026-12-02): Next.js App Router client navigation fetches the SAME
 * URL with `?_rsc=<hash>` + a `RSC: 1` header and expects `text/x-component`
 * (flight data) instead of HTML. If the edge cache key ignores the query string,
 * the HTML response and the RSC response share ONE cache entry — whichever is
 * cached first is then served to the other. Symptoms: raw flight data shown on a
 * product page, "Failed to fetch RSC payload", React error #441, blank/poisoned
 * navigation. RSC requests must NEVER touch the edge cache.
 */
const RSC_BYPASS_EXPR =
  '(http.request.uri.query contains "_rsc=") or any(http.request.headers["rsc"][*] ne "")';

// Ad/analytics params only — stripped from the cache key so paid traffic still
// shares one entry. Everything else (page, sort, category, filter, search, _rsc…)
// MUST stay part of the key or the edge serves the wrong page.
const TRACKING_QUERY_PARAMS = [
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'ttclid',
  'twclid',
  'yclid',
  'srsltid',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'utm_source_platform',
  'utm_creative_format',
  'utm_marketing_tactic',
];

/**
 * @param {{ customCacheKey?: boolean }} [options]
 *   `customCacheKey` — Cloudflare only allows "Cache Key" overrides on paid
 *   plans. When the zone is on Free, callers pass `false` and Cloudflare's
 *   default key (full query string) is used, which is already correct.
 * @returns {Array<object>} Cloudflare `http_request_cache_settings` rules.
 */
function buildCacheRules(options = {}) {
  const { customCacheKey = true } = options;
  return [
    {
      // MUST be first: the App Router's flight-data requests share the page URL.
      // Caching them poisons HTML (or vice-versa) — see RSC_BYPASS_EXPR comment.
      expression: RSC_BYPASS_EXPR,
      description: 'no-cache-rsc',
      action: 'set_cache_settings',
      action_parameters: { cache: false },
    },
    {
      // Block caching for dynamic user routes AND probe/bot paths
      expression: ALL_BYPASS_EXPR,
      description: 'no-cache-dynamic',
      action: 'set_cache_settings',
      action_parameters: { cache: false },
    },
    {
      expression: '(http.request.uri.path contains "/_next/static/")',
      description: 'static-assets',
      action: 'set_cache_settings',
      action_parameters: {
        cache: true,
        edge_ttl: { mode: 'override_origin', default: 31536000 },
      },
    },
    {
      expression:
        '(http.request.uri.path wildcard "/storage/*") or (http.request.uri.path wildcard "/product-images/*") or (http.host wildcard "img.*")',
      description: 'storage-images',
      action: 'set_cache_settings',
      action_parameters: {
        cache: true,
        edge_ttl: { mode: 'override_origin', default: 31536000 },
        browser_ttl: { mode: 'override_origin', default: 31536000 },
      },
    },
    {
      // Only cache real HTML pages — excludes dynamic + probe paths.
      // cache_key strips tracking params (fbclid, utm_*, etc.) so every FB/TikTok
      // ad click hits the same cache key → no per-impression MISS storm.
      expression: `(http.request.uri.path wildcard "/*") and not (${ALL_BYPASS_EXPR}) and not (${RSC_BYPASS_EXPR})`,
      description: 'html-pages',
      action: 'set_cache_settings',
      action_parameters: {
        cache: true,
        // 30 days (2592000s) per RULE CF-MANDATORY — every admin save/purge clears
        // Cloudflare immediately via revalidateStorefrontEdge().
        edge_ttl: { mode: 'override_origin', default: 2592000 },
        browser_ttl: { mode: 'override_origin', default: 0 },
        // Strip ONLY ad/analytics params. `exclude: { all: true }` was a bug:
        // it collapsed every query variation (page/sort/category/search/_rsc)
        // into one cache key, so a category or product URL could be served
        // another variant's cached response.
        ...(customCacheKey
          ? {
              cache_key: {
                custom_key: {
                  query_string: {
                    exclude: { params: TRACKING_QUERY_PARAMS },
                  },
                },
              },
            }
          : {}),
      },
    },
    {
      // Public read-only product & review XML feeds (Meta/Google) — cache 1 hour on CF edge
      // so repeated bot/feed fetches don't invoke origin Serverless Functions every hit.
      expression:
        '(http.request.uri.path in {"/api/meta/catalog.xml" "/api/reviews/feed.xml" "/api/reviews/google-product-reviews.xml"})',
      description: 'public-xml-feeds',
      action: 'set_cache_settings',
      action_parameters: {
        cache: true,
        edge_ttl: { mode: 'override_origin', default: 3600 },
        browser_ttl: { mode: 'override_origin', default: 300 },
      },
    },
  ];
}

module.exports = {
  buildCacheRules,
  DYNAMIC_PATHS,
  PROBE_BYPASS_PATHS,
  DYNAMIC_BYPASS_EXPR,
  PROBE_BYPASS_EXPR,
  ALL_BYPASS_EXPR,
  RSC_BYPASS_EXPR,
  TRACKING_QUERY_PARAMS,
};
