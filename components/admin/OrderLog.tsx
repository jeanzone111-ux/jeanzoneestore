'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import OrderCreateCanvas from '@/components/admin/OrderCreateCanvas';
import AdminSearchInput from '@/components/admin/shared/AdminSearchInput';
import AdminDateFilter from '@/components/admin/shared/AdminDateFilter';
import { UnifiedSearchInput } from '@/components/common/UnifiedSearchInput';
import { Search, TrendingUp, SlidersHorizontal, Send, Tag, RefreshCw, Loader2 } from '@/components/common/Icons';
import { toast } from 'sonner';
import { useHorizontalScroll } from '@/lib/hooks/useHorizontalScroll';
import { Order, StoreSettings, FailedOrderAttempt } from '@/lib/types';

import { OrderLogStatsBar } from './order-log/OrderLogStatsBar';
import { OrderLogBulkActions } from './order-log/OrderLogBulkActions';
import { OrderLogTable } from './order-log/OrderLogTable';
import { FailedAttemptsModal } from './order-log/FailedAttemptsModal';
import { useOrderLogState, type OrderLogTab } from './order-log/hooks/useOrderLogState';

interface OrderLogProps {
  initialOrders: Order[];
  initialTotalRows?: number;
  initialDateFilter?: string;
  initialTab?: string;
  settings: StoreSettings;
  initialFailedAttempts?: FailedOrderAttempt[];
}

export default function OrderLog({
  initialOrders,
  initialTotalRows,
  initialDateFilter,
  initialTab,
  settings,
  initialFailedAttempts = [],
}: OrderLogProps) {
  const router = useRouter();
  const o = useOrderLogState({ initialOrders, initialTotalRows, initialDateFilter, initialTab, settings });
  const orderTabs: { key: OrderLogTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'unfulfilled', label: 'Unfulfilled' },
    { key: 'fulfilled', label: 'Fulfilled' },
    { key: 'unpaid', label: 'Unpaid' },
    { key: 'open', label: 'Open' },
    { key: 'archived', label: 'Archived' },
  ];
  const [isFailedModalOpen, setIsFailedModalOpen] = useState(false);
  const [isSyncingCourier, setIsSyncingCourier] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState<FailedOrderAttempt[]>(initialFailedAttempts);

  const handleSyncCourierStatus = async () => {
    setIsSyncingCourier(true);
    try {
      const res = await fetch('/api/admin/orders/sync-courier-status', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        checked?: number;
        delivered?: number;
        outForDelivery?: number;
        returned?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Courier sync failed');
      toast.success(
        `Synced ${data.checked ?? 0} CNs: ${data.delivered ?? 0} Delivered · ${data.outForDelivery ?? 0} Out for Delivery · ${data.returned ?? 0} Returned`
      );
      o.fetchOrdersByDate(o.dateFilter, o.customStartDate, o.customEndDate, o.currentPage, o.rowsPerPage, o.activeTab, o.statusFilter, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Courier sync failed');
    } finally {
      setIsSyncingCourier(false);
    }
  };
  const { scrollRef: mobileTabsRef, scrollIntoView: scrollMobileTabIntoView } = useHorizontalScroll<HTMLDivElement>();
  const { scrollRef: desktopTabsRef, scrollIntoView: scrollDesktopTabIntoView } = useHorizontalScroll<HTMLDivElement>();

  return (
    <div className={`space-y-6 relative transition-all duration-300 font-sans pb-20 ${o.isFullWidth ? 'max-w-none px-4' : 'max-w-6xl mx-auto'}`}>
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => o.setIsFullWidth(!o.isFullWidth)}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            title={o.isFullWidth ? "Collapse view" : "Expand view"}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
              {o.isFullWidth ? (
                <path fillRule="evenodd" d="M12 4a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 11-2 0V6.414l-2.293 2.293a1 1 0 11-1.414-1.414L15 5H13a1 1 0 01-1-1zm-4 12a1 1 0 01-1 1H3a1 1 0 01-1-1v-4a1 1 0 112 0v1.586l2.293-2.293a1 1 0 111.414 1.414L5 13.586V15h2a1 1 0 011 1z" clipRule="evenodd" />
              ) : (
                <path fillRule="evenodd" d="M3 4a1 1 0 011-1h4a1 1 0 010 2H6.414l2.293 2.293a1 1 0 11-1.414 1.414L5 6.414V8a1 1 0 01-2 0V4zm9 1a1 1 0 110-2h4a1 1 0 011 1v4a1 1 0 11-2 0V6.414l-2.293 2.293a1 1 0 11-1.414-1.414L13.586 5H12zm-9 7a1 1 0 112 0v1.586l2.293-2.293a1 1 0 111.414 1.414L6.414 15H8a1 1 0 110 2H4a1 1 0 01-1-1v-4zm13-1a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 110-2h1.586l-2.293-2.293a1 1 0 111.414-1.414L15 13.586V12a1 1 0 011-1z" clipRule="evenodd" />
              )}
            </svg>
          </button>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Orders</h1>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {failedAttempts.length > 0 && (
            <button
              onClick={() => setIsFailedModalOpen(true)}
              className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/60 text-xs font-bold transition-all border border-rose-200 dark:border-rose-900/50 flex items-center gap-1.5 shadow-xs"
              title="View customers who had errors during checkout"
            >
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <span>Failed Checkouts</span>
              <span className="px-1.5 py-0.2 rounded-full bg-rose-200 dark:bg-rose-900 text-[10px] font-black">
                {failedAttempts.length}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSyncCourierStatus}
            disabled={isSyncingCourier}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-60"
            title="Sync real courier delivery status from PostEx"
          >
            {isSyncingCourier ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isSyncingCourier ? 'Syncing...' : 'Sync Courier'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              try {
                if (o.selectedOrderIds.length > 0) {
                  sessionStorage.setItem(
 'campaign_target_handoff',
                    JSON.stringify({ order_ids: o.selectedOrderIds })
                  );
                } else {
                  sessionStorage.removeItem('campaign_target_handoff');
                }
              } catch {}
              router.push('/admin/campaigns?audience=orders');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
            title="Send bulk offer or update email to order buyers"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{o.selectedOrderIds.length > 0 ? `Email Offer (${o.selectedOrderIds.length})` : 'Bulk Email Offer'}</span>
          </button>

          <button
            onClick={() => o.setIsCreateCanvasOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold transition-all shadow-xs"
          >
            Create order
          </button>
        </div>
      </div>

      {/* Stats Bar (Live-synced to active tab, status, search, note & date filters) */}
      <OrderLogStatsBar
        orders={o.orders}
        summary={o.summary}
        activeScopeLabel={
          o.noteQuery.trim()
            ? `Note: "${o.noteQuery.trim()}"`
            : o.searchQuery.trim()
              ? `Search: "${o.searchQuery.trim()}"`
              : o.activeTab !== 'all'
                ? `Tab: ${o.activeTab}`
                : o.statusFilter !== 'all'
                  ? `Status: ${o.statusFilter.replace(/_/g, ' ')}`
                  : undefined
        }
        dateFilter={o.dateFilter}
        setDateFilter={o.setDateFilter}
        customStartDate={o.customStartDate}
        customEndDate={o.customEndDate}
        setCustomStartDate={o.setCustomStartDate}
        setCustomEndDate={o.setCustomEndDate}
        settings={settings}
      />

      {/* Active Filter Banner (Stays visible & highlighted across back-navigation until explicitly cleared) */}
      {o.hasActiveFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 rounded-xl px-3.5 py-2 text-xs text-blue-900 dark:text-blue-200 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
            <span className="font-bold text-blue-800 dark:text-blue-300">Active Filters:</span>
            {o.selectedCustomer && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 font-semibold text-blue-800 dark:text-blue-200">
                Customer: {o.selectedCustomer.name || o.selectedCustomer.phone}
              </span>
            )}
            {o.selectedCoupon && (
              <button
                type="button"
                onClick={o.clearCouponFilter}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 font-semibold text-blue-800 dark:text-blue-200 pressable cursor-pointer"
                title="Remove coupon filter"
              >
                Coupon: {o.selectedCoupon}
                <span aria-hidden className="text-[10px] font-black opacity-70">✕</span>
              </button>
            )}
            {o.dateFilter && o.dateFilter !== 'today' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 font-semibold text-blue-800 dark:text-blue-200">
                Date: {o.dateFilter === 'last7' ? 'Last 7 Days' : o.dateFilter === 'last30' ? 'Last 30 Days' : o.dateFilter === 'custom' && o.customStartDate && o.customEndDate ? `${o.customStartDate} → ${o.customEndDate}` : o.dateFilter}
              </span>
            )}
            {o.activeTab !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 font-semibold text-blue-800 dark:text-blue-200 capitalize">
                Tab: {o.activeTab}
              </span>
            )}
            {o.statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 font-semibold text-blue-800 dark:text-blue-200 capitalize">
                Status: {o.statusFilter.replace(/_/g, ' ')}
              </span>
            )}
            {o.searchQuery.trim() && (
              <button
                type="button"
                onClick={() => o.setSearchQuery('')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 font-semibold text-blue-800 dark:text-blue-200 cursor-pointer"
                title="Remove search filter"
              >
                Search: &ldquo;{o.searchQuery.trim()}&rdquo;
                <span aria-hidden className="text-[10px] font-black opacity-70">✕</span>
              </button>
            )}
            {o.noteQuery.trim() && (
              <button
                type="button"
                onClick={() => o.setNoteQuery('')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 font-bold text-amber-800 dark:text-amber-200 cursor-pointer"
                title="Remove note filter"
              >
                Note: &ldquo;{o.noteQuery.trim()}&rdquo;
                <span aria-hidden className="text-[10px] font-black opacity-70">✕</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={o.clearAllFilters}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
            title="Clear all active filters"
          >
            <span>✕ Clear filter</span>
          </button>
        </div>
      )}

      {/* Sticky Filter Tabs & Controls Toolbar (Flush with AdminHeader, zero gap) */}
      <div className="sticky top-0 z-20 -mt-3 sm:-mt-4 pt-3 sm:pt-4 -mx-3 sm:-mx-4 md:-mx-5 px-3 sm:px-4 md:px-5 bg-slate-50 dark:bg-[#0c0c16] pb-2">
        {/* Mobile Layout (< md): Native App Smart Controls + Full-Width Pill Tabs */}
        <div className="md:hidden space-y-2">
          {/* Mobile Top Controls Bar */}
          <div className="flex items-center gap-2 bg-white/95 dark:bg-[#16162a]/95 border border-gray-200 dark:border-gray-800 rounded-xl px-2.5 py-1.5 shadow-2xs">
            <button
              type="button"
              onClick={() => o.setIsSearchExpanded(!o.isSearchExpanded)}
              className={`flex-1 flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                o.isSearchExpanded || o.searchQuery
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400'
                  : 'bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400'
              }`}
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-gray-400" />
              <span className="truncate">
                {o.searchQuery ? `"${o.searchQuery}"` : 'Search orders...'}
              </span>
              {o.searchQuery && (
                <span
                  onClick={(e) => { e.stopPropagation(); o.setSearchQuery(''); }}
                  className="ml-auto text-[10px] font-bold text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  ✕
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => o.setIsNoteExpanded(!o.isNoteExpanded)}
              className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-bold transition-all shrink-0 cursor-pointer ${
                o.isNoteExpanded || o.noteQuery.trim()
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                  : 'bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300'
              }`}
              title="Filter by Order Note / Team Tag"
            >
              <Tag className="h-3.5 w-3.5" />
              <span>Note</span>
              {o.noteQuery.trim() && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => o.setIsFiltersExpanded(!o.isFiltersExpanded)}
              className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-bold transition-all shrink-0 cursor-pointer ${
                o.isFiltersExpanded || o.dateFilter !== 'today' || o.statusFilter !== 'all'
                  ? 'bg-[#e94560]/10 border-[#e94560]/30 text-[#e94560]'
                  : 'bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300'
              }`}
              title="Date & Status Filters"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter</span>
              {(o.dateFilter !== 'today' || o.statusFilter !== 'all') && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#e94560]" />
              )}
            </button>

            <Link
              href="/admin/reporting"
              className="h-8 w-8 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white flex items-center justify-center transition-all shrink-0"
              title="View reports"
            >
              <TrendingUp className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Mobile Native Horizontal Pill Chips (100% Fluid Touch Pan & Drag, Zero Cutoff) */}
          <div 
            ref={mobileTabsRef}
            className="filter-tabs-scroll flex items-center gap-1.5 overflow-x-auto overflow-y-hidden touch-pan-x overscroll-x-contain [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-1 px-1 pr-10 cursor-grab active:cursor-grabbing select-none"
            style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}
          >
            {orderTabs.map((tab) => {
              const isActive = o.activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={(e) => { 
                    scrollMobileTabIntoView(e.currentTarget);
                    o.setActiveTab(tab.key); 
                    o.setSelectedOrderIds([]); 
                  }}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all select-none ${
                    isActive
                      ? 'bg-[#e94560] text-white shadow-xs'
                      : 'bg-white dark:bg-[#16162a] text-gray-600 dark:text-gray-300 border border-gray-200/90 dark:border-gray-800'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Layout (>= md): Classic Unified Header Bar */}
        <div className="hidden md:flex filter-tabs-row items-center gap-2 border border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-[#16162a]/95 rounded-t-xl px-2 sm:px-3 py-1 select-none shadow-xs">
          {/* Scrollable tabs — kept separate from the action icons so tabs never clip */}
          <div 
            ref={desktopTabsRef}
            className="filter-tabs-scroll flex items-center flex-1 min-w-0 overflow-x-auto overflow-y-hidden touch-pan-x overscroll-x-contain [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden cursor-grab active:cursor-grabbing select-none pr-4"
          >
            {orderTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={(e) => { 
                  scrollDesktopTabIntoView(e.currentTarget);
                  o.setActiveTab(tab.key); 
                  o.setSelectedOrderIds([]); 
                }}
                className={`filter-tab shrink-0 whitespace-nowrap px-3 py-2 text-xs sm:text-[13.5px] transition-all font-bold border-b-2 mr-1 sm:mr-2 ${o.activeTab === tab.key
                    ? 'border-[#e94560] text-[#e94560] dark:border-[#e94560] dark:text-[#e94560]'
                    : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white'
                  }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Right side controls — clear labeled pills so expand/collapse state is always obvious */}
          <div className="flex items-center gap-1.5 py-1 shrink-0">
            <button
              type="button"
              onClick={() => o.setIsSearchExpanded(!o.isSearchExpanded)}
              className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                o.searchQuery.trim()
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                  : o.isSearchExpanded
                    ? 'bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white'
                    : 'bg-white dark:bg-transparent border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
              title="Toggle global order search"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={() => o.setIsNoteExpanded(!o.isNoteExpanded)}
              className={`relative h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                o.noteQuery.trim()
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                  : o.isNoteExpanded
                    ? 'bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white'
                    : 'bg-white dark:bg-transparent border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
              title="Filter inside order notes / team tags"
            >
              <Tag className="h-3.5 w-3.5" />
              <span>Notes</span>
              {o.noteQuery.trim() && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              )}
            </button>
            <button
              type="button"
              onClick={() => o.setIsFiltersExpanded(!o.isFiltersExpanded)}
              className={`relative h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                o.statusFilter !== 'all' || (o.dateFilter && o.dateFilter !== 'today')
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                  : o.isFiltersExpanded
                    ? 'bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white'
                    : 'bg-white dark:bg-transparent border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
              title="Date & Status Filters"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters</span>
              {(o.statusFilter !== 'all' || (o.dateFilter && o.dateFilter !== 'today')) && (
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              )}
            </button>

            <Link
              href="/admin/reporting"
              className="table-ctrl-btn h-8 w-8 rounded-lg border border-gray-200 dark:border-gray-800 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white flex items-center justify-center transition-all"
              title="View reports"
            >
              <TrendingUp className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Expanded Search Input */}
        {o.isSearchExpanded && (
          <div className="bg-white/95 dark:bg-[#16162a]/95 border-x border-gray-200 dark:border-gray-800 px-3 sm:px-4 py-2.5 flex gap-2 animate-fade-in border-b shadow-xs">
            <AdminSearchInput
              value={o.searchQuery}
              onChange={o.setSearchQuery}
              placeholder="Search by order no, customer, phone, coupon or notes..."
              className="flex-1 w-full"
            />
          </div>
        )}

        {/* Expanded Note Keyword Filter Panel */}
        {o.isNoteExpanded && (
          <div className="bg-amber-50/40 dark:bg-amber-950/20 border-x border-gray-200 dark:border-gray-800 px-3 sm:px-4 py-2.5 space-y-2 animate-fade-in border-b shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <UnifiedSearchInput
                value={o.noteQuery}
                onChange={o.setNoteQuery}
                placeholder="Filter strictly inside order notes (e.g. #staff1, urgent, gift)..."
                size="sm"
                resultCount={o.noteQuery.trim() ? o.totalRows : undefined}
                className="flex-1 bg-white dark:bg-[#16162a]"
              />
              {o.noteQuery.trim() && o.dateFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => o.setDateFilter('all')}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Search All Dates
                </button>
              )}
            </div>
            {o.bookerTags.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 shrink-0">
                  Team Tags:
                </span>
                {o.bookerTags.map((tag) => {
                  const isActive = o.noteQuery.trim().replace(/^#/, '').toLowerCase() === tag.code.toLowerCase();
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => o.setNoteQuery(isActive ? '' : `#${tag.code}`)}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer border ${
                        isActive
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white dark:bg-[#16162a] text-gray-700 dark:text-gray-200 border-amber-200 dark:border-amber-800/60 hover:border-amber-400'
                      }`}
                    >
                      #{tag.code} <span className="opacity-75">({tag.name})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Expanded Filters Panel */}
        {o.isFiltersExpanded && (
          <div className="bg-white/95 dark:bg-[#16162a]/95 border-x border-gray-200 dark:border-gray-800 px-4 py-3.5 flex flex-wrap items-center gap-3.5 animate-fade-in border-b shadow-xs">
            <AdminDateFilter
              value={o.dateFilter}
              onChange={o.setDateFilter}
              className="flex-1 sm:flex-initial"
              options={[
                { value: 'today', label: 'Today' },
                { value: 'yesterday', label: 'Yesterday' },
                { value: 'tomorrow', label: 'Tomorrow' },
                { value: 'last7', label: 'Last 7 Days' },
                { value: 'last30', label: 'Last 30 Days' },
                { value: 'all', label: 'All Time' },
                { value: 'custom', label: 'Custom Range' }
              ]}
            />

            <div className="flex items-center gap-1.5 bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-1 flex-1 sm:flex-initial">
              <select
                value={o.statusFilter}
                onChange={(e) => o.setStatusFilter(e.target.value)}
                className="bg-transparent border-0 text-xs font-bold focus:outline-none text-gray-900 dark:text-white cursor-pointer py-1.5"
              >
                <option value="all">All Statuses</option>
                <option value="non_delivered">Non-Delivered (Active)</option>
                <option value="pending">Pending</option>
                <option value="placed">Placed</option>
                <option value="confirmed">Confirmed</option>
                <option value="processing">Processing</option>
                <option value="shipped">Shipped</option>
                <option value="out_for_delivery">Out for Delivery</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>

            {o.dateFilter === 'custom' && (
              <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 ml-auto w-full sm:w-auto mt-2 sm:mt-0">
                <span className="text-[10px] font-bold text-gray-400 uppercase">Range:</span>
                <input
                  type="date"
                  value={o.customStartDate}
                  onChange={(e) => o.setCustomStartDate(e.target.value)}
                  className="bg-transparent border-0 text-xs font-bold text-gray-900 dark:text-white focus:outline-none"
                />
                <span className="text-gray-400">—</span>
                <input
                  type="date"
                  value={o.customEndDate}
                  onChange={(e) => o.setCustomEndDate(e.target.value)}
                  className="bg-transparent border-0 text-xs font-bold text-gray-900 dark:text-white focus:outline-none"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bulk Actions Panel Overlay */}
      <OrderLogBulkActions
        selectedOrderIds={o.selectedOrderIds}
        setSelectedOrderIds={o.setSelectedOrderIds}
        handleBulkFulfil={o.handleBulkFulfil}
        handleBulkUnfulfil={o.handleBulkUnfulfil}
        handleBulkCancel={o.handleBulkCancel}
        handleBulkTrash={o.handleBulkDelete}
        pendingKey={o.pendingKey}
        isBusy={o.isBusy}
      />

      {/* Main Table Layout */}
      <OrderLogTable
        sortedOrders={o.sortedOrders}
        selectedOrderIds={o.selectedOrderIds}
        setSelectedOrderIds={o.setSelectedOrderIds}
        visibleColumns={o.visibleColumns}
        settings={settings}
        rowsPerPage={o.rowsPerPage}
        currentPage={o.currentPage}
        totalRows={o.totalRows}
        handleRowsPerPageChange={o.handleRowsPerPageChange}
        goToPage={o.goToPage}
        isLoading={o.isRefreshing}
      />

      {/* Hide scrollbar styling */}
      <style dangerouslySetInnerHTML={{
        __html: `
        .filter-tabs-scroll::-webkit-scrollbar {
          display: none;
        }
        .filter-tabs-scroll {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
 ` }} />

      {/* Order Creator Canvas Drawer */}
      <OrderCreateCanvas
        isOpen={o.isCreateCanvasOpen}
        onClose={() => o.setIsCreateCanvasOpen(false)}
        onOrderCreated={(newOrder) => {
          // Will be refetched by realtime or callback
        }}
        settings={settings}
      />

      {/* Failed Attempts Recovery Modal */}
      <FailedAttemptsModal
        open={isFailedModalOpen}
        onClose={() => setIsFailedModalOpen(false)}
        failedAttempts={failedAttempts}
        settings={settings}
        onAttemptRemoved={(id) => setFailedAttempts((prev) => prev.filter((a) => a.id !== id))}
        onClearedAll={() => setFailedAttempts([])}
        onOrderConverted={(id) => {
          setFailedAttempts((prev) => prev.filter((a) => a.id !== id));
          setIsFailedModalOpen(false);
        }}
      />
    </div>
  );
}
