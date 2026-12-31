'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Order, Product } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { UnifiedSearchInput, highlightSearchMatch } from '@/components/common/UnifiedSearchInput';
import {
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Layers,
  DollarSign,
  Package,
  RefreshCw,
  Loader2,
  X,
} from '@/components/common/Icons';
import ProductGroupManagerModal from './ProductGroupManagerModal';
import PaginationFooter from '@/components/admin/PaginationFooter';
import {
  aggregateProductSales,
  buildProductBuckets,
  exportProductSalesCsv,
  type ProductGroupMode,
  type ReportingProductGroup,
  type AggregatedProductSales,
} from './productSalesUtils';

interface LiveTrackTimelineItem {
  transactionStatusMessage?: string;
  modifiedDatetime?: string;
  createdDatetime?: string;
  datetime?: string;
}

interface LiveTrackState {
  loading: boolean;
  error?: string;
  rawStatus?: string;
  cleanStatus?: string;
  timeline?: LiveTrackTimelineItem[];
  portalUrl?: string;
}

import type { StatusFilter } from './types';

interface ProductSalesReportProps {
  orders: Order[];
  products: Product[];
  currencySymbol: string;
  statusFilter: StatusFilter;
  onStatusFilterChange: (next: StatusFilter) => void;
  onSyncCourierStatus?: () => void;
  isSyncingCourier?: boolean;
}

const STATUS_BADGE: Record<string, string> = {
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  shipped: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  out_for_delivery: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
  confirmed: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
  processing: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800',
  pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  placed: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  cancelled: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
  refunded: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
};

const CALC_STORAGE_KEY = 'admin_reporting_product_calc_v1';

export default function ProductSalesReport({
  orders,
  products,
  currencySymbol,
  statusFilter,
  onStatusFilterChange,
  onSyncCourierStatus,
  isSyncingCourier = false,
}: ProductSalesReportProps) {
  const [groupMode, setGroupMode] = useState<ProductGroupMode>('all');
  const [search, setSearch] = useState('');
  const [expandedTrackCn, setExpandedTrackCn] = useState<Record<string, boolean>>({});
  const [trackCache, setTrackCache] = useState<Record<string, LiveTrackState>>({});
  const [customGroups, setCustomGroups] = useState<ReportingProductGroup[]>([]);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [modalPrefillIds, setModalPrefillIds] = useState<string[]>([]);

  // Multi-product selection
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [filterOnlySelected, setFilterOnlySelected] = useState(false);

  // Expand / Collapse state
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  const [collapsedBuckets, setCollapsedBuckets] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Optional Rate & +/- Calculator (default OFF to keep UI super clean)
  const [calcEnabled, setCalcEnabled] = useState(false);
  const [bucketRates, setBucketRates] = useState<Record<string, string>>({});
  const [bucketAdj, setBucketAdj] = useState<Record<string, number>>({});

  useEffect(() => {
    let active = true;
    fetch('/api/admin/reporting/groups', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d && Array.isArray(d.groups)) {
          setCustomGroups(d.groups as ReportingProductGroup[]);
        }
      })
      .catch(() => {});
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(CALC_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { rates?: Record<string, string>; adj?: Record<string, number> };
          if (parsed.rates) setBucketRates(parsed.rates);
          if (parsed.adj) setBucketAdj(parsed.adj);
        }
      } catch {}
    });
    return () => { active = false; };
  }, []);

  const persistCalc = (rates: Record<string, string>, adj: Record<string, number>) => {
    try {
      localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify({ rates, adj }));
    } catch {}
  };

  const aggregated = useMemo(
    () => aggregateProductSales(orders, products, 'online'),
    [orders, products]
  );

  const toggleLiveTrack = async (rowKey: string, cn: string) => {
    const nextOpen = !expandedTrackCn[rowKey];
    setExpandedTrackCn((prev) => ({ ...prev, [rowKey]: nextOpen }));
    if (!nextOpen || !cn || trackCache[cn]?.timeline || trackCache[cn]?.loading) return;
    setTrackCache((prev) => ({ ...prev, [cn]: { loading: true } }));
    try {
      const res = await fetch(`/api/track?cn=${encodeURIComponent(cn)}`);
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        rawStatus?: string;
        cleanStatus?: string;
        timeline?: LiveTrackTimelineItem[];
        courier?: { trackingUrl?: string };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setTrackCache((prev) => ({ ...prev, [cn]: { loading: false, error: data.error || 'Tracking not found' } }));
        return;
      }
      setTrackCache((prev) => ({
        ...prev,
        [cn]: {
          loading: false,
          rawStatus: data.rawStatus,
          cleanStatus: data.cleanStatus,
          timeline: Array.isArray(data.timeline) ? data.timeline : [],
          portalUrl: data.courier?.trackingUrl || `https://postex.pk/tracking?cn=${encodeURIComponent(cn)}`,
        },
      }));
    } catch {
      setTrackCache((prev) => ({ ...prev, [cn]: { loading: false, error: 'Failed to load live tracking' } }));
    }
  };

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return aggregated.filter((p) => {
      if (filterOnlySelected && selectedKeys.size > 0 && !selectedKeys.has(p.key)) return false;
      if (!q) return true;
      if (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      ) {
        return true;
      }
      if (p.variants.some((v) => v.label.toLowerCase().includes(q))) return true;
      return p.entries.some(
        (e) =>
          e.orderNumber.toLowerCase().includes(q) ||
          e.trackingNumber.toLowerCase().includes(q) ||
          e.customerName.toLowerCase().includes(q) ||
          e.customerPhone.includes(q)
      );
    });
  }, [aggregated, search, filterOnlySelected, selectedKeys]);

  const buckets = useMemo(
    () => buildProductBuckets(visibleProducts, groupMode, customGroups, currencySymbol),
    [visibleProducts, groupMode, customGroups, currencySymbol]
  );

  const totals = useMemo(() => {
    const pSet = new Set<string>();
    let pcs = 0;
    let rev = 0;
    let netPcs = 0;
    let appliedTotal = 0;
    for (const b of buckets) {
      pcs += b.totalQty;
      rev += b.totalRevenue;
      const adj = bucketAdj[b.id] || 0;
      const eff = Math.max(0, b.totalQty + adj);
      netPcs += eff;
      const rate = parseFloat(bucketRates[b.id] || '');
      if (Number.isFinite(rate) && rate > 0) appliedTotal += eff * rate;
      for (const p of b.products) {
        for (const e of p.entries) pSet.add(e.orderId);
      }
    }
    return { products: visibleProducts.length, orders: pSet.size, pcs, rev, netPcs, appliedTotal };
  }, [buckets, visibleProducts.length, bucketAdj, bucketRates]);

  const toggleProductExpand = (key: string) => {
    setExpandedProducts((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleBucketCollapse = (id: string) => {
    setCollapsedBuckets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectProduct = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleOpenSaveSelectionAsGroup = () => {
    const ids = aggregated
      .filter((p) => selectedKeys.has(p.key) && p.productId)
      .map((p) => p.productId as string);
    setModalPrefillIds(ids);
    setIsGroupModalOpen(true);
  };

  const handleRateChange = (bucketId: string, val: string) => {
    const cleaned = val.replace(/[^0-9.]/g, '');
    const next = { ...bucketRates, [bucketId]: cleaned };
    if (!cleaned) delete next[bucketId];
    setBucketRates(next);
    persistCalc(next, bucketAdj);
  };

  const handleStepAdj = (bucketId: string, delta: number) => {
    const nextVal = (bucketAdj[bucketId] || 0) + delta;
    const next = { ...bucketAdj, [bucketId]: nextVal };
    if (nextVal === 0) delete next[bucketId];
    setBucketAdj(next);
    persistCalc(bucketRates, next);
  };

  const clearCalc = () => {
    setBucketRates({});
    setBucketAdj({});
    persistCalc({}, {});
  };

  const renderProductRow = (p: AggregatedProductSales) => {
    const isOpen = expandedProducts.has(p.key) || Boolean(search.trim());
    const isChecked = selectedKeys.has(p.key);
    return (
      <div
        key={p.key}
        className="border-b border-gray-100 dark:border-gray-800/80 last:border-b-0 bg-white dark:bg-[#16162a]"
      >
        {/* Product Summary Header (Mobile-first & Desktop crisp row) */}
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-3 hover:bg-gray-50/70 dark:hover:bg-white/[0.02] transition-colors">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => toggleSelectProduct(p.key)}
            aria-label={`Select ${p.name}`}
            className="mt-2 sm:mt-0 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
          />
          {p.photo ? (
            <img
              src={p.photo}
              alt={p.name}
              loading="lazy"
              className="w-12 h-12 sm:w-11 sm:h-11 rounded-xl object-cover border border-gray-200 dark:border-gray-700 shrink-0 bg-gray-100 dark:bg-gray-800"
            />
          ) : (
            <div className="w-12 h-12 sm:w-11 sm:h-11 rounded-xl bg-gray-100 dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-700 flex items-center justify-center shrink-0">
              <Package className="h-4 w-4 text-gray-400" />
            </div>
          )}

          <div
            onClick={() => toggleProductExpand(p.key)}
            className="min-w-0 flex-1 cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white leading-snug">
                {highlightSearchMatch(p.name, search)}
              </span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-white/5 text-[10px] font-bold text-gray-500 dark:text-gray-400">
                {p.categoryName}
              </span>
              {p.liveStock !== null && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    p.liveStock > 0
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300'
                  }`}
                >
                  Stock: {p.liveStock}
                </span>
              )}
            </div>

            {/* Variant / Size sold pills */}
            <div className="flex flex-wrap items-center gap-1 mt-1.5">
              {p.variants.slice(0, 8).map((v) => (
                <span
                  key={v.label}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-gray-50 dark:bg-white/[0.04] border border-gray-200/80 dark:border-gray-700/80 text-[10px] font-semibold text-gray-700 dark:text-gray-300"
                >
                  <span>{v.label}:</span>
                  <b className="text-indigo-600 dark:text-indigo-400">{v.qty}</b>
                </span>
              ))}
              {p.variants.length > 8 && (
                <span className="text-[10px] font-bold text-gray-400">+{p.variants.length - 8} more</span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="text-right">
              <div className="flex items-center justify-end gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-black tabular-nums">
                  {p.totalQty} pcs
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300 text-[11px] font-bold tabular-nums">
                  {p.parcelCount} {p.parcelCount === 1 ? 'order' : 'orders'}
                </span>
              </div>
              <div className="text-xs font-black text-gray-900 dark:text-white mt-0.5 tabular-nums">
                {formatPrice(p.totalRevenue, currencySymbol)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleProductExpand(p.key)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-white/5 text-[11px] font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/10 cursor-pointer"
            >
              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isOpen ? 'Hide' : 'Orders'}</span>
            </button>
          </div>
        </div>

        {/* Expanded Order-Wise Breakdown */}
        {isOpen && (
          <div className="bg-gray-50/80 dark:bg-[#101020] border-t border-gray-100 dark:border-gray-800 px-3 sm:px-4 py-2.5">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] font-black uppercase tracking-wider text-gray-400">
                    <th className="py-1.5 pr-3">Order #</th>
                    <th className="py-1.5 pr-3">CN / Tracking</th>
                    <th className="py-1.5 pr-3">Customer</th>
                    <th className="py-1.5 pr-3">Date</th>
                    <th className="py-1.5 pr-3">Variant / Size</th>
                    <th className="py-1.5 pr-3 text-center">Qty</th>
                    <th className="py-1.5 pr-3">Status</th>
                    <th className="py-1.5 text-right">Line / Order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 font-semibold text-gray-700 dark:text-gray-300">
                  {p.entries.map((e, idx) => {
                    const rowKey = `${p.key}:${e.orderId}:${idx}`;
                    const trackOpen = Boolean(expandedTrackCn[rowKey]);
                    const trackData = e.trackingNumber ? trackCache[e.trackingNumber] : undefined;
                    return (
                      <React.Fragment key={`${e.orderId}-${idx}`}>
                        <tr className="hover:bg-white/80 dark:hover:bg-white/[0.03]">
                          <td className="py-2 pr-3 whitespace-nowrap">
                            <a
                              href={`/admin/orders/detail?id=${encodeURIComponent(e.orderId)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-black text-indigo-600 dark:text-indigo-400 hover:underline"
                              title="Open order in new tab"
                            >
                              <span>{highlightSearchMatch(e.orderNumber, search)}</span>
                              <ExternalLink className="h-3 w-3 opacity-70" />
                            </a>
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">
                            {e.trackingNumber ? (
                              <div className="inline-flex items-center gap-1.5">
                                <a
                                  href={`/track-order?cn=${encodeURIComponent(e.trackingNumber)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                                  title="Open on store tracking page"
                                >
                                  <span>{highlightSearchMatch(e.trackingNumber, search)}</span>
                                  <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => toggleLiveTrack(rowKey, e.trackingNumber)}
                                  className="px-1.5 py-0.5 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-white/5 text-[10px] font-sans font-bold text-gray-600 dark:text-gray-300 hover:border-emerald-400 cursor-pointer"
                                  title="Expand live courier history"
                                >
                                  {trackOpen ? 'Hide ▲' : 'Live ▼'}
                                </button>
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            <div className="font-bold text-gray-900 dark:text-white truncate max-w-[160px]">
                              {highlightSearchMatch(e.customerName, search)}
                            </div>
                            {e.customerPhone && (
                              <div className="text-[10px] font-mono text-gray-400">{e.customerPhone}</div>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-[11px] text-gray-500 whitespace-nowrap tabular-nums">
                            {new Date(e.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}
                          </td>
                          <td className="py-2 pr-3 font-bold text-gray-800 dark:text-gray-200">{e.variantLabel}</td>
                          <td className="py-2 pr-3 text-center">
                            <span className="inline-block min-w-[24px] px-1.5 py-0.5 rounded-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[10px] font-black">
                              {e.qty}
                            </span>
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border capitalize ${STATUS_BADGE[e.status] || STATUS_BADGE.pending}`}>
                              {e.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-2 text-right whitespace-nowrap tabular-nums">
                            <div className="font-black text-gray-900 dark:text-white">{formatPrice(e.lineTotal, currencySymbol)}</div>
                            <div className="text-[10px] text-gray-400">COD: {formatPrice(e.orderTotal, currencySymbol)}</div>
                          </td>
                        </tr>
                        {trackOpen && e.trackingNumber && (
                          <tr>
                            <td colSpan={8} className="pb-2.5 pt-0.5 px-2">
                              <div className="rounded-xl bg-white dark:bg-[#16162a] border border-emerald-200/80 dark:border-emerald-900/50 p-3 space-y-2">
                                {trackData?.loading ? (
                                  <div className="flex items-center gap-2 text-xs font-bold text-gray-500">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                                    <span>Fetching live courier history...</span>
                                  </div>
                                ) : trackData?.error ? (
                                  <div className="text-xs font-bold text-red-500">{trackData.error}</div>
                                ) : (
                                  <>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 text-xs font-black text-emerald-700 dark:text-emerald-400">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                        <span>Live Status: {trackData?.rawStatus || 'Synced'}</span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <a
                                          href={`/track-order?cn=${encodeURIComponent(e.trackingNumber)}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                                        >
                                          <span>Track on Website</span>
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                        <a
                                          href={trackData?.portalUrl || `https://postex.pk/tracking?cn=${encodeURIComponent(e.trackingNumber)}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-gray-50 dark:hover:bg-white/5"
                                        >
                                          <span>Courier Portal</span>
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                      </div>
                                    </div>
                                    {trackData?.timeline && trackData.timeline.length > 0 && (
                                      <div className="border-l-2 border-emerald-200 dark:border-emerald-800 pl-3 space-y-1 max-h-40 overflow-y-auto">
                                        {trackData.timeline.map((step, sIdx) => (
                                          <div key={sIdx} className="text-[11px] flex items-center justify-between gap-3">
                                            <span className={sIdx === 0 ? 'font-black text-gray-900 dark:text-white' : 'font-semibold text-gray-600 dark:text-gray-400'}>
                                              {step.transactionStatusMessage || 'Update'}
                                            </span>
                                            {(step.modifiedDatetime || step.createdDatetime || step.datetime) && (
                                              <span className="text-[10px] text-gray-400 tabular-nums shrink-0">
                                                {new Date(step.modifiedDatetime || step.createdDatetime || step.datetime || '').toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                              </span>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Native Cards */}
            <div className="md:hidden space-y-2">
              {p.entries.map((e, idx) => (
                <div
                  key={`${e.orderId}-${idx}`}
                  className="rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 p-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`/admin/orders/detail?id=${encodeURIComponent(e.orderId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-black text-indigo-600 dark:text-indigo-400"
                    >
                      <span>{e.orderNumber}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border capitalize ${STATUS_BADGE[e.status] || STATUS_BADGE.pending}`}>
                      {e.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-gray-600 dark:text-gray-400">
                    <span className="font-bold text-gray-900 dark:text-white">{e.customerName}</span>
                    <span>{new Date(e.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
                  </div>
                  {e.trackingNumber && (
                    <a
                      href={`/track-order?cn=${encodeURIComponent(e.trackingNumber)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <span>Track CN: {e.trackingNumber}</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                  <div className="flex items-center justify-between pt-1.5 border-t border-dashed border-gray-200 dark:border-gray-800 text-[11px]">
                    <span>
                      <b>{e.variantLabel}</b> × <b>{e.qty}</b>
                    </span>
                    <span className="font-black text-gray-900 dark:text-white">
                      {formatPrice(e.lineTotal, currencySymbol)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Clean Controls Card */}
      <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 p-3 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* 4-Mode Grouping Switcher */}
          <div className="inline-flex items-center bg-gray-100 dark:bg-white/5 p-1 rounded-xl gap-1 overflow-x-auto shrink-0">
            {(
              [
                { key: 'all', label: 'All Products' },
                { key: 'category', label: 'By Category' },
                { key: 'price', label: 'By Price' },
                { key: 'custom', label: `Custom Groups${customGroups.length ? ` (${customGroups.length})` : ''}` },
              ] as { key: ProductGroupMode; label: string }[]
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setGroupMode(m.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  groupMode === m.key
                    ? 'bg-white dark:bg-[#1e1e3a] text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <UnifiedSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search product, SKU, Order #, CN #, customer, size..."
            resultCount={visibleProducts.length}
            className="flex-1"
          />
        </div>

        {/* Secondary Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as StatusFilter)}
              className="text-xs font-bold bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-gray-800 rounded-xl px-2.5 py-1.5 text-gray-800 dark:text-gray-200 cursor-pointer focus:outline-none"
              title="Filter by order status"
            >
              <option value="all">All Statuses</option>
              <option value="delivered">Delivered Only</option>
              <option value="non_delivered">Non-Delivered (Active)</option>
              <option value="shipped">Shipped</option>
              <option value="out_for_delivery">Out for Delivery</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="pending">Pending</option>
              <option value="placed">Placed</option>
              <option value="cancelled_refunded">Cancelled &amp; Refunded</option>
              <option value="cancelled">Cancelled Only</option>
              <option value="refunded">Refunded Only</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setModalPrefillIds([]);
                setIsGroupModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-white/5 hover:bg-gray-50 dark:hover:bg-white/10 text-xs font-bold text-gray-800 dark:text-gray-200 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5 text-indigo-500" />
              <span>Manage Groups</span>
            </button>

            <button
              type="button"
              onClick={() => setCalcEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                calcEnabled
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/10'
              }`}
              title="Toggle optional temporary Rate/Pc and +/- pieces calculator"
            >
              <DollarSign className="h-3.5 w-3.5" />
              <span>Rate &amp; +/- Calc</span>
            </button>

            {onSyncCourierStatus && (
              <button
                type="button"
                onClick={onSyncCourierStatus}
                disabled={isSyncingCourier}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
                title="Sync real courier delivery status (Delivered / Returned / Out for Delivery)"
              >
                {isSyncingCourier ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>{isSyncingCourier ? 'Syncing...' : 'Sync Courier'}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {buckets.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setCollapsedBuckets(new Set())}
                  className="px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Expand Groups
                </button>
                <button
                  type="button"
                  onClick={() => setCollapsedBuckets(new Set(buckets.map((b) => b.id)))}
                  className="px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Collapse Groups
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() =>
                setExpandedProducts(
                  expandedProducts.size > 0 ? new Set() : new Set(visibleProducts.map((p) => p.key))
                )
              }
              className="px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
            >
              {expandedProducts.size > 0 ? 'Hide All Orders' : 'Expand All Orders'}
            </button>
            <button
              type="button"
              onClick={() =>
                exportProductSalesCsv(buckets, `product-sales-report-${new Date().toISOString().slice(0, 10)}.csv`)
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-900 dark:bg-indigo-600 hover:bg-gray-800 dark:hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Multi-Product Selection Action Bar */}
        {selectedKeys.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs">
            <span className="font-extrabold text-indigo-800 dark:text-indigo-200">
              {selectedKeys.size} product{selectedKeys.size === 1 ? '' : 's'} selected
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterOnlySelected((v) => !v)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  filterOnlySelected
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-[#16162a] text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700'
                }`}
              >
                {filterOnlySelected ? 'Showing Selected Only ✓' : 'Filter Only Selected'}
              </button>
              <button
                type="button"
                onClick={handleOpenSaveSelectionAsGroup}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Save as Group
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedKeys(new Set());
                  setFilterOnlySelected(false);
                }}
                className="p-1 rounded-lg text-gray-500 hover:text-gray-800 dark:hover:text-white cursor-pointer"
                title="Clear selection"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {buckets.length === 0 ? (
        <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 py-14 text-center space-y-1">
          <p className="text-sm font-bold text-gray-700 dark:text-gray-300">No sold products match the active filters</p>
          <p className="text-xs text-gray-400">Try widening the date range, status filter, or clearing search.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {buckets.map((b) => {
            const isCol = collapsedBuckets.has(b.id);
            const adj = bucketAdj[b.id] || 0;
            const effPcs = Math.max(0, b.totalQty + adj);
            const rateNum = parseFloat(bucketRates[b.id] || '');
            const hasRate = Number.isFinite(rateNum) && rateNum > 0;
            const appliedAmt = hasRate ? effPcs * rateNum : 0;

            return (
              <div
                key={b.id}
                className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-xs"
              >
                {/* Bucket / Group Header */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-gray-50/90 dark:bg-white/[0.03] border-b border-gray-200 dark:border-gray-800"
                  style={{ borderLeft: `4px solid ${b.color}` }}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleBucketCollapse(b.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-700 dark:text-gray-200 cursor-pointer"
                    >
                      {isCol ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                    <h3 className="text-sm font-black text-gray-900 dark:text-white truncate">{b.label}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-white/10 border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-600 dark:text-gray-300">
                      {b.products.length} {b.products.length === 1 ? 'product' : 'products'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {calcEnabled && (
                      <>
                        <div className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => handleStepAdj(b.id, -1)}
                            className="w-6 h-6 rounded-md bg-gray-600 text-white font-black text-xs cursor-pointer"
                          >
                            −
                          </button>
                          <span className="px-1.5 text-[11px] font-black text-blue-800 dark:text-blue-200 tabular-nums">
                            {adj === 0 ? '0' : adj > 0 ? `+${adj}` : adj}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStepAdj(b.id, 1)}
                            className="w-6 h-6 rounded-md bg-blue-600 text-white font-black text-xs cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                          <span>{currencySymbol}</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder="Rate/pc"
                            value={bucketRates[b.id] || ''}
                            onChange={(e) => handleRateChange(b.id, e.target.value)}
                            className="w-16 bg-white dark:bg-[#16162a] border border-amber-300 dark:border-amber-700 rounded px-1.5 py-0.5 text-xs font-black text-gray-900 dark:text-white focus:outline-none"
                          />
                        </div>

                        {hasRate && (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-[11px] font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {effPcs} × {rateNum.toLocaleString()} = {formatPrice(appliedAmt, currencySymbol)}
                          </span>
                        )}
                      </>
                    )}

                    <span
                      className="px-2.5 py-0.5 rounded-full text-white text-[11px] font-black tabular-nums"
                      style={{ backgroundColor: b.color }}
                    >
                      {calcEnabled ? effPcs : b.totalQty} pcs
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-white/10 border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-700 dark:text-gray-200 tabular-nums">
                      {b.parcelCount} orders
                    </span>
                    <span className="text-xs font-black text-gray-900 dark:text-white tabular-nums">
                      {formatPrice(b.totalRevenue, currencySymbol)}
                    </span>
                  </div>
                </div>

                {!isCol && (
                  <>
                    <div>
                      {(() => {
                        if (groupMode !== 'all') return b.products.map(renderProductRow);
                        const totalP = Math.max(1, Math.ceil(b.products.length / pageSize));
                        const safeP = Math.min(currentPage, totalP);
                        return b.products
                          .slice((safeP - 1) * pageSize, safeP * pageSize)
                          .map(renderProductRow);
                      })()}
                    </div>
                    {groupMode === 'all' && b.products.length > 0 && (
                      <PaginationFooter
                        totalItems={b.products.length}
                        pageSize={pageSize}
                        currentPage={Math.min(currentPage, Math.max(1, Math.ceil(b.products.length / pageSize)))}
                        onPageChange={setCurrentPage}
                        onPageSizeChange={(size) => {
                          setPageSize(size);
                          setCurrentPage(1);
                        }}
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}

          {/* Bottom Grand Total Summary */}
          <div className="bg-gray-900 dark:bg-[#121226] text-white rounded-2xl p-4 border border-gray-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                Filtered Product Sales Grand Total
              </div>
              <div className="text-sm font-black mt-0.5">
                {totals.products} Products · {totals.orders} Orders · {calcEnabled ? totals.netPcs : totals.pcs} Pieces
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right">
                <div className="text-[10px] uppercase font-bold text-gray-400">DB Item Sales</div>
                <div className="text-base font-black tabular-nums">{formatPrice(totals.rev, currencySymbol)}</div>
              </div>
              {calcEnabled && (
                <>
                  <div className="text-right border-l border-gray-700 pl-3">
                    <div className="text-[10px] uppercase font-bold text-emerald-400">Applied Calc Total</div>
                    <div className="text-base font-black text-emerald-400 tabular-nums">
                      {totals.appliedTotal > 0 ? formatPrice(totals.appliedTotal, currencySymbol) : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearCalc}
                    className="px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-bold cursor-pointer"
                  >
                    Clear Calc
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ProductGroupManagerModal
        key={isGroupModalOpen ? `open-${modalPrefillIds.join(',')}` : 'closed'}
        open={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        groups={customGroups}
        products={products}
        prefillProductIds={modalPrefillIds}
        onGroupsChanged={setCustomGroups}
      />
    </div>
  );
}
