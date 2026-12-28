'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { getProductsPickerAdminAction } from '@/lib/services/products/actions';
import { Order, Product } from '@/lib/types';
import { useOrderCustomerEditing } from './useOrderCustomerEditing';
import { useOrderActions } from './useOrderActions';
import { extractPaymentMethodFromNotes, isPrepaidPaymentMethod } from '@/lib/utils/paymentMethodLabel';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

/** Hard ceiling for the "loading next order" state (see watchdog below). */
const NAV_WATCHDOG_MS = 10_000;
/** A hung adjacent-order request must never hang navigation indefinitely. */
const NAV_FETCH_TIMEOUT_MS = 7_000;

export function useOrderDetailState(initialOrder: Order) {
  const router = useRouter();

  const [order, setOrder] = useState<Order>(initialOrder);
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const isUpdating = isBusy;
  const [isNavigatingOrder, setIsNavigatingOrder] = useState(false);
  const [navDirection, setNavDirection] = useState<'prev' | 'next' | null>(null);
  const [orderSwapAnimation, setOrderSwapAnimation] = useState<{ id: number; dir: 'prev' | 'next' | null } | null>(null);
  const orderSwapSeqRef = useRef(0);
  const navReqIdRef = useRef(0);

  /**
   * Navigation is the ONLY flag that makes the order card non-interactive
   * (`pointer-events-none`). A hung request on a slow/flaky connection (or a
   * superseded navigation whose `applyOrder` early-returns) used to leave this
   * flag stuck ON forever — the admin then reported "kuch der baad koi button
   * kaam nahi karta". This watchdog guarantees the page can never stay blocked.
   */
  useEffect(() => {
    if (!isNavigatingOrder) return;
    const timer = setTimeout(() => {
      setIsNavigatingOrder(false);
      setNavDirection(null);
    }, NAV_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [isNavigatingOrder]);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isEditingOrder, setIsEditingOrder] = useState(false);

  // Sync edit query param cleanly on client after mount (avoids React hydration mismatch #418)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isEditParam = new URLSearchParams(window.location.search).get('edit') === 'true';
    if (isEditParam) {
      queueMicrotask(() => setIsEditingOrder(true));
    }
  }, []);

  const handleOpenEditOrder = useCallback(() => {
    setIsEditingOrder(true);
    if (typeof window !== 'undefined') {
      const currentUrl = new URL(window.location.href);
      if (!currentUrl.searchParams.has('edit')) {
        currentUrl.searchParams.set('edit', 'true');
        window.history.pushState({ editOrder: true, orderId: order.id }, '', currentUrl.toString());
      }
    }
  }, [order.id]);

  const handleCloseEditOrder = useCallback(() => {
    setIsEditingOrder(false);
    if (typeof window !== 'undefined') {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.has('edit')) {
        currentUrl.searchParams.delete('edit');
        if (window.history.state?.editOrder) {
          window.history.back();
        } else {
          window.history.replaceState({ orderId: order.id }, '', currentUrl.toString());
        }
      }
    }
  }, [order.id]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [isFulfillDropdownOpen, setIsFulfillDropdownOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Active filtered order list from sessionStorage (saved by OrderLog with active filters applied)
  const [activeOrderIds, setActiveOrderIds] = useState<string[]>([]);
  const cachedOrdersMapRef = useRef<Record<string, Order>>({});
  const hasNavigatedRef = useRef(false);
  const currentOrderIdRef = useRef(initialOrder.id);

  // Fallback DB-adjacent order IDs (used only if order is not in active filtered cache)
  const [dbPrevOrderId, setDbPrevOrderId] = useState<string | null>(null);
  const [dbNextOrderId, setDbNextOrderId] = useState<string | null>(null);

  // 1. Initialize active order list & cache on mount
  useEffect(() => {
    cachedOrdersMapRef.current[initialOrder.id] = initialOrder;
    try {
      const raw = sessionStorage.getItem('admin_active_orders_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.orderIds) && parsed.orderIds.length > 0) {
          queueMicrotask(() => setActiveOrderIds(parsed.orderIds));
        }
        if (parsed.orders && typeof parsed.orders === 'object') {
          cachedOrdersMapRef.current = {
            ...parsed.orders,
            ...cachedOrdersMapRef.current,
            [initialOrder.id]: initialOrder,
          };
        }
      }
    } catch {
      // Storage error ignored
    }
  }, [initialOrder]);

  // Keep state in sync ONLY on fresh initialOrder if client hasn't navigated
  useEffect(() => {
    if (!hasNavigatedRef.current && initialOrder.id !== currentOrderIdRef.current) {
      currentOrderIdRef.current = initialOrder.id;
      setOrder(initialOrder);
      cachedOrdersMapRef.current[initialOrder.id] = initialOrder;
    }
  }, [initialOrder]);

  // Keep cache updated when current order changes (e.g. status change, note edit)
  useEffect(() => {
    if (!order?.id) return;
    currentOrderIdRef.current = order.id;
    cachedOrdersMapRef.current[order.id] = order;
    try {
      const raw = sessionStorage.getItem('admin_active_orders_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.orders) {
          parsed.orders[order.id] = order;
          sessionStorage.setItem('admin_active_orders_cache', JSON.stringify(parsed));
        }
      }
    } catch {
      // Storage quota error ignored
    }
  }, [order]);

  // Determine current position in active filter list
  const isInActiveList = activeOrderIds.length > 0 && activeOrderIds.includes(order.id);
  const activeIndex = isInActiveList ? activeOrderIds.indexOf(order.id) : -1;

  // Prev = previous order in list (Left arrow ←, index - 1 / newer)
  // Next = next order in list (Right arrow →, index + 1 / older)
  // When the current order is part of the active filtered list saved by Orders Log,
  // navigation MUST stay strictly inside that filtered list — never fall back to
  // all orders at the list edges (e.g. Unfulfilled filter must stay Unfulfilled only).
  // DB adjacency fallback applies ONLY when the detail was opened outside any active filter list.
  const prevOrderId = isInActiveList
    ? (activeIndex > 0 ? activeOrderIds[activeIndex - 1] : null)
    : dbPrevOrderId;

  const nextOrderId = isInActiveList
    ? (activeIndex >= 0 && activeIndex < activeOrderIds.length - 1 ? activeOrderIds[activeIndex + 1] : null)
    : dbNextOrderId;

  const currentIndexDisplay = isInActiveList && activeOrderIds.length > 1
    ? `${activeIndex + 1} of ${activeOrderIds.length}`
    : null;

  // 2. Same-origin API adjacent lookup ONLY when the order is outside the active
  // filtered list (direct URL / no filter cache). Never fetch all-order adjacency
  // for a filtered-list order — its Prev/Next are strictly the filtered IDs.
  useEffect(() => {
    if (isInActiveList) {
      return;
    }

    let isMounted = true;
    const fetchAdjacent = async () => {
      try {
        const res = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}?adjacent=1`, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!res.ok || !isMounted) return;
        const data = (await res.json()) as { order?: Order; prevOrderId?: string | null; nextOrderId?: string | null };
        if (!isMounted) return;
        if (data.order) cachedOrdersMapRef.current[order.id] = data.order;
        setDbPrevOrderId(data.prevOrderId ?? null);
        setDbNextOrderId(data.nextOrderId ?? null);
      } catch {
        // Ignore network errors silently; keep previous state
      }
    };

    void fetchAdjacent();
    return () => {
      isMounted = false;
    };
  }, [order.id, isInActiveList, activeIndex, activeOrderIds.length]);

  // 3. Same-origin background prefetch of adjacent orders so Prev/Next is 0ms instant
  useEffect(() => {
    const idsToPrefetch: string[] = [];
    if (prevOrderId && !cachedOrdersMapRef.current[prevOrderId]) {
      idsToPrefetch.push(prevOrderId);
    }
    if (nextOrderId && !cachedOrdersMapRef.current[nextOrderId]) {
      idsToPrefetch.push(nextOrderId);
    }
    if (idsToPrefetch.length === 0) return;

    let isMounted = true;
    Promise.all(
      idsToPrefetch.map(async (id) => {
        try {
          const res = await fetch(`/api/admin/orders/${encodeURIComponent(id)}`, {
            cache: 'no-store',
            credentials: 'same-origin',
          });
          if (!res.ok || !isMounted) return;
          const data = (await res.json()) as { order?: Order };
          if (isMounted && data.order) {
            cachedOrdersMapRef.current[id] = data.order;
          }
        } catch {
          // Ignore prefetch failure
        }
      })
    );

    return () => {
      isMounted = false;
    };
  }, [prevOrderId, nextOrderId]);

  // 4. Instant 0ms Order Navigation without full-page server roundtrip or ping-pong
  const navigateToOrder = useCallback(async (targetId: string | null, dir: 'prev' | 'next' | null = null) => {
    if (!targetId || targetId === currentOrderIdRef.current) return;

    const reqId = ++navReqIdRef.current;
    hasNavigatedRef.current = true;
    currentOrderIdRef.current = targetId;

    // Close any open popups/editors when switching orders
    setIsDropdownOpen(false);
    setIsFulfillDropdownOpen(false);
    setIsEditingOrder(false);
    setNavDirection(dir);
    setIsNavigatingOrder(true);

    // Scroll to top of order detail smoothly
    if (typeof document !== 'undefined') {
      const mainEl = document.getElementById('admin-main-content');
      if (mainEl && mainEl.scrollTop > 0) {
        mainEl.scrollTop = 0;
      }
    }

    const applyOrder = (target: Order) => {
      if (reqId !== navReqIdRef.current) return;
      currentOrderIdRef.current = target.id;
      orderSwapSeqRef.current += 1;
      setOrderSwapAnimation({ id: orderSwapSeqRef.current, dir });
      setOrder(target);
      const newUrl = `/admin/orders/detail?id=${target.id}`;
      // Update browser address bar and history WITHOUT triggering Next.js server roundtrip
      window.history.replaceState({ orderId: target.id }, '', newUrl);
      // Data is already on screen — release the loading lock immediately so the
      // directional swap animation plays without a dimmed/locked frame.
      setIsNavigatingOrder(false);
      setNavDirection(null);
    };

    // Check in-memory cache first (0ms instant)
    let targetOrder = cachedOrdersMapRef.current[targetId];

    // Check sessionStorage if not in memory
    if (!targetOrder) {
      try {
        const raw = sessionStorage.getItem('admin_active_orders_cache');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.orders && parsed.orders[targetId]) {
            targetOrder = parsed.orders[targetId];
            cachedOrdersMapRef.current[targetId] = targetOrder;
          }
        }
      } catch {}
    }

    if (targetOrder) {
      applyOrder(targetOrder);
      return;
    }

    // Fast same-origin API fetch (works reliably even on slow Pakistan ISPs).
    // Timeout + abort: a request that never settles must not freeze the page.
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = setTimeout(() => controller?.abort(), NAV_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(targetId)}?adjacent=1`, {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller?.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { order?: Order; prevOrderId?: string | null; nextOrderId?: string | null };
        if (reqId !== navReqIdRef.current) return;
        if (data.order) {
          cachedOrdersMapRef.current[targetId] = data.order;
          setDbPrevOrderId(data.prevOrderId ?? null);
          setDbNextOrderId(data.nextOrderId ?? null);
          applyOrder(data.order);
          return;
        }
      }
    } catch {
      // Timeout / aborted / offline → fall through to the router fallback
    } finally {
      clearTimeout(timeoutId);
    }

    // Fallback: router.push if API fetch failed
    if (reqId !== navReqIdRef.current) return;
    router.push(`/admin/orders/detail?id=${targetId}`);
    setTimeout(() => {
      if (reqId === navReqIdRef.current) {
        setIsNavigatingOrder(false);
        setNavDirection(null);
      }
    }, 300);
  }, [router]);

  const handleNavigatePrev = useCallback(() => {
    if (prevOrderId) navigateToOrder(prevOrderId, 'prev');
  }, [prevOrderId, navigateToOrder]);

  const handleNavigateNext = useCallback(() => {
    if (nextOrderId) navigateToOrder(nextOrderId, 'next');
  }, [nextOrderId, navigateToOrder]);

  // Handle URL change or browser popstate (e.g. user taps browser Back/Forward)
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const urlId = params.get('id');
      const isEditParam = params.get('edit') === 'true';

      setIsEditingOrder(isEditParam);

      if (urlId && urlId !== currentOrderIdRef.current) {
        navigateToOrder(urlId);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [navigateToOrder]);

  // 5. Keyboard Arrow Navigation (ArrowLeft = Previous order, ArrowRight = Next order)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isEditingOrder) {
        e.preventDefault();
        handleCloseEditOrder();
        return;
      }

      if (isEditingOrder || lightboxImage) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      if (e.key === 'ArrowLeft') {
        if (prevOrderId) {
          e.preventDefault();
          navigateToOrder(prevOrderId, 'prev');
        }
      } else if (e.key === 'ArrowRight') {
        if (nextOrderId) {
          e.preventDefault();
          navigateToOrder(nextOrderId, 'next');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [nextOrderId, prevOrderId, navigateToOrder, isEditingOrder, lightboxImage, handleCloseEditOrder]);

  // 6. Touch swipe navigation for mobile
  // Swipe Left (finger moves ←) = Next order (→)
  // Swipe Right (finger moves →) = Previous order (←)
  const prevOrderIdRef = useRef(prevOrderId);
  const nextOrderIdRef = useRef(nextOrderId);
  useEffect(() => {
    prevOrderIdRef.current = prevOrderId;
    nextOrderIdRef.current = nextOrderId;
  }, [prevOrderId, nextOrderId]);

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);
  const isSwipingRef = useRef(false);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (isEditingOrder || lightboxImage || isSwipingRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, button, a, [role="dialog"], .prevent-swipe, [data-prevent-swipe]')) return;
    const touch = e.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    touchStartTimeRef.current = Date.now();
  }, [isEditingOrder, lightboxImage]);

  const handleTouchCancel = useCallback(() => {
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    touchStartTimeRef.current = 0;
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null || isSwipingRef.current) return;
    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaY = touch.clientY - touchStartYRef.current;
    const elapsed = Date.now() - touchStartTimeRef.current;

    touchStartXRef.current = null;
    touchStartYRef.current = null;
    touchStartTimeRef.current = 0;

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    // Effortless mobile flick gesture:
    // - Under 600ms
    // - At least 35px horizontal travel
    // - Dominantly horizontal (absX > absY * 1.15)
    if (elapsed < 600 && absX >= 35 && absX > absY * 1.15) {
      if (deltaX < 0 && nextOrderIdRef.current) {
        // Swiped LEFT (finger moves right to left) -> Next order (Right arrow →)
        isSwipingRef.current = true;
        navigateToOrder(nextOrderIdRef.current, 'next');
        setTimeout(() => {
          isSwipingRef.current = false;
        }, 250);
      } else if (deltaX > 0 && prevOrderIdRef.current) {
        // Swiped RIGHT (finger moves left to right) -> Previous order (Left arrow ←)
        isSwipingRef.current = true;
        navigateToOrder(prevOrderIdRef.current, 'prev');
        setTimeout(() => {
          isSwipingRef.current = false;
        }, 250);
      }
    }
  }, [navigateToOrder]);

  const paymentMethod = extractPaymentMethodFromNotes(order.notes, 'Cash on Delivery');
  const isPaid = order.payment_status ? order.payment_status === 'paid' : isPrepaidPaymentMethod(paymentMethod);

  useEffect(() => {
    if (isEditingOrder && allProducts.length === 0) {
      getProductsPickerAdminAction().then(setAllProducts).catch(console.error);
    }
  }, [isEditingOrder, allProducts.length]);

  const customerEditing = useOrderCustomerEditing(order, setOrder, run);
  const actions = useOrderActions(order, setOrder, run);

  return {
    router,
    order, setOrder,
    isUpdating,
    pendingKey,
    isPending,
    isNavigatingOrder,
    navDirection,
    orderSwapAnimation,
    isDropdownOpen, setIsDropdownOpen,
    isEditingOrder, setIsEditingOrder,
    handleOpenEditOrder,
    handleCloseEditOrder,
    allProducts,
    isFulfillDropdownOpen, setIsFulfillDropdownOpen,
    lightboxImage, setLightboxImage,
    prevOrderId, nextOrderId,
    currentIndexDisplay,
    handleNavigateNext,
    handleNavigatePrev,
    navigateToOrder,
    handleTouchStart,
    handleTouchEnd,
    handleTouchCancel,
    paymentMethod, isPaid,
    ...customerEditing,
    ...actions,
  };
}
