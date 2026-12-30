'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  pktStartMs, pktEndMs, pktStartMsFromYMD, pktEndMsFromYMD,
} from '@/lib/utils/dateFilters';
import { Order, StoreSettings } from '@/lib/types';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { mapOrderRow, isOrderPaid, isOrderUnfulfilled, isOrderFulfilled, OrderRow } from '../orderLogUtils';
import { useOrderLogBulkActions } from './useOrderLogBulkActions';
import {
  buildOrdersCacheKey,
  getCachedOrders,
  setCachedOrders,
  invalidateOrdersCache,
  consumeOrdersCacheDirty,
  saveActiveOrdersCache,
} from '../ordersCache';
import {
  isRealNewOrderPayload,
  OrderRealtimeCandidate,
} from '@/lib/utils/orderChime';
import { getOrderNavContext, restoreOrderScrollAndHighlight, ORDERS_FILTER_STORAGE_KEY } from '@/lib/hooks/useOrderNav';
import { notifyAdminCountsChanged } from '@/lib/utils/adminCountsSync';
import { usePullToRefresh } from '@/lib/utils/pullRefresh';
import type { OrdersFilterSummary } from '@/app/api/admin/orders/route';

export interface BookerQuickTag {
  id: string;
  name: string;
  code: string;
}

export interface CustomerFilter {
  id?: string;
  phone?: string;
  name?: string;
}

export type OrderLogTab = 'all' | 'unfulfilled' | 'fulfilled' | 'unpaid' | 'open' | 'archived' | 'pos';

const BASE_TABS: readonly OrderLogTab[] = ['all', 'unfulfilled', 'fulfilled', 'unpaid', 'open', 'archived'];

interface UseOrderLogStateProps {
  initialOrders: Order[];
  initialTotalRows?: number;
  initialDateFilter?: string;
  initialTab?: string;
  settings: StoreSettings;
}

export function useOrderLogState({
  initialOrders,
  initialTotalRows,
  initialDateFilter = 'today',
  initialTab,
  settings,
}: UseOrderLogStateProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [summary, setSummary] = useState<OrdersFilterSummary | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [bookerTags, setBookerTags] = useState<BookerQuickTag[]>([]);

  const initialResolvedTab: OrderLogTab =
    initialTab && (BASE_TABS as readonly string[]).includes(initialTab)
      ? (initialTab as OrderLogTab)
      : 'all';

  // Layout and view states
  const [isFullWidth, setIsFullWidth] = useState(false);
  const [activeTab, setActiveTab] = useState<OrderLogTab>(initialResolvedTab);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [isNoteExpanded, setIsNoteExpanded] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);

  // Order Creator Canvas
  const [isCreateCanvasOpen, setIsCreateCanvasOpen] = useState(false);

  // Column Visibility Customizer
  const [visibleColumns] = useState<string[]>([
    'order', 'date', 'customer', 'channel', 'total', 'paymentStatus', 'fulfillmentStatus', 'items', 'deliveryStatus', 'paymentMethod'
  ]);
  const [sortKey] = useState<'date-desc' | 'date-asc' | 'order-asc' | 'order-desc' | 'customer-asc' | 'customer-desc' | 'total-desc' | 'total-asc'>('date-desc');

  // Search & Filters inputs (initialized with deterministic defaults matching SSR)
  const [searchQuery, setSearchQuery] = useState('');
  const [noteQuery, setNoteQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>(initialDateFilter);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerFilter | null>(null);
  const [selectedCoupon, setSelectedCoupon] = useState<string | null>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [totalRows, setTotalRows] = useState(initialTotalRows ?? initialOrders.length);

  const isFirstFetch = useRef(true);
  const prevSearchTermRef = useRef('');
  const prevNoteTermRef = useRef('');
  const prevInitialOrdersRef = useRef(initialOrders);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeReqIdRef = useRef(0);

  useEffect(() => {
    if (prevInitialOrdersRef.current === initialOrders) return;
    prevInitialOrdersRef.current = initialOrders;
    if (!selectedCustomer && !selectedCoupon && !searchQuery.trim() && dateFilter === initialDateFilter && statusFilter === 'all' && activeTab === 'all') {
      setOrders(initialOrders);
      setTotalRows(initialTotalRows ?? initialOrders.length);
    }
  }, [initialOrders, initialTotalRows, selectedCustomer, selectedCoupon, searchQuery, dateFilter, initialDateFilter, statusFilter, activeTab]);

  /**
   * Shared API fetch helper for Orders Log with abort + timeout + request-ID guard.
   * Aborting prior requests and only letting the latest request clear `isRefreshing`
   * guarantees the table can never get stuck on the loading skeleton.
   */
  const fetchOrdersFromApi = async (
    params: Record<string, string | number | undefined>,
    options: { silent?: boolean; errorMessage: string }
  ): Promise<{ orders: Order[]; totalCount: number } | null> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++activeReqIdRef.current;

    if (!options.silent) {
      setIsRefreshing(true);
    }

    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 25_000);

    try {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') {
          qs.set(k, String(v));
        }
      });

      const res = await fetch(`/api/admin/orders?${qs.toString()}`, {
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'same-origin',
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }

      const data = await res.json();
      if (reqId !== activeReqIdRef.current) return null;

      const loadedOrders = (data.orders || []) as Order[];
      const count = typeof data.totalCount === 'number' ? data.totalCount : loadedOrders.length;
      setOrders(loadedOrders);
      setTotalRows(count);
      setSummary((data.summary as OrdersFilterSummary | undefined) ?? null);
      return { orders: loadedOrders, totalCount: count };
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort && !timedOut) {
        // Superseded by a newer search/filter request
        return null;
      }
      console.error('[useOrderLogState] fetchOrdersFromApi error:', err);
      toast.error(timedOut ? 'Orders request timed out. Please try again.' : options.errorMessage);
      return null;
    } finally {
      clearTimeout(timeoutId);
      if (reqId === activeReqIdRef.current) {
        setIsRefreshing(false);
      }
    }
  };

  // Global order search: searches the full orders table (order no, customer, phone,
  // tracking, courier, coupon, notes) while honoring active tab & status filters.
  const searchOrders = async (
    rawQuery: string,
    tab = activeTab,
    stFilter = statusFilter
  ) => {
    const term = rawQuery.trim();
    if (!term) return;
    await fetchOrdersFromApi(
      {
        search: term,
        note: noteQuery.trim() || undefined,
        coupon: selectedCoupon || undefined,
        tab,
        status: stFilter,
        limit: 200,
      },
      { errorMessage: 'Failed to search orders' }
    );
  };

  const fetchOrdersForCustomer = async (
    cust: CustomerFilter,
    tab = activeTab,
    stFilter = statusFilter
  ) => {
    await fetchOrdersFromApi(
      {
        customerId: cust.id,
        customerPhone: cust.phone,
        customerName: cust.name,
        coupon: selectedCoupon || undefined,
        tab,
        status: stFilter,
        limit: 200,
      },
      { errorMessage: 'Failed to load customer orders' }
    );
  };

  const fetchOrdersForCoupon = async (
    coupon: string,
    tab = activeTab,
    stFilter = statusFilter
  ) => {
    const code = coupon.trim().toUpperCase();
    if (!code) return;
    await fetchOrdersFromApi(
      {
        coupon: code,
        tab,
        status: stFilter,
        limit: 200,
      },
      { errorMessage: 'Failed to load coupon orders' }
    );
  };

  const clearCouponFilter = () => {
    abortControllerRef.current?.abort();
    setSelectedCoupon(null);
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.delete('coupon');
      params.delete('page');
      const newQs = params.toString();
      const newUrl = window.location.pathname + (newQs ? '?' + newQs : '');
      window.history.replaceState(null, '', newUrl);
      try {
        const savedRaw = sessionStorage.getItem(ORDERS_FILTER_STORAGE_KEY);
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          delete saved.selectedCoupon;
          saved.currentPage = 1;
          sessionStorage.setItem(ORDERS_FILTER_STORAGE_KEY, JSON.stringify(saved));
        }
        sessionStorage.setItem('admin_orders_return_url', newUrl);
      } catch {}
    }
    if (searchQuery.trim()) {
      fetchOrdersFromApi(
        { search: searchQuery.trim(), tab: activeTab, status: statusFilter, limit: 200 },
        { errorMessage: 'Failed to load orders' }
      );
    } else {
      fetchOrdersByDate(dateFilter, customStartDate, customEndDate, 1, rowsPerPage, activeTab, statusFilter);
    }
    toast.success('Coupon filter cleared');
  };

  const clearCustomerFilter = () => {
    abortControllerRef.current?.abort();
    setSelectedCustomer(null);
    setDateFilter('today');
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.delete('customerId');
      params.delete('customerPhone');
      params.delete('customerName');
      params.delete('timeRange');
      params.delete('startDate');
      params.delete('endDate');
      params.delete('page');
      const newQs = params.toString();
      const newUrl = window.location.pathname + (newQs ? '?' + newQs : '');
      window.history.replaceState(null, '', newUrl);

      // Clean up sessionStorage so customer filter never gets restored
      try {
        const savedRaw = sessionStorage.getItem(ORDERS_FILTER_STORAGE_KEY);
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          delete saved.selectedCustomer;
          saved.dateFilter = 'today';
          delete saved.customStartDate;
          delete saved.customEndDate;
          saved.currentPage = 1;
          sessionStorage.setItem(ORDERS_FILTER_STORAGE_KEY, JSON.stringify(saved));
        }
        sessionStorage.setItem('admin_orders_return_url', '/admin/orders');
      } catch {}
    }
    fetchOrdersByDate('today', undefined, undefined, 1, rowsPerPage, activeTab, statusFilter);
    toast.success('All orders restored');
  };

  const clearAllFilters = () => {
    abortControllerRef.current?.abort();
    setSelectedCustomer(null);
    setSelectedCoupon(null);
    setSearchQuery('');
    setNoteQuery('');
    setIsSearchExpanded(false);
    setIsNoteExpanded(false);
    setStatusFilter('all');
    setActiveTab('all');
    setDateFilter('today');
    setCustomStartDate('');
    setCustomEndDate('');
    setCurrentPage(1);
    setSummary(null);
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(ORDERS_FILTER_STORAGE_KEY);
        sessionStorage.setItem('admin_orders_return_url', window.location.pathname);
      } catch {}
      window.history.replaceState(null, '', window.location.pathname);
    }
    fetchOrdersByDate('today', undefined, undefined, 1, rowsPerPage, 'all', 'all');
    toast.success('Filters cleared');
  };

  // Lazily fetch saved team note-tag presets once for 1-tap note filtering
  useEffect(() => {
    let active = true;
    fetch('/api/admin/reporting/bookers', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d || !Array.isArray(d.bookers)) return;
        setBookerTags(
          d.bookers
            .filter((b: { is_active?: boolean; code?: string }) => b.is_active !== false && b.code)
            .map((b: { id: string; name: string; code: string }) => ({ id: b.id, name: b.name, code: b.code }))
        );
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Dedicated Note filter effect (honors active dateFilter, tab, status)
  useEffect(() => {
    if (!isInitialized) return;
    const nTerm = noteQuery.trim();
    const prevN = prevNoteTermRef.current;
    prevNoteTermRef.current = nTerm;

    if (!nTerm) {
      if (prevN && !searchQuery.trim() && !selectedCustomer && !selectedCoupon) {
        fetchOrdersByDate(dateFilter, customStartDate, customEndDate, 1, rowsPerPage, activeTab, statusFilter);
      }
      return;
    }

    const delayMs = prevN === nTerm ? 0 : (prevN === '' ? 0 : 250);
    const run = () => {
      fetchOrdersFromApi(
        {
          note: nTerm,
          search: searchQuery.trim() || undefined,
          timeRange: dateFilter,
          startDate: customStartDate || undefined,
          endDate: customEndDate || undefined,
          tab: activeTab,
          status: statusFilter,
          limit: 200,
        },
        { errorMessage: 'Failed to filter orders by note' }
      );
    };
    if (delayMs === 0) {
      run();
      return;
    }
    const t = setTimeout(run, delayMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInitialized, noteQuery, dateFilter, customStartDate, customEndDate, activeTab, statusFilter]);

  useEffect(() => {
    if (!isInitialized) return;
    const term = searchQuery.trim();
    const prevTerm = prevSearchTermRef.current;
    prevSearchTermRef.current = term;

    if (!term) {
      // Only trigger refetch on search clear (not on initial mount)
      if (prevTerm) {
        if (selectedCoupon) {
          fetchOrdersForCoupon(selectedCoupon, activeTab, statusFilter);
        } else if (selectedCustomer) {
          fetchOrdersForCustomer(selectedCustomer, activeTab, statusFilter);
        } else {
          fetchOrdersByDate(dateFilter, customStartDate, customEndDate, 1, rowsPerPage, activeTab, statusFilter);
        }
      }
      return;
    }

    // Immediate on URL mount or tab/status switch; 250ms debounce while typing
    const delayMs = prevTerm === term ? 0 : (prevTerm === '' ? 0 : 250);
    if (delayMs === 0) {
      searchOrders(term, activeTab, statusFilter);
      return;
    }
    const t = setTimeout(() => {
      searchOrders(term, activeTab, statusFilter);
    }, delayMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInitialized, searchQuery, activeTab, statusFilter, selectedCoupon]);

  // Sync filters with URL search params and restore from sessionStorage on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const validDates = ['today', 'yesterday', 'tomorrow', 'last7', 'last30', 'custom', 'all'];
    const validTabs: readonly OrderLogTab[] = BASE_TABS;
    type TabKey = OrderLogTab;

    const params = new URLSearchParams(window.location.search);
    const hasUrlParams =
      params.has('timeRange') ||
      params.has('tab') ||
      params.has('status') ||
      params.has('search') ||
      params.has('note') ||
      params.has('customerId') ||
      params.has('customerPhone') ||
      params.has('customerName') ||
      params.has('coupon') ||
      params.has('startDate') ||
      params.has('endDate') ||
      params.has('page');

    if (hasUrlParams) {
      const timeParam = params.get('timeRange');
      if (timeParam && validDates.includes(timeParam)) {
        setDateFilter(timeParam);
      }
      const sDate = params.get('startDate');
      if (sDate) setCustomStartDate(sDate);
      const eDate = params.get('endDate');
      if (eDate) setCustomEndDate(eDate);

      const tabParam = params.get('tab') as TabKey | null;
      if (tabParam && (validTabs as readonly string[]).includes(tabParam)) {
        setActiveTab(tabParam);
      }

      const stParam = params.get('status');
      if (stParam) {
        setStatusFilter(stParam);
        if (stParam !== 'all') setIsFiltersExpanded(true);
      }

      const qParam = params.get('search');
      if (qParam) {
        setSearchQuery(qParam);
        setIsSearchExpanded(true);
      }

      const noteParam = params.get('note');
      if (noteParam) {
        setNoteQuery(noteParam);
        setIsNoteExpanded(true);
      }

      const pageParam = params.get('page');
      if (pageParam && !isNaN(Number(pageParam))) {
        setCurrentPage(Math.max(1, Number(pageParam)));
      }

      const cId = params.get('customerId') || undefined;
      const cPhone = params.get('customerPhone') || undefined;
      const cName = params.get('customerName') || undefined;
      if (cId || cPhone || cName) {
        const cust: CustomerFilter = { id: cId, phone: cPhone, name: cName };
        setSelectedCustomer(cust);
        fetchOrdersForCustomer(cust);
      } else {
        setSelectedCustomer(null);
      }

      const couponParam = (params.get('coupon') || '').trim().toUpperCase();
      if (couponParam) {
        setSelectedCoupon(couponParam);
        fetchOrdersForCoupon(couponParam);
      } else {
        setSelectedCoupon(null);
      }
    } else {
      // Restore previously active filters from sessionStorage so back-navigation never loses filters
      try {
        const savedRaw = sessionStorage.getItem(ORDERS_FILTER_STORAGE_KEY);
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          if (saved.dateFilter && validDates.includes(saved.dateFilter)) {
            setDateFilter(saved.dateFilter);
          }
          if (saved.customStartDate) setCustomStartDate(saved.customStartDate);
          if (saved.customEndDate) setCustomEndDate(saved.customEndDate);
          if (saved.activeTab && (validTabs as readonly string[]).includes(saved.activeTab)) {
            setActiveTab(saved.activeTab);
          }
          if (saved.statusFilter && saved.statusFilter !== 'all') {
            setStatusFilter(saved.statusFilter);
            setIsFiltersExpanded(true);
          }
          if (saved.searchQuery) {
            setSearchQuery(saved.searchQuery);
            setIsSearchExpanded(true);
          }
          if (saved.noteQuery) {
            setNoteQuery(saved.noteQuery);
            setIsNoteExpanded(true);
          }
          if (saved.selectedCustomer) {
            setSelectedCustomer(saved.selectedCustomer);
            fetchOrdersForCustomer(saved.selectedCustomer);
          }
          if (saved.selectedCoupon) {
            setSelectedCoupon(saved.selectedCoupon);
            fetchOrdersForCoupon(saved.selectedCoupon);
          }
          if (saved.currentPage && typeof saved.currentPage === 'number') {
            setCurrentPage(saved.currentPage);
          }
          if (saved.rowsPerPage && typeof saved.rowsPerPage === 'number') {
            setRowsPerPage(saved.rowsPerPage);
          }
        }
      } catch (e) {
        console.error('Failed to parse saved order filters', e);
      }
    }

    const handlePopState = () => {
      const p = new URLSearchParams(window.location.search);
      const timeParam = p.get('timeRange');
      setDateFilter(timeParam && validDates.includes(timeParam) ? timeParam : 'today');
      const tabParam = p.get('tab') as TabKey | null;
      setActiveTab(tabParam && (validTabs as readonly string[]).includes(tabParam) ? tabParam : 'all');
      const stParam = p.get('status');
      setStatusFilter(stParam || 'all');
      const qParam = p.get('search');
      setSearchQuery(qParam || '');
      const noteParam = p.get('note');
      setNoteQuery(noteParam || '');
      const cId = p.get('customerId') || undefined;
      const cPhone = p.get('customerPhone') || undefined;
      const cName = p.get('customerName') || undefined;
      if (cId || cPhone || cName) {
        const cust: CustomerFilter = { id: cId, phone: cPhone, name: cName };
        setSelectedCustomer(cust);
        fetchOrdersForCustomer(cust);
      } else {
        setSelectedCustomer(null);
      }
      const couponParam = (p.get('coupon') || '').trim().toUpperCase();
      if (couponParam) {
        setSelectedCoupon(couponParam);
        fetchOrdersForCoupon(couponParam);
      } else {
        setSelectedCoupon(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    setIsInitialized(true);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Save state to sessionStorage and update URL query params whenever filters change
  useEffect(() => {
    if (!isInitialized || typeof window === 'undefined') return;

    try {
      const stateToSave = {
        dateFilter,
        customStartDate,
        customEndDate,
        activeTab,
        statusFilter,
        searchQuery,
        noteQuery,
        selectedCustomer,
        selectedCoupon,
        currentPage,
        rowsPerPage,
      };
      sessionStorage.setItem(ORDERS_FILTER_STORAGE_KEY, JSON.stringify(stateToSave));
    } catch {
      // ignore
    }

    const params = new URLSearchParams();
    if (dateFilter && dateFilter !== 'today') {
      params.set('timeRange', dateFilter);
    }
    if (customStartDate) params.set('startDate', customStartDate);
    if (customEndDate) params.set('endDate', customEndDate);
    if (activeTab && activeTab !== 'all') {
      params.set('tab', activeTab);
    }
    if (statusFilter && statusFilter !== 'all') {
      params.set('status', statusFilter);
    }
    if (searchQuery.trim()) {
      params.set('search', searchQuery.trim());
    }
    if (noteQuery.trim()) {
      params.set('note', noteQuery.trim());
    }
    if (selectedCustomer?.id) {
      params.set('customerId', selectedCustomer.id);
    }
    if (selectedCustomer?.phone) {
      params.set('customerPhone', selectedCustomer.phone);
    }
    if (selectedCustomer?.name) {
      params.set('customerName', selectedCustomer.name);
    }
    if (selectedCoupon) {
      params.set('coupon', selectedCoupon);
    }
    if (currentPage > 1) {
      params.set('page', String(currentPage));
    }

    const newQs = params.toString();
    const newUrl = window.location.pathname + (newQs ? '?' + newQs : '');
    window.history.replaceState(null, '', newUrl);
    try {
      sessionStorage.setItem('admin_orders_return_url', newUrl);
    } catch {}
  }, [
    isInitialized,
    dateFilter,
    customStartDate,
    customEndDate,
    activeTab,
    statusFilter,
    searchQuery,
    noteQuery,
    selectedCustomer,
    selectedCoupon,
    currentPage,
    rowsPerPage,
  ]);

  // Seed SSR orders into cache on mount ONLY when no mutation invalidated the cache.
  // If an order was just trashed/updated/booked, initialOrders may come from Next.js
  // Client Router Cache (stale RSC payload) — skip seeding so fresh API data loads immediately.
  useEffect(() => {
    const wasDirty = consumeOrdersCacheDirty();
    if (wasDirty) return;
    if (initialOrders.length > 0 || (initialTotalRows ?? 0) === 0) {
      const ssrKey = buildOrdersCacheKey(initialDateFilter, undefined, undefined, 1, 50, initialResolvedTab, 'all');
      if (!getCachedOrders(ssrKey)) {
        setCachedOrders(ssrKey, initialOrders, initialTotalRows ?? initialOrders.length);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch orders via server API with date constraints + tab/status filtering + pagination
  const fetchOrdersByDate = async (
    filter: string,
    startDate?: string,
    endDate?: string,
    page = 1,
    rpp = 50,
    tab = activeTab,
    stFilter = statusFilter,
    forceSilent = false
  ) => {
    if (filter === 'custom' && (!startDate || !endDate)) {
      abortControllerRef.current?.abort();
      setOrders([]);
      setTotalRows(0);
      setIsRefreshing(false);
      return;
    }

    // ── SWR Cache hit: show immediately (0ms), silently refresh if stale ──
    const cacheKey = buildOrdersCacheKey(filter, startDate, endDate, page, rpp, tab, stFilter);
    const cached = getCachedOrders(cacheKey);
    if (cached) {
      setOrders(cached.orders as Order[]);
      setTotalRows(cached.count);
      setIsRefreshing(false);
      if (!cached.isStale) return;
      forceSilent = true;
    }

    const result = await fetchOrdersFromApi(
      {
        timeRange: filter,
        startDate,
        endDate,
        page,
        limit: rpp,
        tab,
        status: stFilter,
      },
      { silent: forceSilent, errorMessage: 'Failed to load orders' }
    );

    if (result) {
      setCachedOrders(cacheKey, result.orders, result.totalCount);
    }
  };

  useEffect(() => {
    if (!isInitialized) return;
    if (selectedCustomer || selectedCoupon || searchQuery.trim() || noteQuery.trim()) {
      isFirstFetch.current = false;
      return;
    }

    if (dateFilter === 'custom' && (!customStartDate || !customEndDate)) {
      setOrders([]);
      setTotalRows(0);
      return;
    }

    if (isFirstFetch.current) {
      isFirstFetch.current = false;
      fetchOrdersByDate(dateFilter, customStartDate, customEndDate, currentPage, rowsPerPage, activeTab, statusFilter);
    } else {
      setCurrentPage(1);
      fetchOrdersByDate(dateFilter, customStartDate, customEndDate, 1, rowsPerPage, activeTab, statusFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInitialized, dateFilter, customStartDate, customEndDate, activeTab, statusFilter]);

  useEffect(() => {
    if (!isInitialized || !selectedCustomer || searchQuery.trim()) return;
    fetchOrdersForCustomer(selectedCustomer, activeTab, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, statusFilter]);

  useEffect(() => {
    if (!isInitialized || !selectedCoupon || searchQuery.trim()) return;
    fetchOrdersForCoupon(selectedCoupon, activeTab, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, statusFilter]);

  const goToPage = (page: number) => {
    setCurrentPage(page);
    if (selectedCustomer || selectedCoupon || searchQuery.trim()) return;
    fetchOrdersByDate(dateFilter, customStartDate, customEndDate, page, rowsPerPage, activeTab, statusFilter);
  };

  const handleRowsPerPageChange = (newRpp: number) => {
    setRowsPerPage(newRpp);
    setCurrentPage(1);
    if (selectedCustomer || selectedCoupon || searchQuery.trim()) return;
    fetchOrdersByDate(dateFilter, customStartDate, customEndDate, 1, newRpp, activeTab, statusFilter);
  };

  // Realtime subscription setup
  const activeTabRef = useRef<OrderLogTab>(activeTab);
  activeTabRef.current = activeTab;
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('orders-log-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newOrder = mapOrderRow(payload.new as unknown as OrderRow);
            if (newOrder.deleted_at || (newOrder.status as string) === 'trash' || (newOrder.status as string) === 'deleted') {
              return;
            }
            // Keep channel isolation: POS bills only join the POS tab view.
            if ((newOrder.channel === 'pos') !== (activeTabRef.current === 'pos')) {
              invalidateOrdersCache();
              return;
            }
            const candidate = payload.new as unknown as OrderRealtimeCandidate;
            setOrders(prev => {
              if (prev.some(o => o.id === newOrder.id)) return prev;
              setTotalRows(t => t + 1);
              return [newOrder, ...prev];
            });
            // Chime is handled by useOrderNotification (SSOT) in AdminClientLayout;
            // only show toast here when the row is a genuine real order (not synthetic test).
            if (isRealNewOrderPayload(candidate)) {
              toast.info(`New Order received: ${newOrder.order_number}`);
            }
            invalidateOrdersCache(); // new order → bust stale counts/pages
            notifyAdminCountsChanged();
          } else if (payload.eventType === 'UPDATE') {
            const updatedOrder = mapOrderRow(payload.new as unknown as OrderRow);
            const isTrashed = Boolean(
              updatedOrder.deleted_at ||
              (updatedOrder.status as string) === 'trash' ||
              (updatedOrder.status as string) === 'deleted'
            );
            const matchesTab = (updatedOrder.channel === 'pos') === (activeTabRef.current === 'pos');
            setOrders(prev => {
              const existed = prev.some(o => o.id === updatedOrder.id);
              if (isTrashed || !matchesTab) {
                if (existed) setTotalRows(t => Math.max(0, t - 1));
                return prev.filter(o => o.id !== updatedOrder.id);
              }
              if (existed) {
                return prev.map(o => o.id === updatedOrder.id ? updatedOrder : o);
              }
              return prev;
            });
            invalidateOrdersCache(); // updated order status → bust stale cache
            notifyAdminCountsChanged();
          } else if (payload.eventType === 'DELETE') {
            setOrders(prev => {
              const existed = prev.some(o => o.id === payload.old.id);
              if (existed) setTotalRows(t => Math.max(0, t - 1));
              return prev.filter(o => o.id !== payload.old.id);
            });
            invalidateOrdersCache();
            notifyAdminCountsChanged();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Filter & Search Logic
  const filteredOrders = orders.filter(o => {
    if (o.deleted_at || (o.status as string) === 'trash' || (o.status as string) === 'deleted') return false;

    // Channel isolation: POS bills only show under the POS tab, never under online tabs.
    const isPosOrder = o.channel === 'pos';
    if (activeTab === 'pos' ? !isPosOrder : isPosOrder) return false;

    if (selectedCustomer) {
      const matchId = selectedCustomer.id && o.customer_id === selectedCustomer.id;
      const cleanFilterPhone = selectedCustomer.phone ? selectedCustomer.phone.replace(/\D/g, '') : '';
      const cleanOrderPhone = o.customer_phone ? o.customer_phone.replace(/\D/g, '') : '';
      const matchPhone = cleanFilterPhone && cleanOrderPhone && (cleanOrderPhone.includes(cleanFilterPhone) || cleanFilterPhone.includes(cleanOrderPhone));
      const matchName = selectedCustomer.name && o.customer_name && o.customer_name.toLowerCase().trim() === selectedCustomer.name.toLowerCase().trim();

      if (!matchId && !matchPhone && !matchName) return false;
    }

    if (selectedCoupon) {
      const code = selectedCoupon.toUpperCase();
      const dc = (o.discount_code || '').toUpperCase();
      const notes = (o.notes || '').toUpperCase();
      if (!dc.includes(code) && !notes.includes(code)) return false;
    }

    if (activeTab === 'unfulfilled') {
      if (!isOrderUnfulfilled(o)) return false;
    } else if (activeTab === 'fulfilled') {
      if (!isOrderFulfilled(o)) return false;
    } else if (activeTab === 'unpaid') {
      if (isOrderPaid(o)) return false;
      if (['cancelled', 'refunded'].includes(o.status)) return false;
    } else if (activeTab === 'open') {
      if (['delivered', 'cancelled', 'refunded'].includes(o.status)) return false;
    } else if (activeTab === 'archived') {
      if (!['delivered', 'cancelled', 'refunded'].includes(o.status)) return false;
    }

    if (statusFilter !== 'all' && o.status !== statusFilter) return false;

    const searchTerm = searchQuery.trim().toLowerCase();
    const searchDigits = searchTerm.replace(/\D/g, '');
    const orderPhoneDigits = (o.customer_phone || '').replace(/\D/g, '');
    const orderNumberDigits = (o.order_number || '').replace(/[^0-9]/g, '');
    const matchesSearch =
      !searchTerm ||
      (o.order_number && o.order_number.toLowerCase().includes(searchTerm)) ||
      (o.customer_name && o.customer_name.toLowerCase().includes(searchTerm)) ||
      (o.customer_phone && o.customer_phone.toLowerCase().includes(searchTerm)) ||
      (searchDigits.length >= 3 && orderPhoneDigits.includes(searchDigits)) ||
      (searchDigits.length >= 3 && orderNumberDigits.includes(searchDigits)) ||
      (o.discount_code && o.discount_code.toLowerCase().includes(searchTerm)) ||
      (o.notes && o.notes.toLowerCase().includes(searchTerm)) ||
      (o.tracking_number && o.tracking_number.toLowerCase().includes(searchTerm)) ||
      (o.courier_name && o.courier_name.toLowerCase().includes(searchTerm));
    if (!matchesSearch) return false;

    // When customer filter, coupon filter, search query, or all-time filter is active, skip date-window filter
    if (selectedCustomer || selectedCoupon || searchQuery.trim() || dateFilter === 'all') {
      return true;
    }

    const orderTime = new Date(o.created_at).getTime();
    const now = Date.now();
    const DAY = 86400000;

    // All boundaries use PKT (UTC+5) days — matches the server fetch + badge count.
    if (dateFilter === 'today') {
      if (orderTime < pktStartMs(now) || orderTime > pktEndMs(now)) return false;
    } else if (dateFilter === 'yesterday') {
      if (orderTime < pktStartMs(now - DAY) || orderTime > pktEndMs(now - DAY)) return false;
    } else if (dateFilter === 'tomorrow') {
      if (orderTime < pktStartMs(now + DAY) || orderTime > pktEndMs(now + DAY)) return false;
    } else if (dateFilter === 'last7') {
      if (orderTime < pktStartMs(now - 7 * DAY) || orderTime > pktEndMs(now)) return false;
    } else if (dateFilter === 'last30') {
      if (orderTime < pktStartMs(now - 30 * DAY) || orderTime > pktEndMs(now)) return false;
    } else if (dateFilter === 'custom') {
      const start = customStartDate ? pktStartMsFromYMD(customStartDate) : 0;
      const end = customEndDate ? pktEndMsFromYMD(customEndDate) : Infinity;
      if (orderTime < start || orderTime > end) return false;
    }

    return true;
  });

  const sortedOrders = [...filteredOrders].sort((a, b) => {
    if (sortKey === 'date-desc') {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    } else if (sortKey === 'date-asc') {
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    } else if (sortKey === 'order-desc') {
      return (b.order_number || '').localeCompare(a.order_number || '');
    } else if (sortKey === 'order-asc') {
      return (a.order_number || '').localeCompare(b.order_number || '');
    } else if (sortKey === 'customer-desc') {
      return (b.customer_name || '').localeCompare(a.customer_name || '');
    } else if (sortKey === 'customer-asc') {
      return (a.customer_name || '').localeCompare(b.customer_name || '');
    } else if (sortKey === 'total-desc') {
      return b.total - a.total;
    } else if (sortKey === 'total-asc') {
      return a.total - b.total;
    }
    return 0;
  });

  // Cache the active filtered orders in sessionStorage for 0ms order-detail adjacent swapping
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!sortedOrders || sortedOrders.length === 0) return;

    saveActiveOrdersCache(sortedOrders);
  }, [sortedOrders]);

  const bulkActions = useOrderLogBulkActions(
    selectedOrderIds,
    setSelectedOrderIds,
    setOrders,
    setIsRefreshing
  );

  const hasActiveFilter = Boolean(
    selectedCustomer ||
    selectedCoupon ||
    searchQuery.trim() ||
    noteQuery.trim() ||
    statusFilter !== 'all' ||
    activeTab !== 'all' ||
    (dateFilter && dateFilter !== 'today')
  );

  // Pull-to-Refresh: bypass SWR cache and reload active view (search / note / customer / date)
  usePullToRefresh(async () => {
    invalidateOrdersCache();
    if (searchQuery.trim() || noteQuery.trim()) {
      await fetchOrdersFromApi(
        {
          search: searchQuery.trim() || undefined,
          note: noteQuery.trim() || undefined,
          timeRange: dateFilter,
          startDate: customStartDate || undefined,
          endDate: customEndDate || undefined,
          coupon: selectedCoupon || undefined,
          tab: activeTab,
          status: statusFilter,
          limit: 200,
        },
        { silent: true, errorMessage: 'Failed to refresh orders' }
      );
      return;
    }
    if (selectedCoupon) {
      await fetchOrdersFromApi(
        { coupon: selectedCoupon, tab: activeTab, status: statusFilter, limit: 200 },
        { silent: true, errorMessage: 'Failed to refresh orders' }
      );
      return;
    }
    if (selectedCustomer) {
      await fetchOrdersFromApi(
        {
          customerId: selectedCustomer.id,
          customerPhone: selectedCustomer.phone,
          customerName: selectedCustomer.name,
          tab: activeTab,
          status: statusFilter,
          limit: 200,
        },
        { silent: true, errorMessage: 'Failed to refresh orders' }
      );
      return;
    }
    await fetchOrdersByDate(
      dateFilter,
      customStartDate,
      customEndDate,
      currentPage,
      rowsPerPage,
      activeTab,
      statusFilter,
      true
    );
  });

  return {
    router,
    orders,
    summary,
    bookerTags,
    isRefreshing,
    isFullWidth,
    setIsFullWidth,
    activeTab,
    setActiveTab,
    selectedOrderIds,
    setSelectedOrderIds,
    isSearchExpanded,
    setIsSearchExpanded,
    isNoteExpanded,
    setIsNoteExpanded,
    isFiltersExpanded,
    setIsFiltersExpanded,
    isCreateCanvasOpen,
    setIsCreateCanvasOpen,
    visibleColumns,
    searchQuery,
    setSearchQuery,
    noteQuery,
    setNoteQuery,
    statusFilter,
    setStatusFilter,
    dateFilter,
    setDateFilter,
    customStartDate,
    setCustomStartDate,
    customEndDate,
    setCustomEndDate,
    selectedCustomer,
    setSelectedCustomer,
    clearCustomerFilter,
    selectedCoupon,
    clearCouponFilter,
    clearAllFilters,
    hasActiveFilter,
    currentPage,
    rowsPerPage,
    totalRows,
    filteredOrders,
    sortedOrders,
    goToPage,
    handleRowsPerPageChange,
    ...bulkActions,
    fetchOrdersByDate,
  };
}
