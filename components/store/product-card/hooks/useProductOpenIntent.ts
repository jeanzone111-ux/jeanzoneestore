'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePrefetchOnIntent, useAutoWarm } from '@/lib/hooks/useIntentPrefetch';

/**
 * useProductOpenIntent — ONE shared behaviour for every product card link
 * (RULE SSOT1 + RULE F1b, storefront side).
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
 *  1. `intentProps` → attach to the card link. TAP/PRESS (pointerdown, touchstart,
 *     keyboard focus) prefetches immediately — the finger is already committed and
 *     the payload is usually in flight before the click lands. HOVER is debounced
 *     (~120 ms, cancelled on leave) so sweeping a cursor across a grid cannot fire
 *     a download per card; both paths share one hard per-view cap (see
 *     `usePrefetchOnIntent`) and a data-saver guard.
 *  2. `beginOpen` + `isOpening` → instant "opening" feedback. The card dims and
 *     shows a spinner the moment it is tapped, so a slow network never looks like
 *     a dead tap. It is `pointer-events-none` (never swallows the navigation) and
 *     a watchdog clears it, so a failed navigation can never leave a card stuck
 *     in the loading state (RULE PWA5).
 *  3. `warmLikely` → the ONE card the shopper has settled on (touch devices) is
 *     warmed without a gesture, budget- and data-saver-gated.
 *
 * Safety: nothing here blocks navigation, delays a click, or holds state that
 * outlives the tap — worst case (budget exhausted / data saver on) it degrades to
 * exactly the old cold-tap behaviour, never to a broken or slower tap.
 */
export type ProductOpenIntentProps = {
  onPointerDown: () => void;
  onTouchStart: () => void;
  onFocus: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onPointerCancel: () => void;
};

/** Delay before a hover counts as intent (avoids grid-sweep prefetch storms). */
const HOVER_INTENT_MS = 120;

export function useProductOpenIntent(href: string) {
  const prefetch = usePrefetchOnIntent();
  const autoWarm = useAutoWarm();
  const [isOpening, setIsOpening] = useState(false);
  const watchdogRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current === null) return;
    window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = null;
  }, []);

  /** Start warming this product's RSC payload now (cheap, de-duplicated + capped). */
  const warm = useCallback(() => {
    clearHoverTimer();
    if (!href) return;
    prefetch(href);
  }, [prefetch, href, clearHoverTimer]);

  /** Hover/focus intent: arm a short timer instead of firing on every pixel. */
  const warmSoon = useCallback(() => {
    clearHoverTimer();
    if (!href) return;
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      prefetch(href);
    }, HOVER_INTENT_MS);
  }, [prefetch, href, clearHoverTimer]);

  /** Leaving the card before the timer fires cancels the download entirely. */
  const cancelWarmSoon = useCallback(() => {
    clearHoverTimer();
  }, [clearHoverTimer]);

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
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  /**
   * Spread onto the navigable element: press/focus = immediate, hover = debounced,
   * leave = cancel. Memoised so passing it to `Link` never creates new props.
   */
  const intentProps: ProductOpenIntentProps = useMemo(
    () => ({
      onPointerDown: warm,
      onTouchStart: warm,
      onFocus: warm,
      onPointerEnter: warmSoon,
      onPointerLeave: cancelWarmSoon,
      onPointerCancel: cancelWarmSoon,
    }),
    [warm, warmSoon, cancelWarmSoon]
  );

  return { warm, warmSoon, warmLikely, cancelWarmSoon, beginOpen, isOpening, intentProps };
}

/** Back-compat helper for call sites that only have a warm callback. */
export function getIntentProps(warm: () => void) {
  return {
    onPointerEnter: warm,
    onPointerDown: warm,
    onTouchStart: warm,
    onFocus: warm,
  } as const;
}
