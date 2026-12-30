'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Order } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { UnifiedSearchInput } from '@/components/common/UnifiedSearchInput';
import {
  Download,
  RefreshCw,
  Loader2,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Truck,
} from '@/components/common/Icons';

interface OrderReportingTableProps {
  orders: Order[];
  currencySymbol: string;
  onSyncCourierStatus?: () => Promise<void>;
  isSyncingCourier?: boolean;
}

type OrderStatusTab =
  | 'all'
  | 'delivered'
  | 'non_delivered'
  | 'shipped'
  | 'out_for_delivery'
  | 'confirmed'
  | 'pending'
  | 'cancelled'
  | 'refunded';

interface LiveTrackState {
  loading: boolean;
  error?: string;
  status?: string;
  events: Array<{ status: string; date?: string; location?: string }>;
}

const PAGE_SIZE = 30;

const STATUS_BADGE: Record<string, string> = {
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  shipped: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
  out_for_delivery: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
  confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
  processing: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300',
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  placed: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  cancelled: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
  refunded: 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300',
};

function formatDateTime(iso?: string): { date: string; time: string } {
  if (!iso) return { date: '—', time: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  return {
    date: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }),
    time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
  };
}

export default function OrderReportingTable({
  orders,
  currencySymbol,
  onSyncCourierStatus,
  isSyncingCourier = false,
}: OrderReportingTableProps) {
  const [query, setQuery] = useState('');
  const [statusTab, setStatusTab] = useState<OrderStatusTab>('all');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [expandedTrackCn, setExpandedTrackCn] = useState<Record<string, boolean>>({});
  const [trackCache, setTrackCache] = useState<Record<string, LiveTrackState>>({});

  // Online website orders sorted newest first (date & time wise)
  const sortedOrders = useMemo(() => {
    return [...orders].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  }, [orders]);

  const counts = useMemo(() => {
    const c = {
      all: sortedOrders.length,
      delivered: 0,
      non_delivered: 0,
      shipped: 0,
      out_for_delivery: 0,
      confirmed: 0,
      pending: 0,
      cancelled: 0,
      refunded: 0,
    };
    for (const o of sortedOrders) {
      const st = String(o.status || 'pending').toLowerCase();
      if (st === 'delivered') c.delivered++;
      else if (st === 'cancelled') c.cancelled++;
      else if (st === 'refunded') c.refunded++;
      else {
        c.non_delivered++;
        if (st === 'shipped') c.shipped++;
        if (st === 'out_for_delivery') c.out_for_delivery++;
        if (st === 'confirmed') c.confirmed++;
        if (st === 'pending' || st === 'placed' || st === 'processing') c.pending++;
      }
    }
    return c;
  }, [sortedOrders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedOrders.filter((o) => {
      const st = String(o.status || 'pending').toLowerCase();
      if (statusTab === 'delivered' && st !== 'delivered') return false;
      if (statusTab === 'non_delivered' && (st === 'delivered' || st === 'cancelled' || st === 'refunded')) return false;
      if (statusTab === 'shipped' && st !== 'shipped') return false;
      if (statusTab === 'out_for_delivery' && st !== 'out_for_delivery') return false;
      if (statusTab === 'confirmed' && st !== 'confirmed') return false;
      if (statusTab === 'pending' && st !== 'pending' && st !== 'placed' && st !== 'processing') return false;
      if (statusTab === 'cancelled' && st !== 'cancelled') return false;
      if (statusTab === 'refunded' && st !== 'refunded') return false;

      if (q) {
        const hay = [
          o.order_number,
          o.customer_name,
          o.customer_phone,
          o.tracking_number,
          o.notes,
          o.staff_notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedOrders, statusTab, query]);

  const kpis = useMemo(() => {
    let totalSales = 0;
    let deliveredSales = 0;
    let cancelledSales = 0;
    let totalPcs = 0;
    for (const o of filtered) {
      const st = String(o.status || '').toLowerCase();
      const amt = Number(o.total || 0);
      totalSales += amt;
      if (st === 'delivered') deliveredSales += amt;
      if (st === 'cancelled' || st === 'refunded') cancelledSales += amt;
      for (const it of o.items || []) {
        totalPcs += Number(it.quantity || 1);
      }
    }
    return { totalSales, deliveredSales, cancelledSales, totalPcs };
  }, [filtered]);

  const toggleLiveTrack = async (cn: string) => {
    const isOpen = Boolean(expandedTrackCn[cn]);
    setExpandedTrackCn((prev) => ({ ...prev, [cn]: !isOpen }));
    if (isOpen || trackCache[cn]) return;

    setTrackCache((prev) => ({ ...prev, [cn]: { loading: true, events: [] } }));
    try {
      const res = await fetch(`/api/track?cn=${encodeURIComponent(cn)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tracking unavailable');
      const history = Array.isArray(data.trackingHistory || data.history)
        ? (data.trackingHistory || data.history)
        : [];
      setTrackCache((prev) => ({
        ...prev,
        [cn]: {
          loading: false,
          status: data.liveStatus || data.status || 'Tracked',
          events: history.map((h: Record<string, unknown>) => ({
            status: String(h.status || h.transactionStatusMessage || h.message || 'Update'),
            date: String(h.date || h.updatedAt || h.timestamp || ''),
            location: String(h.location || h.city || ''),
          })),
        },
      }));
    } catch (err) {
      setTrackCache((prev) => ({
        ...prev,
        [cn]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to fetch tracking',
          events: [],
        },
      }));
    }
  };

  const handleExportCsv = () => {
    const headers = ['Order #', 'Date', 'Time', 'Customer', 'Phone', 'Items', 'Total', 'Status', 'Payment', 'CN #', 'Notes'];
    const rows = filtered.map((o) => {
      const dt = formatDateTime(o.created_at);
      const pcs = (o.items || []).reduce((s, i) => s + Number(i.quantity || 1), 0);
      return [
        o.order_number || o.id.slice(0, 8),
        dt.date,
        dt.time,
        o.customer_name || '',
        o.customer_phone || '',
        String(pcs),
        String(o.total || 0),
        o.status || '',
        o.payment_status || '',
        o.tracking_number || '',
        (o.notes || o.staff_notes || '').replace(/\s+/g, ' ').trim(),
      ];
    });
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-report-${statusTab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shown = filtered.slice(0, visible);
  const hasMore = visible < filtered.length;

  const statusPills: Array<{ key: OrderStatusTab; label: string; count: number }> = [
    { key: 'all', label: 'All Orders', count: counts.all },
    { key: 'delivered', label: 'Delivered', count: counts.delivered },
    { key: 'non_delivered', label: 'Active / Non-Delivered', count: counts.non_delivered },
    { key: 'shipped', label: 'Shipped', count: counts.shipped },
    { key: 'out_for_delivery', label: 'Out for Delivery', count: counts.out_for_delivery },
    { key: 'confirmed', label: 'Confirmed', count: counts.confirmed },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'cancelled', label: 'Cancelled', count: counts.cancelled },
    { key: 'refunded', label: 'Refunded', count: counts.refunded },
  ];

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-4 sm:p-5 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-black text-gray-900 dark:text-white">
            All Orders Reporting (Date &amp; Time Wise)
          </h3>
          <p className="text-xs text-gray-500">
            Complete order log with real courier status, live tracking timeline &amp; cancellations/refunds filter.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onSyncCourierStatus && (
            <button
              type="button"
              onClick={() => void onSyncCourierStatus()}
              disabled={isSyncingCourier}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {isSyncingCourier ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{isSyncingCourier ? 'Syncing...' : 'Sync Courier'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Filtered Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-gray-800">
          <div className="text-[10px] font-black uppercase text-gray-400">Filtered Orders</div>
          <div className="text-base font-black text-gray-900 dark:text-white mt-0.5">
            {filtered.length} <span className="text-xs font-bold text-gray-400">({kpis.totalPcs} pcs)</span>
          </div>
        </div>
        <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20">
          <div className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-300">Filtered Value</div>
          <div className="text-base font-black text-indigo-900 dark:text-white mt-0.5">
            {formatPrice(kpis.totalSales, currencySymbol)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20">
          <div className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-300">Delivered Sales</div>
          <div className="text-base font-black text-emerald-900 dark:text-white mt-0.5">
            {formatPrice(kpis.deliveredSales, currencySymbol)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20">
          <div className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-300">Cancelled / Refunded</div>
          <div className="text-base font-black text-rose-900 dark:text-white mt-0.5">
            {formatPrice(kpis.cancelledSales, currencySymbol)}
          </div>
        </div>
      </div>

      {/* Status Filter Pills + Unified Search */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {statusPills.map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => {
                setStatusTab(pill.key);
                setVisible(PAGE_SIZE);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusTab === pill.key
                  ? 'bg-[#1a1a2e] text-white shadow-xs'
                  : 'bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-white/10'
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                  statusTab === pill.key ? 'bg-white/20 text-white' : 'bg-white dark:bg-black/20 text-gray-700 dark:text-gray-200'
                }`}
              >
                {pill.count}
              </span>
            </button>
          ))}
        </div>

        <UnifiedSearchInput
          value={query}
          onChange={(val) => {
            setQuery(val);
            setVisible(PAGE_SIZE);
          }}
          placeholder="Search Order #, Customer, Phone, City, CN #, or Note..."
          resultCount={query.trim() ? filtered.length : undefined}
        />
      </div>

      {/* Responsive Orders List / Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800 text-[10px] font-black uppercase tracking-wider text-gray-400">
              <th className="py-2.5 pr-3">Order #</th>
              <th className="py-2.5 pr-3">Date &amp; Time</th>
              <th className="py-2.5 pr-3">Customer</th>
              <th className="py-2.5 pr-3">Status</th>
              <th className="py-2.5 pr-3">Courier / CN</th>
              <th className="py-2.5 pr-3 text-center">Pcs</th>
              <th className="py-2.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {shown.map((o) => {
              const dt = formatDateTime(o.created_at);
              const st = String(o.status || 'pending').toLowerCase();
              const pcs = (o.items || []).reduce((s, i) => s + Number(i.quantity || 1), 0);
              const cn = (o.tracking_number || '').trim();
              const trackOpen = Boolean(cn && expandedTrackCn[cn]);
              const trackState = cn ? trackCache[cn] : undefined;

              return (
                <React.Fragment key={o.id}>
                  <tr className="hover:bg-gray-50/60 dark:hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <Link
                        href={`/admin/orders/detail?id=${o.id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-black text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <span>{o.order_number || o.id.slice(0, 8)}</span>
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Link>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <div className="font-bold text-gray-900 dark:text-white">{dt.date}</div>
                      <div className="text-[11px] text-gray-400">{dt.time}</div>
                    </td>
                    <td className="py-3 pr-3 min-w-[150px]">
                      <div className="font-bold text-gray-900 dark:text-white truncate max-w-[200px]">
                        {o.customer_name || 'Guest'}
                      </div>
                      <div className="text-[11px] text-gray-500">
                        {o.customer_phone || '—'}
                      </div>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-extrabold uppercase ${
                          STATUS_BADGE[st] || 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {st.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {cn ? (
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/track-order?cn=${encodeURIComponent(cn)}`}
                            target="_blank"
                            className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            {cn}
                          </Link>
                          <button
                            type="button"
                            onClick={() => void toggleLiveTrack(cn)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                          >
                            <Truck className="h-2.5 w-2.5" />
                            <span>Live</span>
                            {trackOpen ? <ChevronDown className="h-2.5 w-2.5" /> : <ChevronRight className="h-2.5 w-2.5" />}
                          </button>
                        </div>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-center font-bold text-gray-700 dark:text-gray-300">
                      {pcs}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="font-black text-gray-900 dark:text-white">
                        {formatPrice(Number(o.total || 0), currencySymbol)}
                      </div>
                      <div className="text-[10px] font-semibold uppercase text-gray-400">
                        {o.payment_status || 'unpaid'}
                      </div>
                    </td>
                  </tr>
                  {trackOpen && cn && (
                    <tr className="bg-emerald-50/40 dark:bg-emerald-950/15">
                      <td colSpan={7} className="px-4 py-3">
                        {trackState?.loading ? (
                          <div className="flex items-center gap-2 text-xs text-emerald-700">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Fetching live courier timeline...
                          </div>
                        ) : trackState?.error ? (
                          <div className="text-xs text-rose-600">{trackState.error}</div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                              Live Status: {trackState?.status || 'Tracked'} ({cn})
                            </div>
                            <div className="pl-3 border-l-2 border-emerald-400 space-y-1">
                              {(trackState?.events || []).slice(0, 8).map((ev, idx) => (
                                <div key={idx} className="text-[11px] text-gray-700 dark:text-gray-200 flex flex-wrap gap-x-2">
                                  <span className="font-bold">{ev.status}</span>
                                  {ev.location && <span className="text-gray-500">· {ev.location}</span>}
                                  {ev.date && <span className="text-gray-400">({ev.date})</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-gray-400 font-semibold">
                  No orders match your current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE_SIZE)}
            className="px-5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 text-xs font-bold text-gray-700 dark:text-gray-200 hover:border-[#e94560] hover:text-[#e94560] transition-all cursor-pointer"
          >
            Load More ({filtered.length - visible} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
