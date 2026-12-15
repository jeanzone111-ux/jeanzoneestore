'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrefetchOnIntent, useAutoWarm } from '@/lib/hooks/useIntentPrefetch';

/**
 * useProductOpenIntent — ONE shared behaviour for every product card link
 * (RULE SSOT1 + RULE F1, storefront side).
 *
 * Why this exists (measured on the live store, not theory):
 *  - Product pages are static ISR routes, but every card link passed
 *    `prefetch={false}`, which disables the full prefetch Next.js would do for a
 *    static route. So each tap started a COLD RSC request: URL stayed on /shop for
 *    ~700 ms with no visual change, then the page swapped in. That is exactly the
 *    "product open karne pe lazy lagta hai, koi UI load/response nahi" report.
 *  - Waiting for the viewport prefetch of every card is not an option either: a
 *    catalog page holds 12+ links, each with a ~175 KB RSC payload.
 *
 * What it does instead — warm the route only when the shopper proves intent:
 *  1. `intentProps` → attach to the card link. Hover (desktop), touch/pointer-down
 *     (phones, fires ~60–100 ms before the click), and keyboard focus all start
 *     the prefetch, so the payload is already in the client cache (or streaming)
 *     before the tap is registered. First paint pays nothing.
 *  2. `beginOpen` + `isOpening` → instant "opening" feedback. The card dims and
 *     shows a spinner the moment it is tapped, so a slow network never looks like
 *     a dead tap. It is `pointer-events-none` (never swallows the navigation) and
 *     a watchdog clears it, so a failed navigation can never leave a card stuck
 *     in the loading state (RULE PWA5).
 */
/** Spread onto the navigable element (any of hover / touch / focus warms it). */
export function getIntentProps(warm: () => void) {
  return {
    onPointerEnter: warm,
    onPointerDown: warm,
    onTouchStart: warm,
    onFocus: warm,
  } as const;
}

export function useProductOpenIntent(href: string) {
  const prefetch = usePrefetchOnIntent();
  const autoWarm = useAutoWarm();
  const [isOpening, setIsOpening] = useState(false);
  const watchdogRef = useRef<number | null>(null);

  /** Start warming this product's RSC payload (cheap, de-duplicated by the hook). */
  const warm = useCallback(() => {
    if (!href) return;
    prefetch(href);
  }, [prefetch, href]);

  /**
   * Warm without an explicit gesture — for the card the shopper has settled on
   * (touch devices only, budget + data-saver gated). ~34 KB gzipped per warm.
   */
  const warmLikely = useCallback(() => {
    if (!href) return;
    autoWarm(href);
  }, [autoWarm, href]);

  /** Called on tap/click: flip the card into its visible "opening" state. */
  const beginOpen = useCallback(() => {
    setIsOpening(true);
    if (typeof window === 'undefined') return;
    if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
    watchdogRef.current = window.setTimeout(() => {
      setIsOpening(false);
      watchdogRef.current = null;
    }, 10_000);
  }, []);

  useEffect(() => {
    return () => {
      if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
    };
  }, []);

  /** Spread onto the navigable element (any of hover / touch / focus warms it). */
  const intentProps = getIntentProps(warm);

  return { warm, warmLikely, beginOpen, isOpening, intentProps };
}
