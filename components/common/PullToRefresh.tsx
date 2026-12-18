'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from '@/components/common/Icons';
import { Portal } from '@/components/common/Portal';
import { triggerPullRefresh } from '@/lib/utils/pullRefresh';

interface PullToRefreshProps {
  /** Optional scroll container (admin main). Omit for window-scrolling surfaces (storefront). */
  scrollContainerRef?: React.RefObject<HTMLElement | null> | null;
  /** Optional custom refresh action. Defaults to triggering registered handlers + router.refresh(). */
  onRefresh?: () => void | Promise<void>;
  className?: string;
}

const DEAD_ZONE_PX = 10;
/**
 * Refresh fires on FINGER TRAVEL, not on the damped visual pill height.
 * 50px travel after a 10px dead zone (~60px drag) is the comfortable native threshold.
 */
const TRIGGER_TRAVEL_PX = 50;
const MAX_PULL_PX = 94;
const REFRESHING_HOLD_PX = 52;
const MIN_SPIN_MS = 450;
const SAFETY_TIMEOUT_MS = 10_000;

function hasScrolledAncestorInside(
  target: EventTarget | null,
  boundary: HTMLElement | null
): boolean {
  let node: HTMLElement | null =
    target instanceof HTMLElement
      ? target
      : target instanceof Element
        ? target.parentElement
        : null;
  while (node && node !== boundary) {
    if (node.scrollTop > 1) {
      const style = window.getComputedStyle(node);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

function shouldIgnorePullStart(
  target: EventTarget | null,
  boundary: HTMLElement | null
): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [role="dialog"], [aria-modal="true"], .modal-overlay, [data-no-ptr="true"], [data-drag-handle]'
    )
  ) {
    return true;
  }
  return hasScrolledAncestorInside(target, boundary);
}

/**
 * ONE shared PWA Pull-to-Refresh gesture + floating pill tray for Storefront AND Admin
 * (RULE DS28 / RULE PWA4). Works on window-scrolling storefront pages (when no scroll
 * container is passed) and on inner-scroll admin `<main>` containers.
 */
export function PullToRefresh({
  scrollContainerRef,
  onRefresh,
  className = '',
}: PullToRefreshProps) {
  const router = useRouter();
  const [pullPx, setPullPx] = useState(0);
  const [pullTravel, setPullTravel] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isRefreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  const touchStateRef = useRef<{
    armed: boolean;
    pulling: boolean;
    startX: number;
    startY: number;
    pullPx: number;
    travel: number;
  }>({
    armed: false,
    pulling: false,
    startX: 0,
    startY: 0,
    pullPx: 0,
    travel: 0,
  });

  const executeRefresh = useCallback(async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsPulling(false);
    setIsRefreshing(true);
    setPullPx(REFRESHING_HOLD_PX);

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    } catch {
      // ignore unsupported vibrate environments
    }

    const minSpin = new Promise<void>((resolve) => setTimeout(resolve, MIN_SPIN_MS));
    const timeoutGuard = new Promise<void>((resolve) => setTimeout(resolve, SAFETY_TIMEOUT_MS));

    const runRefresh = async () => {
      if (onRefreshRef.current) {
        await onRefreshRef.current();
      } else {
        await triggerPullRefresh();
        router.refresh();
      }
    };

    try {
      await Promise.race([
        Promise.allSettled([runRefresh(), minSpin]),
        timeoutGuard,
      ]);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
      setPullPx(0);
      setPullTravel(0);
    }
  }, [router]);

  useEffect(() => {
    const container = scrollContainerRef?.current ?? null;
    const boundary = container ?? document.body;
    const getScrollTop = () =>
      container
        ? container.scrollTop
        : window.scrollY || document.documentElement.scrollTop || document.scrollingElement?.scrollTop || 0;

    const handleTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current || e.touches.length !== 1) return;
      const target = e.target;
      // Admin scopes the gesture to its inner scroll container (plus the top
      // header, where a native app pull naturally starts) so sidebar/bottom-nav
      // touches never trigger refresh. Storefront is window-scrolling.
      if (
        container &&
        target instanceof Element &&
        !container.contains(target) &&
        !target.closest('header')
      ) {
        return;
      }
      if (getScrollTop() > 2) return;
      if (shouldIgnorePullStart(target, boundary)) return;

      const touch = e.touches[0];
      touchStateRef.current = {
        armed: true,
        pulling: false,
        startX: touch.clientX,
        startY: touch.clientY,
        pullPx: 0,
        travel: 0,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const state = touchStateRef.current;
      if (!state.armed || isRefreshingRef.current || e.touches.length !== 1) return;

      if (getScrollTop() > 2 && !state.pulling) {
        state.armed = false;
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;

      if (!state.pulling) {
        // Disarm immediately on upward scroll or horizontal swipe (tabs/carousels)
        if (dy < 0 || (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy))) {
          state.armed = false;
          return;
        }
        if (dy <= DEAD_ZONE_PX) return;
        state.pulling = true;
        setIsPulling(true);
      }

      if (dy <= 0) {
        state.pullPx = 0;
        state.travel = 0;
        setPullPx(0);
        setPullTravel(0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const effective = Math.max(0, dy - DEAD_ZONE_PX);
      const damped = Math.min(
        MAX_PULL_PX,
        Math.round(MAX_PULL_PX * (1 - Math.exp(-effective / 135)))
      );
      state.pullPx = damped;
      state.travel = effective;
      setPullPx(damped);
      setPullTravel(effective);
    };

    const handleTouchEndOrCancel = () => {
      const state = touchStateRef.current;
      if (!state.armed) return;
      const wasPulling = state.pulling;
      const finalTravel = state.travel;

      state.armed = false;
      state.pulling = false;
      state.pullPx = 0;
      state.travel = 0;
      setIsPulling(false);

      if (wasPulling && finalTravel >= TRIGGER_TRAVEL_PX) {
        setPullTravel(TRIGGER_TRAVEL_PX);
        void executeRefresh();
      } else {
        setPullPx(0);
        setPullTravel(0);
      }
    };

    // Listen at document level so touches inside nested scroll/overflow
    // ancestors and iOS inner-scroll containers never stay invisible to PTR.
    const optsMove: AddEventListenerOptions = { passive: false };
    const optsPassive: AddEventListenerOptions = { passive: true };
    document.addEventListener('touchstart', handleTouchStart, optsPassive);
    document.addEventListener('touchmove', handleTouchMove, optsMove);
    document.addEventListener('touchend', handleTouchEndOrCancel, optsPassive);
    document.addEventListener('touchcancel', handleTouchEndOrCancel, optsPassive);

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEndOrCancel);
      document.removeEventListener('touchcancel', handleTouchEndOrCancel);
    };
  }, [scrollContainerRef, executeRefresh]);

  const isVisible = isRefreshing || pullPx > 0;
  const trayHeight = isRefreshing ? REFRESHING_HOLD_PX : pullPx;
  const progress = Math.min(1, pullTravel / TRIGGER_TRAVEL_PX);
  const isReady = progress >= 1;
  const rotationDeg = Math.round(progress * 270);

  return (
    <Portal>
      <div
        aria-live="polite"
        aria-hidden={!isVisible}
        data-ptr-pill="true"
        className={`fixed inset-x-0 top-0 flex justify-center px-4 pointer-events-none select-none ${className}`}
        style={{
          zIndex: 'var(--z-pull-refresh)' as unknown as number,
          paddingTop: 'max(env(safe-area-inset-top, 0px), 10px)',
          paddingBottom: '8px',
          transform: isVisible ? 'translateY(0)' : 'translateY(calc(-100% - 8px))',
          opacity: isVisible ? 1 : 0,
          transition: isPulling
            ? 'none'
            : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease',
        }}
      >
        <div
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border shadow-lg text-xs font-semibold transition-colors ${
            isRefreshing || isReady
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-white border-gray-200 text-gray-700'
          }`}
          style={{
            height: `${Math.max(34, Math.min(trayHeight, REFRESHING_HOLD_PX))}px`,
            transform: `scale(${isRefreshing ? 1 : 0.88 + progress * 0.12})`,
            transition: isPulling ? 'none' : 'transform 200ms ease, height 200ms ease',
          }}
        >
          <span className="inline-flex items-center justify-center w-4 h-4">
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                isRefreshing ? 'animate-spin text-emerald-600' : isReady ? 'text-emerald-600' : 'text-gray-500'
              }`}
              style={
                isRefreshing
                  ? undefined
                  : { transform: `rotate(${rotationDeg}deg)` }
              }
            />
          </span>
          <span className="whitespace-nowrap">
            {isRefreshing
              ? 'Refreshing...'
              : isReady
                ? 'Release to refresh'
                : 'Pull to refresh'}
          </span>
        </div>
      </div>
    </Portal>
  );
}
