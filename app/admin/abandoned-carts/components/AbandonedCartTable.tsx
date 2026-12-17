'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import EmptyState from '@/components/common/EmptyState';
import { ShoppingCart, Eye, Trash2, Phone, Mail, MessageSquare, RefreshCw, Loader2 } from '@/components/common/Icons';
import { timeAgo } from '@/lib/utils/dateFilters';
import { formatPrice, buildAbandonedCartWhatsAppURL, buildAbandonedCartEmailURL } from '@/lib/utils/whatsapp';
import { StoreSettings } from '@/lib/types';
import { AbandonedCart } from './AbandonedCartTypes';
import { saveAdminNavContext, getAdminNavContext, restoreAdminNavScrollAndHighlight } from '@/lib/hooks/useAdminNav';

interface AbandonedCartTableProps {
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
  filteredCarts: AbandonedCart[];
  paginatedCarts: AbandonedCart[];
  deleting: string | null;
  isBusy?: boolean;
  selectedCartId: string | null;
  setSelectedCartId: (id: string | null) => void;
  handleDelete: (id: string) => void;
  currentPage: number;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  totalPages: number;
  getStatusBadgeStyles: (cart: AbandonedCart) => string;
  selectedIds?: string[];
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'whatsapp_footer'> | null;
}

export default function AbandonedCartTable({
  loading,
  error,
  onRetry,
  filteredCarts,
  paginatedCarts,
  deleting,
  isBusy = false,
  setSelectedCartId,
  handleDelete,
  currentPage,
  setCurrentPage,
  totalPages,
  getStatusBadgeStyles,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  settings,
}: AbandonedCartTableProps) {
  const router = useRouter();

  const handleOpenCartDetail = (cart: AbandonedCart) => {
    if (typeof window !== 'undefined') {
      const container = document.getElementById('admin-main-content');
      saveAdminNavContext({
        sourceUrl: window.location.pathname + window.location.search,
        currentPage: currentPage,
        scrollPosition: container ? container.scrollTop : window.scrollY,
        lastOpenedId: cart.id,
      });
      sessionStorage.setItem(
        'admin_abandoned_carts_return_url',
        window.location.pathname + window.location.search
      );
      try {
        const cartsMap: Record<string, AbandonedCart> = {};
        filteredCarts.slice(0, 120).forEach((c) => {
          cartsMap[c.id] = c;
        });
        sessionStorage.setItem(
          'admin_active_abandoned_carts_cache',
          JSON.stringify({
            cartIds: filteredCarts.map((c) => c.id),
            carts: cartsMap,
          })
        );
      } catch {}
    }
    router.push(`/admin/abandoned-carts/detail?id=${cart.id}`);
  };

  useEffect(() => {
    if (paginatedCarts.length > 0) {
      const ctx = getAdminNavContext('/admin/abandoned-carts');
      if (ctx?.lastOpenedId) {
        restoreAdminNavScrollAndHighlight('abandoned-cart-row', ctx.lastOpenedId, ctx.scrollPosition);
      }
    }
  }, [paginatedCarts]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#16162a] rounded-b-xl border-x border-b border-gray-200 dark:border-gray-800 shadow-xs p-8 space-y-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-12 bg-gray-100 dark:bg-gray-800/60 rounded-xl animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-[#16162a] rounded-b-xl border-x border-b border-gray-200 dark:border-gray-800 shadow-xs p-10 text-center space-y-3">
        <ShoppingCart className="h-8 w-8 text-gray-400 mx-auto" />
        <p className="text-sm font-bold text-gray-700 dark:text-gray-300">Couldn&apos;t load abandoned carts</p>
        <p className="text-xs text-gray-500">The request failed or timed out.</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 inline-flex items-center gap-2 rounded-xl bg-[#e94560] text-white px-4 py-2 text-xs font-bold cursor-pointer active:scale-95"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  if (filteredCarts.length === 0) {
    return (
      <div className="bg-white dark:bg-[#16162a] rounded-b-xl border-x border-b border-gray-200 dark:border-gray-800 shadow-xs">
        <EmptyState
          icon={<ShoppingCart className="h-8 w-8 text-gray-400" />}
          title="No abandoned carts found"
          description="Carts will appear here when checkout is started but not completed."
        />
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-b-xl border-x border-b border-gray-200 dark:border-gray-800 shadow-xs overflow-hidden transition-colors w-full max-w-full">
      {/* Desktop Table — pure percentage table-fixed widths totaling 100% (zero horizontal scroll or edge clipping) */}
      <div className="hidden md:block w-full overflow-hidden">
        <table className="w-full table-fixed text-left text-sm text-gray-700 dark:text-gray-300">
          <thead className="text-[11.5px] font-semibold text-gray-500 bg-gray-50/50 dark:bg-white/5 border-b border-gray-200 dark:border-gray-800 select-none">
            <tr>
              <th className="py-2.5 px-2 w-[4%] text-center">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  checked={paginatedCarts.length > 0 && paginatedCarts.every((c) => selectedIds.includes(c.id))}
                  onChange={onToggleSelectAll}
                  className="rounded border-gray-300 dark:border-gray-700 text-[#008060] focus:ring-[#008060] cursor-pointer"
                />
              </th>
              <th className="py-2.5 px-2 w-[17%]">Cart / Shopper</th>
              <th className="py-2.5 px-1.5 w-[11%] hidden lg:table-cell">Date</th>
              <th className="py-2.5 px-2 w-[20%]">Contact</th>
              <th className="py-2.5 px-1.5 w-[11%]">Total</th>
              <th className="py-2.5 px-1.5 w-[11%]">Status</th>
              <th className="py-2.5 px-2 w-[15%]">Items</th>
              <th className="py-2.5 px-2 w-[11%] text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {paginatedCarts.map((cart) => {
              const isSelected = selectedIds.includes(cart.id);
              const itemsCount = cart.items.reduce((acc, i) => acc + (i.quantity || 1), 0);
              const hasPhone = Boolean(cart.customerPhone);
              const hasEmail = Boolean(cart.customerEmail);
              const whatsappUrl = hasPhone ? buildAbandonedCartWhatsAppURL(cart, settings) : '';
              const emailUrl = hasEmail ? buildAbandonedCartEmailURL(cart, settings) : '';

              return (
                <tr
                  key={cart.id}
                  id={`abandoned-cart-row-${cart.id}`}
                  onClick={() => handleOpenCartDetail(cart)}
                  className={`hover:bg-gray-50/60 dark:hover:bg-white/3 transition-colors cursor-pointer align-middle ${
                    isSelected ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                  }`}
                >
                  <td className="py-2.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={isBusy}
                    onChange={() => onToggleSelect?.(cart.id)}
                      className="rounded border-gray-300 dark:border-gray-700 text-[#008060] focus:ring-[#008060] cursor-pointer"
                    />
                  </td>

                  <td className="py-2.5 px-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="font-bold text-gray-900 dark:text-white truncate text-[12.5px] leading-tight">
                        {cart.customerName || 'Anonymous Shopper'}
                      </p>
                      {(cart.notes || (cart.statusLogs || []).some((l) => l.type === 'staff_note')) && (
                        <span
                          title={cart.notes || (cart.statusLogs || []).find((l) => l.type === 'staff_note')?.notes || 'Note attached'}
                          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 border border-blue-500/30 shrink-0"
                        >
                          <MessageSquare className="w-2.5 h-2.5 stroke-[2.2]" />
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-gray-400 font-mono truncate mt-0.5">
                      ID: {cart.sessionId.replace('cs_', '').slice(0, 10)}
                    </p>
                  </td>

                  <td className="py-2.5 px-1.5 whitespace-nowrap hidden lg:table-cell min-w-0">
                    <div className="text-[11.5px] text-gray-700 dark:text-gray-300 leading-tight truncate">
                      {new Date(cart.lastActivity).toLocaleDateString()}
                    </div>
                    <span className="text-[10px] text-gray-400 font-medium block mt-0.5 truncate">
                      {timeAgo(cart.lastActivity)}
                    </span>
                  </td>

                  <td className="py-2.5 px-2 min-w-0" onClick={(e) => e.stopPropagation()}>
                    <div className="min-w-0 space-y-0.5">
                      {cart.customerPhone ? (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline max-w-full truncate"
                          title="Contact via WhatsApp"
                        >
                          <Phone className="h-3 w-3 stroke-[2.2] shrink-0" />
                          <span className="truncate">{cart.customerPhone}</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-gray-400 italic block truncate">No phone</span>
                      )}
                      {cart.customerEmail && (
                        <a
                          href={emailUrl}
                          className="block text-[10.5px] text-indigo-600 dark:text-indigo-400 hover:underline truncate max-w-full"
                          title="Send recovery email"
                        >
                          {cart.customerEmail}
                        </a>
                      )}
                    </div>
                  </td>

                  <td className="py-2.5 px-1.5 whitespace-nowrap min-w-0">
                    <span className="font-bold text-gray-900 dark:text-white text-[12.5px] leading-tight block truncate">
                      {formatPrice(cart.subtotal)}
                    </span>
                    <span className="text-[10px] text-gray-400 block font-medium mt-0.5 truncate">
                      {itemsCount} {itemsCount === 1 ? 'item' : 'items'}
                    </span>
                  </td>

                  <td className="py-2.5 px-1.5 min-w-0">
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border truncate max-w-full ${getStatusBadgeStyles(cart)}`}>
                      {cart.orderPlaced ? 'Recovered' : hasPhone ? 'Recoverable' : 'Anonymous'}
                    </span>
                  </td>

                  <td className="py-2.5 px-2 min-w-0">
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCartId(cart.id);
                        }}
                        className="p-1 rounded-md text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5 transition-colors shrink-0 cursor-pointer"
                        title="Quick View Cart"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <span className="text-[11.5px] text-gray-700 dark:text-gray-300 font-medium truncate min-w-0">
                        {cart.items[0]?.product?.name || cart.items[0]?.name || 'Item'}
                        {cart.items.length > 1 ? ` +${cart.items.length - 1}` : ''}
                      </span>
                    </div>
                  </td>

                  <td className="py-2.5 px-2 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center justify-end gap-1">
                      {hasPhone && (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 transition-colors shrink-0"
                          title="Direct WhatsApp Recovery"
                        >
                          <Phone className="h-3 w-3" />
                        </a>
                      )}
                      {hasEmail && (
                        <a
                          href={emailUrl}
                          className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 transition-colors shrink-0"
                          title="Direct Email Recovery"
                        >
                          <Mail className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(cart.id)}
                        disabled={isBusy || deleting === cart.id}
                        aria-busy={deleting === cart.id || undefined}
                        className="w-6 h-6 inline-flex items-center justify-center rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all disabled:opacity-50 shrink-0 cursor-pointer active:scale-90"
                        title="Delete cart"
                      >
                        {deleting === cart.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Native Card List (< md) — Zero horizontal scroll */}
      <div className="md:hidden divide-y divide-gray-100 dark:divide-gray-800/60 w-full">
        {paginatedCarts.map((cart) => {
          const isSelected = selectedIds.includes(cart.id);
          const itemsCount = cart.items.reduce((acc, i) => acc + (i.quantity || 1), 0);
          const hasPhone = Boolean(cart.customerPhone);
          const hasEmail = Boolean(cart.customerEmail);
          const whatsappUrl = hasPhone ? buildAbandonedCartWhatsAppURL(cart, settings) : '';
          const emailUrl = hasEmail ? buildAbandonedCartEmailURL(cart, settings) : '';

          return (
            <div
              key={cart.id}
              id={`abandoned-cart-row-m-${cart.id}`}
              onClick={() => handleOpenCartDetail(cart)}
              className={`p-3.5 space-y-2.5 cursor-pointer active:bg-gray-50/80 dark:active:bg-white/5 transition-colors w-full overflow-hidden ${
                isSelected ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
              }`}
            >
              {/* Top row: Shopper + Status + Checkbox */}
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-[13px] text-gray-900 dark:text-white truncate">
                      {cart.customerName || 'Anonymous Shopper'}
                    </span>
                    {(cart.notes || (cart.statusLogs || []).some((l) => l.type === 'staff_note')) && (
                      <span
                        title={cart.notes || (cart.statusLogs || []).find((l) => l.type === 'staff_note')?.notes || 'Note attached'}
                        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 border border-blue-500/30 shrink-0"
                      >
                        <MessageSquare className="w-2.5 h-2.5 stroke-[2.2]" />
                      </span>
                    )}
                    <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase border ${getStatusBadgeStyles(cart)}`}>
                      {cart.orderPlaced ? 'Recovered' : hasPhone ? 'Recoverable' : 'Anonymous'}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-gray-400 font-mono truncate mt-0.5">
                    ID: {cart.sessionId.replace('cs_', '').slice(0, 10)} · {timeAgo(cart.lastActivity)}
                  </div>
                </div>
                <div onClick={(e) => e.stopPropagation()} className="shrink-0 pt-0.5">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={isBusy}
                    onChange={() => onToggleSelect?.(cart.id)}
                    className="rounded border-gray-300 dark:border-gray-700 text-[#008060] h-4 w-4 cursor-pointer"
                  />
                </div>
              </div>

              {/* Contact Row */}
              {(hasPhone || hasEmail) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0" onClick={(e) => e.stopPropagation()}>
                  {hasPhone && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <Phone className="h-3 w-3 shrink-0" />
                      <span>{cart.customerPhone}</span>
                    </a>
                  )}
                  {hasEmail && (
                    <a
                      href={emailUrl}
                      className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline truncate max-w-full"
                    >
                      {cart.customerEmail}
                    </a>
                  )}
                </div>
              )}

              {/* Bottom row: Item snippet + Subtotal + Quick Actions */}
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-gray-800/60 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCartId(cart.id);
                    }}
                    className="p-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 shrink-0"
                    title="Quick View Cart"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium text-gray-700 dark:text-gray-300 truncate">
                      {cart.items[0]?.product?.name || cart.items[0]?.name || 'Item'}
                      {cart.items.length > 1 ? ` +${cart.items.length - 1}` : ''}
                    </p>
                    <p className="text-[11px] font-black text-gray-900 dark:text-white">
                      {formatPrice(cart.subtotal)} · {itemsCount} {itemsCount === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {hasPhone && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
                      title="Direct WhatsApp Recovery"
                    >
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {hasEmail && (
                    <a
                      href={emailUrl}
                      className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400"
                      title="Direct Email Recovery"
                    >
                      <Mail className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(cart.id)}
                    disabled={isBusy || deleting === cart.id}
                    aria-busy={deleting === cart.id || undefined}
                    className="p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-90"
                    title="Delete cart"
                  >
                    {deleting === cart.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-white/2 text-xs">
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] font-bold text-gray-700 dark:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-2xs"
          >
            Previous
          </button>
          <span className="font-semibold text-gray-500 dark:text-gray-400">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] font-bold text-gray-700 dark:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-2xs"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
