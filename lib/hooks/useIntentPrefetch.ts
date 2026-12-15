'use client';

import { useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Intent-based route prefetch (RULE F1 / RULE QUOTA1).
 *
 * Catalog routes (/shop, /wishlist, category pages) carry the full product
 * list inside their RSC payload. Next's eager `prefetch={true}` downloads that
 * payload for every visible link on first paint — measured ~3 MB on the home
 * page — which delays LCP and burns mobile data for pages nobody opened.
 *
 * Product pages are a different story: a product payload is only ~34 KB gzipped
 * (~157 KB raw), and a cold one costs a full origin roundtrip (~1 s on a slow
 * PK connection). So we warm product routes as soon as the shopper shows intent,
 * and never prefetch a whole catalog grid.
 *
 * Usage (loop-safe, one hook at the top of the component):
 *
 *   const prefetch = usePrefetchOnIntent();
 *   <Link prefetch={false} onMouseEnter={() => prefetch(href)} onTouchStart={() => prefetch(href)} />
 *
 * Navigation stays instant (hover / focus / touch proves intent before the
 * tap lands), while first paint never pays for the catalog payload.
 */
/**
 * Hard ceiling on gesture-driven warms per page view.
 *
 * A `prefetch={false}` card warms on hover/touch, which is exactly what we want —
 * but a desktop cursor sweeping a 24-card grid, or a fast scroll on a touch
 * device, must never turn into 24 RSC downloads. Measured payload is ~34 KB
 * gzipped per product, so this cap bounds the worst case at ~400 KB per view.
 */
const MAX_INTENT_WARMS = 12;
let intentWarmedThisView = 0;

export function usePrefetchOnIntent() {
  const router = useRouter();
  const requested = useRef<Set<string>>(new Set());

  return useCallback(
    (href: string) => {
      if (!href || href.startsWith('http') || href.startsWith('#') || requested.current.has(href)) return;
      if (intentWarmedThisView >= MAX_INTENT_WARMS) return;
      intentWarmedThisView += 1;
      requested.current.add(href);
      router.prefetch(href);
    },
    [router]
  );
}

/**
 * Budget for automatic (no explicit intent) warms per page view.
 *
 * One settled card is warmed on touch devices so the card the shopper is reading
 * opens instantly. The cap keeps a long browsing session from turning into a
 * prefetch storm on metered mobile data.
 */
const AUTO_WARM_MAX = 6;
let autoWarmedThisView = 0;

/** Called on every route change (NavigationProgress) so the budgets are per page view. */
export function resetAutoWarmBudget() {
  autoWarmedThisView = 0;
  intentWarmedThisView = 0;
}

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

/** True when the browser asks us to go easy on data (Save-Data / 2G). */
function isDataSaver(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

/**
 * useAutoWarm — warm ONE likely-next route without an explicit gesture (used for
 * the card the shopper has settled on). Budget- and data-saver-gated, de-duped
 * by the same cache as `usePrefetchOnIntent`.
 */
export function useAutoWarm() {
  const prefetch = usePrefetchOnIntent();

  return useCallback(
    (href: string) => {
      if (!href) return;
      if (autoWarmedThisView >= AUTO_WARM_MAX) return;
      if (isDataSaver()) return;
      autoWarmedThisView += 1;
      prefetch(href);
    },
    [prefetch]
  );
}
