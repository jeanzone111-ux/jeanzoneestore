'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { RefreshCw } from '@/components/common/Icons';
import { triggerAdminPullRefresh } from '@/lib/utils/adminPullRefresh';

interface AdminPullToRefreshProps {
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  onRefresh: () => void | Promise<void>;
}

const DEAD_ZONE_PX = 10;
const TRIGGER_THRESHOLD_PX = 60;
const MAX_PULL_PX = 94;
const REFRESHING_HOLD_PX = 52;
const MIN_SPIN_MS = 450;
const SAFETY_TIMEOUT_MS = 10_000;

function hasScrolledAncestorInside(
  target: EventTarget | null,
  boundary: HTMLElement
): boolean {
  let node = target instanceof HTMLElement ? target : null;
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

function shouldIgnorePullStart(target: EventTarget | null, container: HTMLElement): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [role="dialog"], [aria-modal="true"], .modal-overlay, [data-no-ptr="true"], [data-drag-handle], .cursor-grab'
    )
  ) {
    return true;
  }
  return hasScrolledAncestorInside(target, container);
}

/**
 * SSOT Native PWA Pull-to-Refresh gesture & spinner tray attached to `<main id="admin-main-content">`.
 * Works uniformly across Orders, Products, Inventory, Customers, Abandoned Carts, and all Admin tabs.
 */
export function AdminPullToRefresh({
  scrollContainerRef,
  onRefresh,
}: AdminPullToRefreshProps) {
  const [pullPx, setPullPx] = useState(0);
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
  }>({
    armed: false,
    pulling: false,
    startX: 0,
    startY: 0,
    pullPx: 0,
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

    try {
      await Promise.race([
        Promise.allSettled([
          triggerAdminPullRefresh(),
          Promise.resolve(onRefreshRef.current()),
          minSpin,
        ]),
        timeoutGuard,
      ]);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
      setPullPx(0);
    }
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current || e.touches.length !== 1) return;
      if (el.scrollTop > 1) return;
      if (shouldIgnorePullStart(e.target, el)) return;

      const touch = e.touches[0];
      touchStateRef.current = {
        armed: true,
        pulling: false,
        startX: touch.clientX,
        startY: touch.clientY,
        pullPx: 0,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const state = touchStateRef.current;
      if (!state.armed || isRefreshingRef.current || e.touches.length !== 1) return;

      if (el.scrollTop > 1 && !state.pulling) {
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
        setPullPx(0);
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
      setPullPx(damped);
    };

    const handleTouchEndOrCancel = () => {
      const state = touchStateRef.current;
      if (!state.armed) return;
      const wasPulling = state.pulling;
      const finalPull = state.pullPx;

      state.armed = false;
      state.pulling = false;
      state.pullPx = 0;
      setIsPulling(false);

      if (wasPulling && finalPull >= TRIGGER_THRESHOLD_PX) {
        void executeRefresh();
      } else {
        setPullPx(0);
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEndOrCancel, { passive: true });
    el.addEventListener('touchcancel', handleTouchEndOrCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEndOrCancel);
      el.removeEventListener('touchcancel', handleTouchEndOrCancel);
    };
  }, [scrollContainerRef, executeRefresh]);

  const isVisible = isRefreshing || pullPx > 0;
  const trayHeight = isRefreshing ? REFRESHING_HOLD_PX : pullPx;
  const progress = Math.min(1, pullPx / TRIGGER_THRESHOLD_PX);
  const isReady = pullPx >= TRIGGER_THRESHOLD_PX;
  const rotationDeg = Math.round(progress * 270);

  return (
    <div
      aria-live="polite"
      aria-hidden={!isVisible}
      className={`w-full overflow-hidden flex items-center justify-center select-none pointer-events-none ${
        isVisible ? 'mb-2' : 'mb-0'
      }`}
      style={{
        height: `${trayHeight}px`,
        opacity: isRefreshing ? 1 : Math.min(1, progress * 1.15),
        transition: isPulling
          ? 'none'
          : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, margin-bottom 220ms ease',
      }}
    >
      <div
        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border shadow-sm text-xs font-semibold transition-colors ${
          isRefreshing || isReady
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : 'bg-white border-gray-200 text-gray-600'
        }`}
        style={{
          transform: `scale(${isRefreshing ? 1 : 0.85 + progress * 0.15})`,
          transition: isPulling ? 'none' : 'transform 200ms ease',
        }}
      >
        <span className="inline-flex items-center justify-center w-4 h-4">
          <RefreshCw
            className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-600' : isReady ? 'text-emerald-600' : 'text-gray-500'}`}
            style={
              isRefreshing
                ? undefined
                : { transform: `rotate(${rotationDeg}deg)` }
            }
          />
        </span>
        <span>
          {isRefreshing
            ? 'Refreshing...'
            : isReady
              ? 'Release to refresh'
              : 'Pull to refresh'}
        </span>
      </div>
    </div>
  );
}
