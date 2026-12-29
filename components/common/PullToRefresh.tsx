'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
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
        // Perform a genuine fresh reload so server data, client state, and images truly refresh (never feels like a dummy spinner!)
        await new Promise<void>((resolve) => setTimeout(resolve, 260));
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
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

  // Physically translate the active page container down during pull so the page
  // feels like a real native rubber-band pull-to-refresh (not a floating AI pill).
  useEffect(() => {
    const target = scrollContainerRef?.current ?? document.querySelector<HTMLElement>('main');
    if (!target) return;
    const offset = isRefreshing ? REFRESHING_HOLD_PX : pullPx;
    if (offset > 0) {
      target.style.transition = isPulling ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)';
      target.style.transform = `translate3d(0, ${offset}px, 0)`;
      target.style.willChange = 'transform';
    } else {
      target.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      target.style.transform = '';
      target.style.willChange = '';
    }
    return () => {
      target.style.transform = '';
      target.style.transition = '';
      target.style.willChange = '';
    };
  }, [pullPx, isPulling, isRefreshing, scrollContainerRef]);

  const isVisible = isRefreshing || pullPx > 0;
  const progress = Math.min(1, pullTravel / TRIGGER_TRAVEL_PX);
  const isReady = progress >= 1;
  const ringRadius = 11;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeOffset = ringCircumference * (1 - (isRefreshing ? 0.72 : progress * 0.85));

  return (
    <Portal>
      <div
        aria-live="polite"
        aria-hidden={!isVisible}
        data-ptr-pill="true"
        className={`fixed inset-x-0 top-0 flex justify-center pointer-events-none select-none ${className}`}
        style={{
          zIndex: 'var(--z-pull-refresh)' as unknown as number,
          paddingTop: 'max(env(safe-area-inset-top, 0px), 10px)',
          transform: isVisible
            ? `translate3d(0, ${Math.max(0, (isRefreshing ? REFRESHING_HOLD_PX : pullPx) * 0.32)}px, 0)`
            : 'translate3d(0, -56px, 0)',
          opacity: isVisible ? Math.min(1, isRefreshing ? 1 : progress * 1.4) : 0,
          transition: isPulling
            ? 'none'
            : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
        }}
      >
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-[0_6px_20px_rgba(0,0,0,0.12)] transition-colors ${
            isRefreshing || isReady
              ? 'bg-white/95 dark:bg-[#1a1a2e]/95 border-[#e94560]/40 text-[#e94560]'
              : 'bg-white/90 dark:bg-[#16162a]/90 border-gray-200/80 dark:border-white/10 text-gray-500 dark:text-gray-300'
          }`}
          style={{
            transform: `scale(${isRefreshing ? 1 : 0.78 + progress * 0.22})`,
            transition: isPulling ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <svg
            viewBox="0 0 28 28"
            className={`h-6 w-6 ${isRefreshing ? 'animate-spin' : ''}`}
            style={isRefreshing ? undefined : { transform: `rotate(${Math.round(progress * 210 - 90)}deg)` }}
            aria-hidden="true"
          >
            <circle
              cx="14"
              cy="14"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.16"
              strokeWidth="2.4"
            />
            <circle
              cx="14"
              cy="14"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={strokeOffset}
            />
          </svg>
        </div>
      </div>
    </Portal>
  );
}
