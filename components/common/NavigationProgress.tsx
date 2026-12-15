'use client';

import { useEffect, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
// @ts-expect-error — nprogress doesn't ship types, already bundled by nextjs-toploader
import NProgress from 'nprogress';
import { resetAutoWarmBudget } from '@/lib/hooks/useIntentPrefetch';

/** Triggers global top progress bar immediately (also safe for router.push clicks). */
export function startNavigationProgress() {
  if (typeof window === 'undefined') return;
  try {
    NProgress.start();
  } catch {
    // ignore if NProgress unavailable
  }
}

/**
 * NavigationProgress — Global click & tap listener enforcing RULE DS27 (UX-FEEDBACK1):
 *   1. Immediate NProgress bar on ALL internal <Link>/<a> clicks AND router.push/pushState transitions
 *   2. Universal brief visual tap-reaction highlight (`data-tap-active="true"`) on interactive elements
 *      so every tap/click across Admin & Storefront gives instant tactile feedback like native apps.
 */
function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Finish progress bar whenever route changes
  useEffect(() => {
    NProgress.done();
    // A fresh page view gets a fresh auto-warm budget (see useIntentPrefetch).
    resetAutoWarmBudget();
  }, [pathname, searchParams]);

  // Global tap-reaction + link/programmatic navigation listeners
  useEffect(() => {
    const clearTimers = new WeakMap<HTMLElement, number>();
    let navFallbackTimer: number | null = null;

    const armSafetyDone = () => {
      if (navFallbackTimer !== null) window.clearTimeout(navFallbackTimer);
      navFallbackTimer = window.setTimeout(() => {
        NProgress.done();
      }, 10_000);
    };

    const handleCustomNavStart = () => {
      NProgress.start();
      armSafetyDone();
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // 1. Instant tap-reaction blink on clicked interactive controls/rows
      const interactive = target.closest?.(
        'button:not(:disabled):not(.no-press), [role="button"]:not([aria-disabled="true"]):not(.no-press), a[href], [data-clickable-row], tr[id^="order-row-"], div[id^="order-card-mobile-"]'
      ) as HTMLElement | null;

      if (interactive) {
        const prev = clearTimers.get(interactive);
        if (prev) window.clearTimeout(prev);
        interactive.removeAttribute('data-tap-active');
        void interactive.offsetWidth; // restart keyframe cleanly on rapid repeated taps
        interactive.setAttribute('data-tap-active', 'true');
        const t = window.setTimeout(() => {
          interactive.removeAttribute('data-tap-active');
          clearTimers.delete(interactive);
        }, 300);
        clearTimers.set(interactive, t);
      }

      // 2. Internal anchor/Link navigation progress
      const anchor = target.closest?.('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href) return;
      if (
        href.startsWith('http') ||
        href.startsWith('//') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('javascript:') ||
        href.startsWith('#')
      ) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (anchor.target === '_blank') return;

      const currentPath = window.location.pathname + window.location.search;
      if (href === currentPath) return;

      NProgress.start();
      armSafetyDone();
    };

    // Detect router.push navigations triggered programmatically via history.pushState
    const origPushState = window.history.pushState.bind(window.history);
    window.history.pushState = function patchedPushState(...args) {
      const targetUrl = args[2];
      const nextUrl = targetUrl ? String(targetUrl) : '';
      const currentPath = window.location.pathname + window.location.search;
      if (nextUrl && nextUrl !== currentPath && !nextUrl.includes('edit=true')) {
        NProgress.start();
        armSafetyDone();
      }
      return origPushState(...args);
    };

    document.addEventListener('click', handleClick, { capture: true });
    window.addEventListener('app:nav-start', handleCustomNavStart);

    return () => {
      document.removeEventListener('click', handleClick, { capture: true });
      window.removeEventListener('app:nav-start', handleCustomNavStart);
      window.history.pushState = origPushState;
      if (navFallbackTimer !== null) window.clearTimeout(navFallbackTimer);
    };
  }, []);

  return null;
}

export default function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
