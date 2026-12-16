/**
 * Storefront PWA service worker — asset & image acceleration ONLY.
 *
 * Deliberately conservative: it never caches HTML documents or RSC payloads, so
 * prices, stock, cart state and ISR/edge purges stay byte-for-byte live (RULE
 * D12 / C9 — instant price freshness must never be compromised by a local cache).
 *
 * What it caches:
 *   1. `/_next/static/*` → cache-first. Filenames are hashed per build, so a
 *      cached copy can never be stale; repeat visits stop re-downloading JS/CSS.
 *   2. Images (product/banner media) → stale-while-revalidate. Uploaded media
 *      URLs are versioned (`…-<timestamp>.webp`), so a changed image gets a new
 *      URL and the old entry simply falls out of the LRU.
 *   3. Offline shell → only when a navigation fails with no network at all.
 *
 * Never touched: `/admin`, `/api`, non-GET, `?_rsc` payloads, HTML documents.
 */

const VERSION = 'v3';
const STATIC = `static-${VERSION}`;
const MEDIA = `media-${VERSION}`;
const MAX_MEDIA = 120;

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Offline</title>
<style>
  :root{color-scheme:light dark}
  html,body{height:100%}
  body{margin:0;display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f9fafb;color:#111827;padding:24px;text-align:center}
  .card{max-width:340px}
  .ic{width:64px;height:64px;margin:0 auto 16px;border-radius:20px;display:flex;align-items:center;justify-content:center;background:#eef2f7}
  h1{font-size:18px;margin:0 0 8px}
  p{font-size:13px;line-height:1.5;color:#6b7280;margin:0 0 20px}
  button{min-height:44px;padding:0 20px;border:0;border-radius:12px;background:#111827;color:#fff;font-size:14px;font-weight:600}
  @media (prefers-color-scheme:dark){body{background:#0f0f1b;color:#f9fafb}p{color:#a1a1aa}.ic{background:#1b1b2e}button{background:#f9fafb;color:#111827}}
</style></head><body><div class="card">
<div class="ic"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg></div>
<h1>You are offline</h1>
<p>Check your connection — the page will load as soon as you are back online.</p>
<button onclick="location.reload()">Try again</button>
</div></body></html>`;

self.addEventListener('install', () => {
  self.skipWaiting();
});

/** Messages from the app: drop the asset cache after a broken-chunk reload. */
self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'CLEAR_STATIC') {
    event.waitUntil(caches.delete(STATIC));
  } else if (event.data.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC, MEDIA]);
      const names = await caches.keys();
      // Also drops the legacy `pages-*` cache if an older build created one.
      await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

/** Trim a cache to `max` entries (oldest first). */
async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length <= max) return;
  await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
}

/**
 * Hashed build asset: cache-first (immutable by filename), with a 7-day ceiling
 * so a corrupted/partial entry stored on a flaky connection can never poison a
 * visitor forever — after that window the asset is re-fetched and re-cached.
 */
const STATIC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

async function handleStatic(request) {
  const cache = await caches.open(STATIC);
  const cached = await cache.match(request);
  if (cached) {
    const stored = Date.parse(cached.headers.get('date') || '');
    const fresh = Number.isNaN(stored) || Date.now() - stored < STATIC_MAX_AGE_MS;
    if (fresh) return cached;
  }
  const res = await fetch(request);
  if (res && res.ok) cache.put(request, res.clone());
  return res;
}

/** Image: instant from cache, refreshed silently in the background. */
async function handleMedia(request) {
  const cache = await caches.open(MEDIA);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res && res.ok && res.type !== 'opaque') {
        cache.put(request, res.clone()).then(() => trimCache(MEDIA, MAX_MEDIA));
      }
      return res;
    })
    .catch(() => null);
  if (cached) {
    network.catch(() => {});
    return cached;
  }
  const res = await network;
  if (res) return res;
  return new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin) {
    // Admin + API are never intercepted (auth, orders, writes stay live).
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api')) return;
    // RSC payload fetches must always be live.
    if (url.searchParams.has('_rsc') || request.headers.get('RSC') === '1') return;
  }

  // Navigations: network only. Offline → friendly shell (never a stale page).
  if (request.mode === 'navigate') {
    if (!sameOrigin) return;
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
          })
      )
    );
    return;
  }

  if (sameOrigin && url.pathname.startsWith('/_next/static/')) {
    event.respondWith(handleStatic(request));
    return;
  }

  if (request.destination === 'image') {
    event.respondWith(handleMedia(request));
  }
});
