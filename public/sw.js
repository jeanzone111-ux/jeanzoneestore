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
 *   2. Offline shell → ONLY after automatic retries fail on real connectivity loss,
 *      with smooth loading wheel + auto-reload when connection returns.
 *
 * Never touched: `/admin`, `/api`, non-GET, `?_rsc` payloads, HTML documents.
 */

const VERSION = 'v6';
const STATIC = `static-${VERSION}`;

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Reconnecting…</title>
<style>
  :root{color-scheme:light dark}
  html,body{height:100%}
  body{margin:0;display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f9fafb;color:#111827;padding:24px;text-align:center}
  .card{max-width:340px;width:100%}
  .ic{width:64px;height:64px;margin:0 auto 16px;border-radius:20px;display:flex;align-items:center;justify-content:center;background:#eef2f7;position:relative}
  .spinner{width:28px;height:28px;border:3px solid rgba(17,24,39,0.18);border-top-color:#e94560;border-radius:50%;animation:spin .8s linear infinite}
  .pulse{width:28px;height:28px;display:none}
  body.idle .spinner{display:none}
  body.idle .pulse{display:block}
  @keyframes spin{to{transform:rotate(360deg)}}
  h1{font-size:18px;margin:0 0 8px}
  p{font-size:13px;line-height:1.5;color:#6b7280;margin:0 0 20px}
  button{min-height:44px;min-width:140px;padding:0 22px;border:0;border-radius:12px;background:#111827;color:#fff;font-size:14px;font-weight:600;cursor:pointer;touch-action:manipulation;transition:transform .12s ease,opacity .12s ease;display:inline-flex;align-items:center;justify-content:center;gap:8px}
  button:active{transform:scale(.96)}
  button:disabled{opacity:.7;cursor:wait}
  .bspin{width:15px;height:15px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite;display:none}
  button.loading .bspin{display:inline-block}
  @media (prefers-color-scheme:dark){
    body{background:#0f0f1b;color:#f9fafb}
    p{color:#a1a1aa}
    .ic{background:#1b1b2e}
    .spinner{border-color:rgba(255,255,255,0.2);border-top-color:#e94560}
    button{background:#f9fafb;color:#111827}
    .bspin{border-color:rgba(17,24,39,.25);border-top-color:#111827}
  }
</style></head><body><div class="card">
<div class="ic">
  <div class="spinner" aria-hidden="true"></div>
  <svg class="pulse" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
</div>
<h1 id="t">Reconnecting…</h1>
<p id="p">Network fluctuated briefly — retrying automatically.</p>
<button id="b" onclick="manualRetry()"><span class="bspin"></span><span id="bt">Try again</span></button>
</div>
<script>
  var btn = document.getElementById('b'), bt = document.getElementById('bt'), t = document.getElementById('t'), p = document.getElementById('p');
  var tries = 0;
  function checkAndReload(isManual) {
    if (isManual) { btn.disabled = true; btn.classList.add('loading'); bt.textContent = 'Checking…'; }
    fetch(location.href, { method: 'GET', cache: 'no-store' }).then(function(res){
      if (res && res.ok) { location.reload(); return; }
      throw new Error('HTTP ' + (res && res.status));
    }).catch(function(){
      if (isManual || tries >= 2) {
        document.body.classList.add('idle');
        t.textContent = 'You are offline';
        p.textContent = 'Check your connection — this page will reload automatically when you are back online.';
        btn.disabled = false; btn.classList.remove('loading'); bt.textContent = 'Try again';
      } else {
        tries++;
        setTimeout(function(){ checkAndReload(false); }, tries * 1200);
      }
    });
  }
  function manualRetry(){ document.body.classList.remove('idle'); t.textContent='Reconnecting…'; checkAndReload(true); }
  window.addEventListener('online', function(){ document.body.classList.remove('idle'); t.textContent='Back online!'; p.textContent='Loading page…'; location.reload(); });
  setTimeout(function(){ checkAndReload(false); }, 900);
</script></body></html>`;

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
      const keep = new Set([STATIC]);
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchNavigationWithRetry(request) {
  const delays = [0, 350, 900];
  let lastErr;
  for (let i = 0; i < delays.length; i++) {
    if (delays[i] > 0) await sleep(delays[i]);
    try {
      const res = await fetch(request.clone(), { cache: 'no-store' });
      if (res) return res;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Navigation fetch failed');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin) {
    if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api')) return;
    if (url.searchParams.has('_rsc') || request.headers.get('RSC') === '1') return;
  }

  // Navigations: retry transient network resets twice before showing animated Reconnecting/Offline shell.
  if (request.mode === 'navigate') {
    if (!sameOrigin) return;
    event.respondWith(
      fetchNavigationWithRetry(request).catch(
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
  }
});
