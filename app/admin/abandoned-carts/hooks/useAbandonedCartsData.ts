'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { formatPrice } from '@/lib/utils/whatsapp';
import { StoreSettings } from '@/lib/types';
import { AbandonedCart } from '../components';
import { invalidateOrdersCache } from '@/components/admin/order-log/ordersCache';
import { notifyAdminCountsChanged } from '@/lib/utils/adminCountsSync';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

const ABANDONED_CACHE_KEY = 'admin_abandoned_carts_cache_v1';
const ABANDONED_FILTERS_KEY = 'admin_abandoned_carts_filters_v1';
const ABANDONED_CACHE_TTL_MS = 3 * 60 * 1000;

function readAbandonedCache(): AbandonedCart[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(ABANDONED_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { carts?: AbandonedCart[]; ts?: number };
    if (!parsed?.ts || !Array.isArray(parsed.carts)) return null;
    if (Date.now() - parsed.ts > ABANDONED_CACHE_TTL_MS) return null;
    return parsed.carts;
  } catch {
    return null;
  }
}

function writeAbandonedCache(carts: AbandonedCart[]): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      ABANDONED_CACHE_KEY,
      JSON.stringify({ carts: carts.slice(0, 250), ts: Date.now() })
    );
  } catch {}
}

export function useAbandonedCartsData() {
  const { confirm } = useConfirm();
  const [carts, setCarts] = useState<AbandonedCart[]>([]);
  const [settings, setSettings] = useState<Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'whatsapp_footer'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('last30');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;
  const [selectedCartId, setSelectedCartId] = useState<string | null>(null);
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const deleting = pendingKey?.startsWith('delete:') ? pendingKey.slice('delete:'.length) : null;
  const converting = pendingKey?.startsWith('convert:') ? pendingKey.slice('convert:'.length) : null;
  const bulkDeleting = pendingKey === 'bulk-delete' || pendingKey === 'clear-all';
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filtersReady, setFiltersReady] = useState(false);
  const skipNextPageResetRef = useRef(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const validStatus = ['all', 'recoverable', 'anonymous', 'recovered', 'pending', 'emailed'];
    const validDate = ['today', 'yesterday', 'last7', 'last30', 'custom', 'all'];
    const params = new URLSearchParams(window.location.search);
    const hasParams =
      params.has('tab') ||
      params.has('timeRange') ||
      params.has('search') ||
      params.has('startDate') ||
      params.has('endDate') ||
      params.has('page');

    if (hasParams) {
      const tab = params.get('tab');
      if (tab && validStatus.includes(tab)) setStatusFilter(tab);
      const timeRange = params.get('timeRange');
      if (timeRange && validDate.includes(timeRange)) setDateFilter(timeRange);
      const sDate = params.get('startDate');
      if (sDate) setCustomStartDate(sDate);
      const eDate = params.get('endDate');
      if (eDate) setCustomEndDate(eDate);
      const search = params.get('search');
      if (search) setSearchQuery(search);
      const page = params.get('page');
      if (page && !isNaN(Number(page))) setCurrentPage(Math.max(1, Number(page)));
    } else {
      try {
        const raw = sessionStorage.getItem(ABANDONED_FILTERS_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as {
            statusFilter?: string;
            dateFilter?: string;
            customStartDate?: string;
            customEndDate?: string;
            searchQuery?: string;
            currentPage?: number;
          };
          if (saved.statusFilter && validStatus.includes(saved.statusFilter)) setStatusFilter(saved.statusFilter);
          if (saved.dateFilter && validDate.includes(saved.dateFilter)) setDateFilter(saved.dateFilter);
          if (saved.customStartDate) setCustomStartDate(saved.customStartDate);
          if (saved.customEndDate) setCustomEndDate(saved.customEndDate);
          if (saved.searchQuery) setSearchQuery(saved.searchQuery);
          if (saved.currentPage && typeof saved.currentPage === 'number') setCurrentPage(Math.max(1, saved.currentPage));
        }
      } catch {}
    }
    setFiltersReady(true);
  }, []);

  useEffect(() => {
    if (!filtersReady || typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(
        ABANDONED_FILTERS_KEY,
        JSON.stringify({
          statusFilter,
          dateFilter,
          customStartDate,
          customEndDate,
          searchQuery,
          currentPage,
        })
      );
    } catch {}

    const params = new URLSearchParams();
    if (statusFilter && statusFilter !== 'all') params.set('tab', statusFilter);
    if (dateFilter && dateFilter !== 'last30') params.set('timeRange', dateFilter);
    if (customStartDate) params.set('startDate', customStartDate);
    if (customEndDate) params.set('endDate', customEndDate);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    if (currentPage > 1) params.set('page', String(currentPage));

    const qs = params.toString();
    const newUrl = window.location.pathname + (qs ? `?${qs}` : '');
    window.history.replaceState(null, '', newUrl);
    try {
      sessionStorage.setItem('admin_abandoned_carts_return_url', newUrl);
    } catch {}
  }, [filtersReady, statusFilter, dateFilter, customStartDate, customEndDate, searchQuery, currentPage]);

  const fetchCarts = useCallback(async (silent = false) => {
    // Timeout guard so the skeleton can never hang forever on a stalled request.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      if (!silent) setLoading(true);
      setError(false);
      const res = await fetch('/api/admin/abandoned-carts', { signal: controller.signal });
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();
      const nextCarts = (data.carts || []) as AbandonedCart[];
      setCarts(nextCarts);
      writeAbandonedCache(nextCarts);
    } catch {
      if (!silent) {
        setError(true);
        toast.error('Failed to load abandoned carts');
      }
    } finally {
      clearTimeout(timeout);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = readAbandonedCache();
    if (cached && cached.length > 0) {
      setCarts(cached);
      setLoading(false);
      fetchCarts(true); // Silent SWR refresh
    } else {
      fetchCarts(false);
    }
    fetch('/api/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') setSettings(data);
      })
      .catch(() => {});

    const supabase = createClient();
    interface AbandonedCartRow {
      id: string;
      session_id: string;
      customer_name?: string | null;
      customer_email?: string | null;
      customer_phone?: string | null;
      customer_address?: string | null;
      customer_city?: string | null;
      customer_apartment?: string | null;
      customer_postal_code?: string | null;
      items?: AbandonedCart['items'] | null;
      subtotal?: number | string | null;
      currency?: string | null;
      checkout_url?: string | null;
      notes?: string | null;
      status_logs?: AbandonedCart['statusLogs'] | null;
      email_sent?: boolean | null;
      email_sent_at?: string | null;
      order_placed?: boolean | null;
      order_id?: string | null;
      recovered_at?: string | null;
      last_activity: string;
      created_at: string;
      updated_at: string;
    }
    const mapRealtimeCart = (row: AbandonedCartRow): AbandonedCart => ({
      id: row.id,
      sessionId: row.session_id,
      customerName: row.customer_name ?? undefined,
      customerEmail: row.customer_email ?? undefined,
      customerPhone: row.customer_phone ?? undefined,
      customerAddress: row.customer_address ?? undefined,
      customerCity: row.customer_city ?? undefined,
      customerApartment: row.customer_apartment ?? undefined,
      customerPostalCode: row.customer_postal_code ?? undefined,
      items: row.items ?? [],
      subtotal: row.subtotal ? parseFloat(row.subtotal.toString()) : 0,
      currency: row.currency || 'PKR',
      checkoutUrl: row.checkout_url ?? undefined,
      notes: row.notes ?? undefined,
      statusLogs: Array.isArray(row.status_logs) ? row.status_logs : [],
      emailSent: row.email_sent ?? false,
      emailSentAt: row.email_sent_at || undefined,
      orderPlaced: row.order_placed ?? false,
      orderId: row.order_id || undefined,
      recoveredAt: row.recovered_at || undefined,
      lastActivity: row.last_activity,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });

    const channel = supabase
      .channel('abandoned-carts-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'abandoned_carts' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newCart = mapRealtimeCart(payload.new as AbandonedCartRow);
            setCarts(prev => {
              if (prev.some(c => c.id === newCart.id)) return prev;
              const next = [newCart, ...prev];
              writeAbandonedCache(next);
              return next;
            });
          } else if (payload.eventType === 'UPDATE') {
            const updatedCart = mapRealtimeCart(payload.new as AbandonedCartRow);
            setCarts(prev => {
              const next = prev.map(c => c.id === updatedCart.id ? updatedCart : c);
              writeAbandonedCache(next);
              return next;
            });
          } else if (payload.eventType === 'DELETE') {
            setCarts(prev => {
              const next = prev.filter(c => c.id !== payload.old.id);
              writeAbandonedCache(next);
              return next;
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchCarts]);

  useEffect(() => {
    if (!filtersReady) return;
    if (skipNextPageResetRef.current) {
      skipNextPageResetRef.current = false;
      return;
    }
    setCurrentPage(1);
  }, [filtersReady, searchQuery, dateFilter, statusFilter, customStartDate, customEndDate]);

  const handleDelete = async (id: string) => {
    await run(`delete:${id}`, async () => {
      const confirmed = await confirm({
        title: 'Delete Cart',
        message: 'Are you sure you want to delete this cart?',
        variant: 'danger',
        confirmText: 'Delete'
      });
      if (!confirmed) return;
      try {
        const res = await fetch(`/api/admin/abandoned-carts/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed');
        setCarts(prev => {
          const next = prev.filter(c => c.id !== id);
          writeAbandonedCache(next);
          return next;
        });
        if (selectedCartId === id) setSelectedCartId(null);
        notifyAdminCountsChanged();
        toast.success('Cart removed successfully');
      } catch {
        toast.error('Failed to delete cart');
      }
    });
  };

  const selectedCart = carts.find(c => c.id === selectedCartId) || null;

  const filteredCarts = carts.filter(c => {
    let matchesStatus = true;
    if (statusFilter === 'all') {
      matchesStatus = !c.orderPlaced;
    } else if (statusFilter === 'recoverable') {
      matchesStatus = !c.orderPlaced && Boolean(c.customerPhone || c.customerEmail);
    } else if (statusFilter === 'anonymous') {
      matchesStatus = !c.orderPlaced && !c.customerPhone && !c.customerEmail;
    } else if (statusFilter === 'recovered') {
      matchesStatus = Boolean(c.orderPlaced);
    } else if (statusFilter === 'pending') {
      matchesStatus = !c.orderPlaced && !c.emailSent;
    } else if (statusFilter === 'emailed') {
      matchesStatus = !c.orderPlaced && Boolean(c.emailSent);
    }

    const matchesSearch = 
      (c.customerName && c.customerName.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (c.customerPhone && c.customerPhone.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (c.customerEmail && c.customerEmail.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (c.sessionId && c.sessionId.toLowerCase().includes(searchQuery.toLowerCase()));

    const activityDate = new Date(c.lastActivity);
    const activityTime = activityDate.getTime();
    const now = new Date();
    
    const getStartOfDay = (d: Date) => {
      const copy = new Date(d);
      copy.setHours(0, 0, 0, 0);
      return copy.getTime();
    };
    
    const getEndOfDay = (d: Date) => {
      const copy = new Date(d);
      copy.setHours(23, 59, 59, 999);
      return copy.getTime();
    };
    
    let matchesDate = true;
    if (dateFilter === 'today') {
      const start = getStartOfDay(now);
      const end = getEndOfDay(now);
      matchesDate = activityTime >= start && activityTime <= end;
    } else if (dateFilter === 'yesterday') {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      const start = getStartOfDay(yesterday);
      const end = getEndOfDay(yesterday);
      matchesDate = activityTime >= start && activityTime <= end;
    } else if (dateFilter === 'last7') {
      const sevenDaysAgo = new Date(now);
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      matchesDate = activityTime >= getStartOfDay(sevenDaysAgo) && activityTime <= getEndOfDay(now);
    } else if (dateFilter === 'last30') {
      const thirtyDaysAgo = new Date(now);
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      matchesDate = activityTime >= getStartOfDay(thirtyDaysAgo) && activityTime <= getEndOfDay(now);
    } else if (dateFilter === 'custom') {
      const start = customStartDate ? getStartOfDay(new Date(customStartDate)) : 0;
      const end = customEndDate ? getEndOfDay(new Date(customEndDate)) : Infinity;
      matchesDate = activityTime >= start && activityTime <= end;
    }

    return matchesStatus && matchesSearch && matchesDate;
  });

  const totalPages = Math.ceil(filteredCarts.length / itemsPerPage);
  const paginatedCarts = filteredCarts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const dateFilteredCarts = carts.filter(c => {
    if (c.orderPlaced) return false;
    const activityTime = new Date(c.lastActivity).getTime();
    const now = new Date();
    const getStartOfDay = (d: Date) => { const cp = new Date(d); cp.setHours(0,0,0,0); return cp.getTime(); };
    const getEndOfDay = (d: Date) => { const cp = new Date(d); cp.setHours(23,59,59,999); return cp.getTime(); };
    let matchesDate = true;
    if (dateFilter === 'today') { const s=getStartOfDay(now), e=getEndOfDay(now); matchesDate = activityTime>=s && activityTime<=e; }
    else if (dateFilter === 'yesterday') { const y=new Date(now); y.setDate(y.getDate()-1); const s=getStartOfDay(y), e=getEndOfDay(y); matchesDate = activityTime>=s && activityTime<=e; }
    else if (dateFilter === 'last7') { const d=new Date(now); d.setDate(d.getDate()-7); matchesDate = activityTime>=getStartOfDay(d) && activityTime<=getEndOfDay(now); }
    else if (dateFilter === 'last30') { const d=new Date(now); d.setDate(d.getDate()-30); matchesDate = activityTime>=getStartOfDay(d) && activityTime<=getEndOfDay(now); }
    else if (dateFilter === 'custom') { const s=customStartDate?getStartOfDay(new Date(customStartDate)):0; const e=customEndDate?getEndOfDay(new Date(customEndDate)):Infinity; matchesDate = activityTime>=s && activityTime<=e; }
    return matchesDate;
  });

  const selectedCartIndex = selectedCart ? filteredCarts.findIndex(c => c.id === selectedCart.id) : -1;

  const handlePrevCart = () => {
    if (selectedCartIndex > 0) {
      setSelectedCartId(filteredCarts[selectedCartIndex - 1].id);
    }
  };

  const handleNextCart = () => {
    if (selectedCartIndex >= 0 && selectedCartIndex < filteredCarts.length - 1) {
      setSelectedCartId(filteredCarts[selectedCartIndex + 1].id);
    }
  };

  const stats = {
    total: dateFilteredCarts.length + carts.filter(c => c.orderPlaced).length,
    pending: dateFilteredCarts.filter(c => !c.emailSent).length,
    emailed: dateFilteredCarts.filter(c => c.emailSent).length,
    recovered: carts.filter(c => c.orderPlaced).length,
    totalValue: dateFilteredCarts.reduce((s, c) => s + c.subtotal, 0) + carts.filter(c => c.orderPlaced).reduce((s, c) => s + c.subtotal, 0),
    recoveredValue: carts.filter(c => c.orderPlaced).reduce((s, c) => s + c.subtotal, 0),
  };

  const handleCopyDetails = (cart: AbandonedCart) => {
    const itemsText = cart.items.map(item => {
      const variantParts = [];
      if ((item.selected_variant ?? item.selectedVariant)?.color) variantParts.push((item.selected_variant ?? item.selectedVariant)?.color);
      if ((item.selected_variant ?? item.selectedVariant)?.size) variantParts.push((item.selected_variant ?? item.selectedVariant)?.size);
      const variantStr = variantParts.length ? ` (${variantParts.join(', ')})` : '';
      return `• ${item.product?.name || item.name || 'Product'}${variantParts.length ? ` (${variantParts.join(', ')})` : ''} x${item.quantity ?? 1} = ${formatPrice((item.price ?? 0) * (item.quantity ?? 1))}`;
    }).join('\n');

    const addressParts = [
      cart.customerAddress,
      cart.customerApartment,
      cart.customerCity,
      cart.customerPostalCode
    ].filter(Boolean).join(', ');

    const fullText = [
      `Abandoned Cart: ${cart.id}`,
      `Customer: ${cart.customerName || 'Anonymous Shopper'}`,
      `Phone: ${cart.customerPhone || 'N/A'}`,
      `Email: ${cart.customerEmail || 'N/A'}`,
      `Address: ${addressParts || 'N/A'}`,
      `Last Activity: ${new Date(cart.lastActivity).toLocaleString()}`,
      `Status: ${cart.orderPlaced ? 'RECOVERED' : cart.emailSent ? 'EMAIL SENT' : 'PENDING'}`,
      `\nItems:\n${itemsText}`,
      `\nTotal: ${formatPrice(cart.subtotal)}`,
    ].join('\n');

    navigator.clipboard.writeText(fullText);
    setCopiedId(cart.id);
    toast.success('Cart details copied to clipboard!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getStatusBadgeStyles = (cart: AbandonedCart) => {
    if (cart.orderPlaced) {
      return 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50';
    }
    if (cart.emailSent) {
      return 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50';
    }
    return 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50';
  };

  const toggleSelectCart = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (paginatedCarts.length === 0) return;
    const paginatedIds = paginatedCarts.map(c => c.id);
    const allSelected = paginatedIds.every(id => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !paginatedIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...paginatedIds])));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    await run('bulk-delete', async () => {
      const confirmed = await confirm({
        title: 'Delete Selected Carts',
        message: `Are you sure you want to permanently delete ${selectedIds.length} selected cart(s) from the database?`,
        variant: 'danger',
        confirmText: `Delete (${selectedIds.length})`
      });
      if (!confirmed) return;
      try {
        const res = await fetch('/api/admin/abandoned-carts', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: selectedIds })
        });
        if (!res.ok) throw new Error('Bulk delete failed');
        setCarts(prev => {
          const next = prev.filter(c => !selectedIds.includes(c.id));
          writeAbandonedCache(next);
          return next;
        });
        if (selectedCartId && selectedIds.includes(selectedCartId)) {
          setSelectedCartId(null);
        }
        setSelectedIds([]);
        notifyAdminCountsChanged();
        toast.success('Selected carts deleted permanently');
      } catch {
        toast.error('Failed to delete selected carts');
      }
    });
  };

  const handleClearAll = async (anonymousOnly = false) => {
    const label = anonymousOnly ? 'all anonymous carts' : 'all abandoned carts';
    await run('clear-all', async () => {
      const confirmed = await confirm({
        title: anonymousOnly ? 'Clear Anonymous Carts' : 'Clear All Abandoned Carts',
        message: `Are you sure you want to permanently delete ${label} from the database? This cannot be undone.`,
        variant: 'danger',
        confirmText: 'Delete Permanently'
      });
      if (!confirmed) return;
      try {
        const res = await fetch('/api/admin/abandoned-carts', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ all: true, anonymousOnly })
        });
        if (!res.ok) throw new Error('Clear failed');
        if (anonymousOnly) {
          setCarts(prev => {
            const next = prev.filter(c => Boolean(c.customerName || c.customerPhone || c.customerEmail));
            writeAbandonedCache(next);
            return next;
          });
        } else {
          setCarts([]);
          writeAbandonedCache([]);
        }
        setSelectedIds([]);
        setSelectedCartId(null);
        notifyAdminCountsChanged();
        toast.success(anonymousOnly ? 'Anonymous carts permanently cleared' : 'All abandoned carts cleared');
      } catch {
        toast.error('Failed to clear carts');
      }
    });
  };

  const handleConvertToOrder = async (id: string) => {
    await run(`convert:${id}`, async () => {
      try {
        const res = await fetch(`/api/admin/abandoned-carts/${id}`, { method: 'POST' });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          order?: { id: string; order_number?: string };
          skippedItems?: string[];
        };
        if (!res.ok || !data.order) {
          throw new Error(data.error || 'Failed to convert cart to order');
        }
        const orderId = data.order.id;
        const nowIso = new Date().toISOString();
        setCarts(prev => {
          const next = prev.map(c =>
            c.id === id ? { ...c, orderPlaced: true, orderId, recoveredAt: nowIso } : c
          );
          writeAbandonedCache(next);
          return next;
        });
        const orderNo = data.order.order_number ? `#${data.order.order_number}` : '';
        const skipped =
          data.skippedItems && data.skippedItems.length > 0
            ? ` (skipped out-of-stock: ${data.skippedItems.join(', ')})`
            : '';
        invalidateOrdersCache();
        notifyAdminCountsChanged();
        toast.success(`Order ${orderNo} created from cart${skipped}`);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to convert cart to order');
      }
    });
  };

  const hasActiveFilter = Boolean(
    searchQuery.trim() ||
    statusFilter !== 'all' ||
    (dateFilter && dateFilter !== 'last30')
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setDateFilter('last30');
    setCustomStartDate('');
    setCustomEndDate('');
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(ABANDONED_FILTERS_KEY);
        sessionStorage.setItem('admin_abandoned_carts_return_url', window.location.pathname);
      } catch {}
      window.history.replaceState(null, '', window.location.pathname);
    }
    toast.success('Filters cleared');
  };

  return {
    pendingKey,
    isBusy,
    isPending,
    carts,
    hasActiveFilter,
    clearAllFilters,
    settings,
    loading,
    error,
    refetch: fetchCarts,
    selectedIds,
    setSelectedIds,
    bulkDeleting,
    toggleSelectCart,
    toggleSelectAll,
    handleDeleteSelected,
    handleClearAll,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    dateFilter,
    setDateFilter,
    customStartDate,
    setCustomStartDate,
    customEndDate,
    setCustomEndDate,
    currentPage,
    setCurrentPage,
    selectedCartId,
    setSelectedCartId,
    selectedCart,
    deleting,
    converting,
    copiedId,
    fetchCarts,
    handleDelete,
    handleConvertToOrder,
    filteredCarts,
    paginatedCarts,
    totalPages,
    selectedCartIndex,
    handlePrevCart,
    handleNextCart,
    stats,
    handleCopyDetails,
    getStatusBadgeStyles,
  };
}
