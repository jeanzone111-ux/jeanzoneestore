'use client';

import { useEffect } from 'react';

/**
 * Registers the storefront service worker (`/sw.js`) — the installed-app layer:
 * instant repeat navigations, immutable asset caching, stale-while-revalidate
 * images, and an offline shell.
 *
 * Production only (in `next dev` a SW would fight HMR). Update handling is
 * automatic: a new worker `skipWaiting()`s and claims clients, while
 * `ChunkErrorListener` purges the page cache on deployment skew.
 */
export default function PwaServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        if (cancelled) return;
        // Nudge a waiting worker so installs pick up fixes on the next open.
        reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
        reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          if (!next) return;
          next.addEventListener('statechange', () => {
            if (next.state === 'installed' && navigator.serviceWorker.controller) {
              // New version ready — swap it in silently (hashed assets self-heal).
              next.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      } catch {
        // Registration failures never affect browsing.
      }
    };

    if (document.readyState === 'complete') void register();
    else window.addEventListener('load', register, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener('load', register);
    };
  }, []);

  return null;
}
