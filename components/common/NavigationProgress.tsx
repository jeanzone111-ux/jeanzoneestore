'use client';

import { useEffect, useRef, Suspense } from 'react';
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
  const pendingNavElRef = useRef<HTMLElement | null>(null);
  const lastClickedBtnRef = useRef<{ el: HTMLElement; ts: number } | null>(null);

  const clearPendingNavEl = () => {
    const el = pendingNavElRef.current;
    if (el) {
      el.removeAttribute('data-nav-pending');
      el.removeAttribute('aria-busy');
      pendingNavElRef.current = null;
    }
  };

  // Finish progress bar & button spinner whenever route changes
  useEffect(() => {
    NProgress.done();
    clearPendingNavEl();
    // A fresh page view gets a fresh auto-warm budget (see useIntentPrefetch).
    resetAutoWarmBudget();
  }, [pathname, searchParams]);

  // Global tap-reaction + link/programmatic navigation listeners
  useEffect(() => {
    const clearTimers = new WeakMap<HTMLElement, number>();
    let navFallbackTimer: number | null = null;

    const markPendingNav = (el: HTMLElement | null) => {
      clearPendingNavEl();
      if (!el || el.hasAttribute('data-no-nav-spin')) return;
      // Skip giant full-card overlay links (>110px tall) — only spin compact buttons/pills/nav links
      const rect = el.getBoundingClientRect();
      if (rect.height > 110 || rect.width === 0) return;
      el.setAttribute('data-nav-pending', 'true');
      el.setAttribute('aria-busy', 'true');
      pendingNavElRef.current = el;
    };

    const armSafetyDone = () => {
      if (navFallbackTimer !== null) window.clearTimeout(navFallbackTimer);
      navFallbackTimer = window.setTimeout(() => {
        NProgress.done();
        clearPendingNavEl();
      }, 6_000);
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
        if (interactive.tagName === 'BUTTON') {
          lastClickedBtnRef.current = { el: interactive, ts: Date.now() };
        }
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

      // 2. Internal anchor/Link navigation progress + in-button spinner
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

      markPendingNav(anchor);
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
        const recentBtn = lastClickedBtnRef.current;
        if (recentBtn && Date.now() - recentBtn.ts < 350 && document.contains(recentBtn.el)) {
          markPendingNav(recentBtn.el);
        }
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
      clearPendingNavEl();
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
