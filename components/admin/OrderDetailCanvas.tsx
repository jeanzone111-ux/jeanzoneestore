'use client';

import React from 'react';
import {
  ArrowLeft,
  Package,
  Clock,
  ClipboardList,
  ChevronDown,
  Edit,
  Check,
  MoreHorizontal,
  Trash2,
  X,
  ExternalLink,
  Loader2
} from '@/components/common/Icons';
import { Order, StoreSettings } from '@/lib/types';
import { formatPrice, buildOrderEmailURL } from '@/lib/utils/whatsapp';
import { getItemVariant, getItemImageUrl } from '@/lib/utils/formatVariant';
import OrderEditor from './OrderEditor';
import { useOrderDetailState, OrderCustomerCard, OrderStatusBadge } from './order-detail';
import { isOrderFulfilled, isOrderUnfulfilled } from '@/components/admin/order-log/orderLogUtils';
import TableThumbnail from '@/components/admin/TableThumbnail';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import LiveCourierBadge from './order-detail/LiveCourierBadge';
import { StructuredNotesList } from '@/components/admin/shared/StructuredNotesList';
import { extractCouponCodeFromNotes } from '@/lib/pricing/discounts';
import Link from 'next/link';
import { invalidateOrdersCache } from '@/components/admin/order-log/ordersCache';
import { notifyAdminCountsChanged } from '@/lib/utils/adminCountsSync';
import ActionMenu from '@/components/admin/shared/ActionMenu';

interface OrderDetailCanvasProps {
  order: Order;
  settings: StoreSettings;
}

export default function OrderDetailCanvas({ order: initialOrder, settings }: OrderDetailCanvasProps) {
  const state = useOrderDetailState(initialOrder);
  const {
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
    handleTouchStart,
    handleTouchEnd,
    handleTouchCancel,
    paymentMethod, isPaid,
    staffNoteInput, setStaffNoteInput,
    isEditingCustomer, setIsEditingCustomer,
    isEditingNotes, setIsEditingNotes,
    editCustomerName, setEditCustomerName,
    editCustomerPhone, setEditCustomerPhone,
    isEditingTracking, setIsEditingTracking,
    trackingNumber, setTrackingNumber,
    courierName, setCourierName,
    trackingUrl, setTrackingUrl,
    editingCommentId, setEditingCommentId,
    editingCommentText, setEditingCommentText,
    editAddress, setEditAddress,
    editApt, setEditApt,
    editCity, setEditCity,
    editPostal, setEditPostal,
    editContact, setEditContact,
    editPayment, setEditPayment,
    editOtherNotes, setEditOtherNotes,
    handleSaveNotes,
    handleSaveCustomer,
    handleStatusChange,
    handleSetPayment,
    handleSetFulfillment,
    handleMoveToTrash,
    handleCancelShipment,
    handleSaveStaffNote,
    handleUpdateTracking,
    handleDeleteTimelineComment,
    handleUpdateTimelineComment
  } = state;

  const safeFormatOrderDate = (dateVal: string | undefined | null) => {    if (!dateVal) return 'Recently';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return 'Recently';
    try {
      const datePart = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'Asia/Karachi',
      }).format(d);
      const timePart = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Karachi',
      }).format(d).toLowerCase();
      return `${datePart} at ${timePart}`;
    } catch {
      return d.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' });
    }
  };

  const safeFormatLogDate = (dateVal: string | undefined | null) => {
    if (!dateVal) return '';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-PK', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Karachi',
      }).format(d);
    } catch {
      return d.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' });
    }
  };

  // Trigger element the shared ActionMenu dropdown anchors under (desktop or mobile button).
  const [moreAnchorEl, setMoreAnchorEl] = React.useState<HTMLElement | null>(null);

  /**
   * ONE shared action list (SSOT) rendered by the single `ActionMenu` below, for
   * both the desktop "More actions" and mobile "More" buttons — anchored
   * dropdown right under the button (never a blocking popup) with a spinner on
   * the tapped row while an async action runs.
   */
  const moreActionItems = [
    { label: 'Book at PostEx', sectionLabel: 'Fulfillment', onClick: () => router.push(`/admin/orders/postex-booking?id=${order.id}`) },
    { label: 'Mark as Pending', tone: 'warning' as const, onClick: () => handleStatusChange('pending') },
    { label: 'Mark as Confirmed', tone: 'info' as const, onClick: () => handleStatusChange('confirmed') },
    { label: 'Mark as Shipped', tone: 'purple' as const, onClick: () => handleStatusChange('shipped') },
    { label: 'Mark as Delivered', tone: 'success' as const, onClick: () => handleStatusChange('delivered') },
    { label: 'Mark as Cancelled', tone: 'danger' as const, onClick: () => handleStatusChange('cancelled') },
    order.tracking_number
      ? { label: 'Cancel Shipment', tone: 'warning' as const, divider: true, disabled: isUpdating, onClick: handleCancelShipment }
      : null,
    { label: 'Move to Trash', tone: 'danger' as const, divider: true, onClick: handleMoveToTrash },
  ];

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      className="max-w-full sm:max-w-6xl mx-auto flex flex-col gap-3 sm:gap-4 pb-20 font-sans w-full touch-pan-y"
      aria-busy={isNavigatingOrder || isUpdating}
    >

      {/* Shared "More actions" anchored dropdown. One instance serves both header breakpoints. */}
      <ActionMenu
        open={isDropdownOpen}
        onClose={() => setIsDropdownOpen(false)}
        title={`More actions — ${order.order_number}`}
        anchorEl={moreAnchorEl}
        items={moreActionItems}
      />

      {/* Detail Topbar - Executive Shopify Polaris Style (Hidden when editing order to eliminate duplicate headers) */}
      {!isEditingOrder && (
        <div
          className="sticky top-0 z-30 bg-slate-50 dark:bg-[#0c0c16] -mt-3 sm:-mt-4 pt-3 sm:pt-4 pb-2 border-b border-gray-200 dark:border-white/10 -mx-3 sm:-mx-4 md:-mx-5 px-3 sm:px-4 md:px-5 flex flex-col gap-1.5 sm:gap-2 shadow-xs"
        >
        {/* DESKTOP (sm+): 1 Single Sleek 40px Row with Everything Aligned */}
        <div className="hidden sm:flex items-center justify-between gap-3 min-w-0 h-9">
          {/* Left: Back + Package Icon + Order Number + Status Badges + Divider + Date */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => {
                if (isEditingOrder) {
                  handleCloseEditOrder();
                  return;
                }
                if (typeof window !== 'undefined') {
                  const returnUrl = sessionStorage.getItem('admin_orders_return_url');
                  if (returnUrl) {
                    router.push(returnUrl);
                    return;
                  }
                  if (window.history.length > 1) {
                    router.back();
                    return;
                  }
                }
                router.push('/admin/orders');
              }}
              className="p-1 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors shrink-0"
              title={isEditingOrder ? "Back to order detail" : "Back to orders"}
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-gray-400 dark:text-gray-500 shrink-0">
                <Package className="h-4 w-4" />
              </span>
              <span className="text-lg font-black text-gray-900 dark:text-white leading-none tracking-tight whitespace-nowrap">
                {order.order_number}
              </span>
              {order.channel === 'pos' && (
                <span
                  title={order.pos_invoice_number ? `POS invoice: ${order.pos_invoice_number}` : 'Source: POS'}
                  className="inline-flex items-center rounded-[4px] bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/25 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide shrink-0"
                >
                  POS{order.pos_invoice_number ? ` · ${order.pos_invoice_number}` : ''}
                </span>
              )}
            </div>

            {/* Inline Status Badges */}
            <div className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              {isPaid ? (
                <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 rounded-[5px] px-1.5 py-0.5 text-[10px] font-semibold leading-tight">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  Paid
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 rounded-[5px] px-1.5 py-0.5 text-[10px] font-semibold leading-tight">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                  Unpaid
                </span>
              )}

              <OrderStatusBadge
                status={order.status}
                isUpdating={isUpdating}
                size="sm"
              />
            </div>

            <span className="text-gray-300 dark:text-gray-700">|</span>

            {/* Muted Date on Desktop */}
            <span suppressHydrationWarning className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {safeFormatOrderDate(order.created_at)} from Online Store
            </span>
          </div>

          {/* Right: Pagination + Edit + Print + More Actions */}
          <div className="flex items-center gap-2 shrink-0 ml-auto print:hidden">
            {/* Desktop Pagination */}
            <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden bg-white dark:bg-[#16162a] shadow-2xs">
              <button
                onClick={handleNavigatePrev}
                disabled={!prevOrderId || isNavigatingOrder}
                className="w-7 h-7 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed border-r border-gray-200 dark:border-gray-800 text-xs font-bold transition-colors cursor-pointer"
                title={prevOrderId ? "Previous order (←)" : "No previous order"}
                aria-label="Previous order"
              >
                {isNavigatingOrder && navDirection === 'prev' ? (
                  <span className="h-3 w-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>&larr;</>
                )}
              </button>
              {currentIndexDisplay && (
                <span suppressHydrationWarning className="px-2 h-7 flex items-center justify-center text-[10.5px] font-bold text-gray-600 dark:text-gray-300 border-r border-gray-200 dark:border-gray-800 select-none whitespace-nowrap bg-gray-50/50 dark:bg-white/[0.02]">
                  {currentIndexDisplay}
                </span>
              )}
              <button
                onClick={handleNavigateNext}
                disabled={!nextOrderId || isNavigatingOrder}
                className="w-7 h-7 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed text-xs font-bold transition-colors cursor-pointer"
                title={nextOrderId ? "Next order (→)" : "No next order"}
                aria-label="Next order"
              >
                {isNavigatingOrder && navDirection === 'next' ? (
                  <span className="h-3 w-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>&rarr;</>
                )}
              </button>
            </div>

            <button
              onClick={isEditingOrder ? handleCloseEditOrder : handleOpenEditOrder}
              className="px-2.5 h-7 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 text-xs font-bold shadow-2xs transition-colors whitespace-nowrap cursor-pointer flex items-center"
            >
              {isEditingOrder ? 'Cancel Edit' : 'Edit'}
            </button>

            <button
              onClick={() => window.print()}
              className="px-2.5 h-7 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 text-xs font-bold shadow-2xs transition-colors whitespace-nowrap cursor-pointer flex items-center"
            >
              Print
            </button>

            {/* More Actions — shared anchored dropdown (never a modal popup) */}
            <button
              type="button"
              onClick={(e) => {
                const el = e.currentTarget;
                setMoreAnchorEl(el);
                setIsDropdownOpen((open) => {
                  if (open && moreAnchorEl === el) return false;
                  return true;
                });
              }}
              aria-haspopup="menu"
              aria-expanded={isDropdownOpen}
              className="px-2.5 h-7 rounded-lg bg-[#f6f6f7] dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-700 hover:bg-gray-200 text-xs font-bold shadow-2xs transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95"
              title="More actions"
            >
              <span>More actions</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
          </div>
        </div>

        {/* MOBILE (<sm): Smart 2-Row Ultra-Compact Header (~50px total) */}
        <div className="sm:hidden flex flex-col gap-1.5">
          {/* Row 1: Back + ID (Left) | Edit + Print + More (Right) */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => {
                  if (isEditingOrder) {
                    handleCloseEditOrder();
                    return;
                  }
                  if (typeof window !== 'undefined') {
                    const returnUrl = sessionStorage.getItem('admin_orders_return_url');
                    if (returnUrl) {
                      router.push(returnUrl);
                      return;
                    }
                    if (window.history.length > 1) {
                      router.back();
                      return;
                    }
                  }
                  router.push('/admin/orders');
                }}
                className="p-1 -ml-1 text-gray-500 hover:text-gray-800 transition-colors shrink-0"
                title={isEditingOrder ? "Back to order detail" : "Back to orders"}
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>

              <span className="text-base font-black text-gray-900 dark:text-white leading-none whitespace-nowrap">
                {order.order_number}
              </span>
            </div>

            {/* Quick Actions Right */}
            <div className="flex items-center gap-1 shrink-0 print:hidden">
              <button
                onClick={isEditingOrder ? handleCloseEditOrder : handleOpenEditOrder}
                className="px-2.5 h-6 rounded-md bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 text-[11px] font-bold shadow-2xs cursor-pointer flex items-center active:scale-95 transition-all"
              >
                {isEditingOrder ? 'Cancel' : 'Edit'}
              </button>
              <button
                onClick={() => window.print()}
                className="px-2.5 h-6 rounded-md bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 text-[11px] font-bold shadow-2xs cursor-pointer flex items-center active:scale-95 transition-all"
              >
                Print
              </button>
              <button
                type="button"
                onClick={(e) => {
                  const el = e.currentTarget;
                  setMoreAnchorEl(el);
                  setIsDropdownOpen((open) => {
                    if (open && moreAnchorEl === el) return false;
                    return true;
                  });
                }}
                aria-haspopup="menu"
                aria-expanded={isDropdownOpen}
                className="px-2.5 h-6 rounded-md bg-[#f6f6f7] dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-700 text-[11px] font-bold shadow-2xs flex items-center gap-0.5 cursor-pointer active:scale-95 transition-all"
                title="More actions"
              >
                <span>More</span>
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>
            </div>
          </div>

          {/* Row 2: Status Badges & Date (Left) | Pagination Switcher (Right) */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            {/* Status Badges & Date */}
            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
              {isPaid ? (
                <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200/80 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-tight shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  Paid
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-tight shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                  Unpaid
                </span>
              )}
              <OrderStatusBadge
                status={order.status}
                isUpdating={isUpdating}
                size="sm"
              />
              <span suppressHydrationWarning className="text-[10.5px] text-gray-400 dark:text-gray-500 truncate ml-0.5">
                {safeFormatOrderDate(order.created_at)}
              </span>
            </div>

            {/* Pagination Switcher */}
            <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-md overflow-hidden bg-white dark:bg-[#16162a] shadow-2xs shrink-0 ml-auto">
              <button
                onClick={handleNavigatePrev}
                disabled={!prevOrderId || isNavigatingOrder}
                className="w-6 h-6 flex items-center justify-center text-gray-600 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed border-r border-gray-200 text-xs font-bold transition-colors cursor-pointer"
                title={prevOrderId ? "Previous order (←)" : "No previous order"}
                aria-label="Previous order"
              >
                {isNavigatingOrder && navDirection === 'prev' ? (
                  <span className="h-2.5 w-2.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>&larr;</>
                )}
              </button>
              {currentIndexDisplay && (
                <span suppressHydrationWarning className="px-1.5 h-6 flex items-center justify-center text-[10px] font-bold text-gray-600 border-r border-gray-200 select-none whitespace-nowrap bg-gray-50/50">
                  {currentIndexDisplay}
                </span>
              )}
              <button
                onClick={handleNavigateNext}
                disabled={!nextOrderId || isNavigatingOrder}
                className="w-6 h-6 flex items-center justify-center text-gray-600 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed text-xs font-bold transition-colors cursor-pointer"
                title={nextOrderId ? "Next order (→)" : "No next order"}
                aria-label="Next order"
              >
                {isNavigatingOrder && navDirection === 'next' ? (
                  <span className="h-2.5 w-2.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>&rarr;</>
                )}
              </button>
            </div>
          </div>
        </div>
        {(isNavigatingOrder || isUpdating) && (
          /* Visible pending indicator — a still screen reads as "button kaam nahi kar raha".
             Reuses the shared `indeterminate` keyframe (app/globals.css) so motion is
             identical everywhere, and collapses to a solid bar with reduced motion. */
          <div
            role="progressbar"
            aria-label={isNavigatingOrder ? 'Loading order' : 'Saving changes'}
            className="h-[3px] w-full bg-gray-200/70 dark:bg-gray-800 overflow-hidden rounded-full"
          >
            <div className="h-full w-1/3 bg-[#e94560] rounded-full animate-[indeterminate_1.2s_ease-in-out_infinite] motion-reduce:animate-none motion-reduce:w-full" />
          </div>
        )}
      </div>
      )}

      {isEditingOrder ? (
        <OrderEditor
          order={order}
          settings={settings}
          products={allProducts}
          onSave={(updated) => {
            setOrder(updated);
            invalidateOrdersCache();
            notifyAdminCountsChanged();
            handleCloseEditOrder();
          }}
          onCancel={handleCloseEditOrder}
        />
      ) : (
        <div
          key={`${order.id}-${orderSwapAnimation?.id ?? 0}`}
          className={`grid grid-cols-1 lg:grid-cols-[1fr_310px] gap-3 sm:gap-4 items-start transition-opacity duration-150 ${
            orderSwapAnimation
              ? orderSwapAnimation.dir === 'prev'
                ? 'order-swap-prev'
                : orderSwapAnimation.dir === 'next'
                  ? 'order-swap-next'
                  : 'order-swap-fade'
              : ''
          } ${isNavigatingOrder ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <div className="flex flex-col gap-3 sm:gap-4">
            {/* Products Card - High Density Native App Style */}
            <div className="bg-white dark:bg-[#16162a] rounded-xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
              <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-gray-200 dark:border-gray-800 flex justify-between items-center bg-white dark:bg-[#16162a]">
                <OrderStatusBadge
                  status={order.status}
                  isUpdating={isUpdating}
                  itemCount={order.items.length}
                  size="md"
                />
              </div>

              {/* Items List - Compact High Density so multiple products fit easily on mobile */}
              {order.items.map((item, idx) => {
                const variantDetails = getItemVariant(item);
                const displayImage = getItemImageUrl(item);

                return (
                  <div key={idx} className="flex items-center sm:items-start gap-2.5 sm:gap-3.5 px-3 py-2 sm:px-4 sm:py-3 border-b border-gray-100 dark:border-gray-800/80 bg-white dark:bg-[#16162a] last:border-b-0">
                    <TableThumbnail
                      url={displayImage || null}
                      alt=""

                      onPreview={(url) => setLightboxImage(url)}
                      className="w-11 h-11 sm:w-13 sm:h-13 rounded-lg flex-shrink-0"
                      quantity={item.quantity}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-1.5">
                        <span className="text-xs sm:text-[13.5px] font-bold text-gray-900 dark:text-white leading-snug line-clamp-1 sm:line-clamp-2 select-text">
                          {item.product?.name || 'Product'}
                        </span>
                        {item.product?.id?.startsWith('custom-') ? (
                          <span className="shrink-0 mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            CUSTOM
                          </span>
                        ) : item.product?.id ? (
                          <a
                            href={`/admin/products/${item.product.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center p-0.5 text-blue-600/70 hover:text-blue-600 dark:text-blue-400/70 dark:hover:text-blue-400 transition-colors shrink-0 mt-0.5 cursor-pointer"
                            title="Open product in editor (new tab)"
                            aria-label={`Open ${item.product?.name || 'product'} in editor (new tab)`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : null}
                      </div>

                      {/* Variant Chips, Quantity & Pricing in compact aligned row */}
                      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-0.5 sm:mt-1">
                        {variantDetails.chips.length > 0 && variantDetails.chips.map((chip, cIdx) => (
                          <span
                            key={cIdx}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] sm:text-[11px] font-semibold border ${chip.label.toLowerCase() === 'size'
                                ? 'bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800/60 font-bold'
                                : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200/70 dark:border-gray-700/60'
                              }`}
                          >
                            {chip.colorHex && (
                              <span
                                className="w-2 h-2 rounded-full border border-black/15 shadow-2xs shrink-0"
                                style={{ backgroundColor: chip.colorHex }}
                              />
                            )}
                            <span className="text-gray-500 dark:text-gray-400 font-normal">{chip.label}:</span>
                            <span className="font-bold">{chip.value}</span>
                          </span>
                        ))}

                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] sm:text-[11px] font-semibold bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-300 border border-gray-200/60 dark:border-gray-800">
                          <span className="text-gray-400 font-normal">Qty:</span>
                          <span className="font-bold text-gray-900 dark:text-white">{item.quantity}</span>
                        </span>

                        {item.quantity > 1 && (
                          <span className="text-[10px] sm:text-[11px] text-gray-400 dark:text-gray-500">
                            ({formatPrice(item.unit_price, settings.currency_symbol)} ea)
                          </span>
                        )}

                        {variantDetails.sku && (
                          <span className="text-[9.5px] sm:text-[10px] font-mono text-gray-400 dark:text-gray-500 bg-gray-50 dark:bg-gray-800/50 px-1 py-0.2 rounded">
                            SKU: {variantDetails.sku}
                          </span>
                        )}
                      </div>

                      {/* Modifiers if any */}
                      {item.selected_modifiers && item.selected_modifiers.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-0.5 text-[10px] text-gray-500">
                          {item.selected_modifiers.map((m, mIdx) => (
                            <span key={mIdx} className="bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 px-1 py-0.2 rounded border border-amber-200 dark:border-amber-900/40">
                              +{m.name} ({formatPrice(m.price, settings.currency_symbol)})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="font-bold text-xs sm:text-sm text-gray-900 dark:text-white text-right shrink-0 whitespace-nowrap pl-2">
                      {formatPrice(item.total, settings.currency_symbol)}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden p-4">
              <div className="flex justify-between py-1.5 text-[13px] text-gray-600 dark:text-gray-400">
                <span>Subtotal</span>
                <span>{formatPrice(order.subtotal ?? Math.max(0, (order.total || 0) - (order.shipping_amount || 0) + (order.discount_amount || 0)), settings.currency_symbol)}</span>
              </div>
              {(order.discount_amount ?? 0) > 0 && (() => {
                const couponCode = (order.discount_code || extractCouponCodeFromNotes(order.notes) || '').trim().toUpperCase();
                return (
                  <div className="flex justify-between py-1.5 text-[13px] text-emerald-600 dark:text-emerald-400">
                    {couponCode ? (
                      <Link
                        href={`/admin/orders?coupon=${encodeURIComponent(couponCode)}&timeRange=all`}
                        className="font-bold underline decoration-dotted underline-offset-2 hover:text-emerald-800 dark:hover:text-emerald-200 transition-colors pressable"
                        title={`View all orders using ${couponCode}`}
                      >
                        Discount ({couponCode})
                      </Link>
                    ) : (
                      <span>Discount</span>
                    )}
                    <span>−{formatPrice(order.discount_amount || 0, settings.currency_symbol)}</span>
                  </div>
                );
              })()}
              {(order.discount_amount ?? 0) < 0 && (
                <div className="flex justify-between py-1.5 text-[13px] text-indigo-600 dark:text-indigo-400">
                  <span>Extra Amount</span>
                  <span>+{formatPrice(Math.abs(order.discount_amount || 0), settings.currency_symbol)}</span>
                </div>
              )}
              {(() => {
                const recordedShipping = order.shipping_amount !== undefined ? Number(order.shipping_amount) : 0;
                const calculatedDifference = Math.max(0, Math.round(((order.total || 0) - (order.subtotal || 0) + (order.discount_amount || 0)) * 100) / 100);
                const displayShipping = recordedShipping > 0 ? recordedShipping : calculatedDifference;
                const shippingLabel = order.shipping_method_name ? ` (${order.shipping_method_name})` : '';

                return (
                  <div className="flex justify-between py-1.5 text-[13px] text-gray-600 dark:text-gray-400">
                    <span>Shipping{shippingLabel}</span>
                    <span className={displayShipping > 0 ? 'font-medium text-gray-900 dark:text-white' : ''}>
                      {formatPrice(displayShipping, settings.currency_symbol)}
                    </span>
                  </div>
                );
              })()}
              {(order.refund_amount ?? 0) > 0 && (
                <div className="flex justify-between py-1.5 text-[13px] text-red-500">
                  <span>Refunded</span>
                  <span>−{formatPrice(order.refund_amount || 0, settings.currency_symbol)}</span>
                </div>
              )}
              <div className="flex justify-between py-2 mt-1 border-t border-gray-200 dark:border-gray-800 text-[13.5px]">
                <span className="font-bold">Total</span>
                <span className="font-bold">{formatPrice(order.total, settings.currency_symbol)}</span>
              </div>
            </div>

            {/* Payment & fulfillment status + actions (real columns, not notes-derived) */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-4 print:hidden">
              {/* Payment Section */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-bold text-gray-800 dark:text-gray-200">Payment</span>
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${order.payment_status === 'paid'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                      : order.payment_status === 'refunded'
                        ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-400 dark:border-red-500/30'
                        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30'
                    }`}>
                    {(order.payment_status || 'unpaid').toUpperCase()}
                  </span>
                </div>

                {/* Action buttons: smart-fit on desktop, proportional on mobile */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {order.payment_status !== 'paid' && (
                    <button
                      type="button"
                      onClick={() => handleSetPayment('paid')}
                      disabled={isUpdating}
                      aria-busy={isPending('payment:paid') || undefined}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold cursor-pointer active:scale-95 transition-all shadow-xs whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isPending('payment:paid') ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      {isPending('payment:paid') ? 'Updating...' : 'Mark as Paid'}
                    </button>
                  )}
                  {order.payment_status === 'paid' && (
                    <button
                      type="button"
                      onClick={() => handleSetPayment('unpaid')}
                      disabled={isUpdating}
                      aria-busy={isPending('payment:unpaid') || undefined}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 text-[12px] font-bold cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-95 transition-all whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isPending('payment:unpaid') && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {isPending('payment:unpaid') ? 'Updating...' : 'Mark Unpaid'}
                    </button>
                  )}
                  {order.payment_status !== 'refunded' && (
                    <button
                      type="button"
                      onClick={() => handleSetPayment('refunded')}
                      disabled={isUpdating}
                      aria-busy={isPending('payment:refunded') || undefined}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 text-[12px] font-bold cursor-pointer hover:bg-red-50 dark:hover:bg-red-500/10 active:scale-95 transition-all whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {isPending('payment:refunded') && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {isPending('payment:refunded') ? 'Updating...' : 'Refunded'}
                    </button>
                  )}
                </div>
              </div>

              <div className="border-t border-gray-100 dark:border-gray-800/80" />

              {/* Fulfillment Section */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-bold text-gray-800 dark:text-gray-200">Fulfillment</span>
                    {pendingKey?.startsWith('fulfillment:') ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-slate-800 text-white border-slate-700 inline-flex items-center gap-1.5">
                        <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                        UPDATING...
                      </span>
                    ) : (() => {
                        const isFulfilled = order.fulfillment_status === 'fulfilled' || ['shipped', 'out_for_delivery', 'delivered'].includes(order.status);
                        return (
                          <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${isFulfilled
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                              : 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700'
                            }`}>
                            {isFulfilled ? 'FULFILLED' : 'UNFULFILLED'}
                          </span>
                        );
                      })()}
                  </div>

                  {/* Action buttons: smart-fit on desktop, proportional on mobile */}
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => router.push(`/admin/orders/postex-booking?id=${order.id}`)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2c6ecb] hover:bg-[#20549c] text-white text-[12px] font-bold cursor-pointer active:scale-95 transition-all shadow-xs whitespace-nowrap"
                      title="Book or manage courier at PostEx"
                    >
                      <Package className="w-3.5 h-3.5" />
                      Book at PostEx
                    </button>
                    {(() => {
                      const isFulfilled = order.fulfillment_status === 'fulfilled' || ['shipped', 'out_for_delivery', 'delivered'].includes(order.status);
                      return (
                        <button
                          type="button"
                          onClick={() => handleSetFulfillment(isFulfilled ? 'unfulfilled' : 'fulfilled')}
                          disabled={isUpdating}
                          aria-busy={pendingKey?.startsWith('fulfillment:') || undefined}
                          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer active:scale-95 transition-all shadow-xs whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed ${isFulfilled
                              ? 'border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                              : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            }`}
                        >
                          {pendingKey?.startsWith('fulfillment:') ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          {pendingKey?.startsWith('fulfillment:')
                            ? 'Updating...'
                            : isFulfilled
                              ? 'Mark Unfulfilled'
                              : 'Mark Fulfilled'}
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {/* Dedicated Courier Tracking Box (When tracking number exists) */}
                {order.tracking_number && (
                  <LiveCourierBadge
                    trackingNumber={order.tracking_number}
                    courierName={order.courier_name}
                    orderStatus={order.status}
                    orderNumber={order.order_number}
                    customerPhone={order.customer_phone}
                    accessToken={order.access_token}
                    variant="card"
                  />
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-4 print:hidden">
              <div className="text-[13.5px] font-bold">Timeline</div>
              <div className="flex items-start gap-2.5">
                <textarea
                  value={staffNoteInput}
                  onChange={(e) => setStaffNoteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (staffNoteInput.trim() && !isUpdating) {
                        handleSaveStaffNote();
                      }
                    }
                  }}
                  placeholder="Leave a comment... (Enter to post, Shift+Enter for new line)"
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-xs text-gray-900 dark:text-white"
                />
                {staffNoteInput.trim() && (
                  <button
                    type="button"
                    onClick={handleSaveStaffNote}
                    disabled={isUpdating}
                    aria-busy={isPending('comment-add') || undefined}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isPending('comment-add') && <Loader2 className="h-3 w-3 animate-spin" />}
                    Post
                  </button>
                )}
              </div>

              {/* Timeline entries (newest first) */}
              <div className="space-y-3">
                {(!order.status_logs || order.status_logs.length === 0) ? (
                  <p className="text-xs text-gray-400">No activity yet.</p>
                ) : (
                  [...order.status_logs].reverse().map((log) => {
                    const isComment = log.type === 'staff_note';
                    const isEditing = editingCommentId === log.id;
                    return (
                      <div key={log.id} className="flex items-start gap-2.5">
                        <div className={`mt-0.5 h-6 w-6 shrink-0 rounded-full flex items-center justify-center ${
                          isComment
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                        }`}>
                          <Clock className="h-3 w-3" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-xs font-bold ${
                              isComment
                                ? 'text-blue-700 dark:text-blue-300'
                                : 'text-gray-900 dark:text-white'
                            }`}>{log.message}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] text-gray-400 whitespace-nowrap">
                                {safeFormatLogDate(log.created_at)}
                              </span>
                              {isComment && !isEditing && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingCommentId(log.id); setEditingCommentText(log.notes || ''); }}
                                    disabled={isUpdating}
                                    className="text-gray-400 hover:text-blue-600 cursor-pointer active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                                    title="Edit comment"
                                  >
                                    <Edit className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTimelineComment(log.id)}
                                    disabled={isUpdating}
                                    aria-busy={isPending(`comment-delete:${log.id}`) || undefined}
                                    className="text-gray-400 hover:text-red-600 cursor-pointer active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                                    title="Delete comment"
                                  >
                                    {isPending(`comment-delete:${log.id}`) ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3 w-3" />
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {isEditing ? (
                            <div className="mt-1 space-y-1.5">
                              <textarea
                                value={editingCommentText}
                                onChange={(e) => setEditingCommentText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    if (editingCommentText.trim() && !isUpdating) {
                                      handleUpdateTimelineComment(log.id);
                                    }
                                  } else if (e.key === 'Escape') {
                                    setEditingCommentId(null);
                                  }
                                }}
                                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-xs text-gray-900 dark:text-white"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateTimelineComment(log.id)}
                                  disabled={isUpdating}
                                  aria-busy={isPending(`comment-update:${log.id}`) || undefined}
                                  className="px-2.5 py-1 bg-blue-600 text-white text-[11px] font-bold rounded inline-flex items-center gap-1 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {isPending(`comment-update:${log.id}`) ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}{' '}
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCommentId(null)}
                                  disabled={isUpdating}
                                  className="px-2.5 py-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-[11px] font-bold rounded inline-flex items-center gap-1 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <X className="h-3 w-3" /> Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            log.notes && (
                              <p className={
                                isComment
                                  ? 'mt-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/50 text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-pre-wrap break-words'
                                  : 'mt-0.5 text-xs text-gray-600 dark:text-gray-400 whitespace-pre-wrap break-words'
                              }>{log.notes}</p>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 min-w-0 max-w-full">
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 min-w-0 max-w-full overflow-hidden">
              <div className="flex justify-between items-center mb-2.5">
                <span className="text-[13.5px] font-bold text-gray-900 dark:text-white">Notes</span>
                <button 
                  type="button"
                  onClick={() => setIsEditingNotes(!isEditingNotes)}
                  disabled={isUpdating}
                  className="p-1 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer active:scale-90 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Edit customer note"
                >
                  <Edit className="h-4 w-4" />
                </button>
              </div>
              {isEditingNotes ? (
                <div className="space-y-2 min-w-0">
                  <textarea 
                    value={editOtherNotes} 
                    onChange={e => setEditOtherNotes(e.target.value)} 
                    placeholder="Enter customer note..."
                    rows={3}
                    className="w-full text-xs p-2.5 border border-gray-300 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0 resize-y" 
                  />
                  <div className="flex items-center gap-2">
                    <button 
                      type="button"
                      onClick={handleSaveNotes} 
                      disabled={isUpdating}
                      aria-busy={isPending('notes-save') || undefined}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer active:scale-95 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isPending('notes-save') && <Loader2 className="h-3 w-3 animate-spin" />}
                      {isPending('notes-save') ? 'Saving...' : 'Save Note'}
                    </button>
                    <button 
                      type="button"
                      onClick={() => setIsEditingNotes(false)} 
                      disabled={isUpdating}
                      className="px-3 py-1.5 border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 text-xs font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <StructuredNotesList
                  notes={order.notes}
                  emailHrefOverride={buildOrderEmailURL(order, settings) || undefined}
                />
              )}
            </div>

            <OrderCustomerCard
              order={order}
              settings={settings}
              isEditingCustomer={isEditingCustomer}
              setIsEditingCustomer={setIsEditingCustomer}
              editCustomerName={editCustomerName}
              setEditCustomerName={setEditCustomerName}
              editCustomerPhone={editCustomerPhone}
              setEditCustomerPhone={setEditCustomerPhone}
              editAddress={editAddress}
              setEditAddress={setEditAddress}
              editApt={editApt}
              setEditApt={setEditApt}
              editCity={editCity}
              setEditCity={setEditCity}
              editPostal={editPostal}
              setEditPostal={setEditPostal}
              editContact={editContact}
              setEditContact={setEditContact}
              editPayment={editPayment}
              setEditPayment={setEditPayment}
              handleSaveCustomer={handleSaveCustomer}
              isUpdating={isUpdating}
              isSaving={isPending('customer-save')}
            />
          </div>
        </div>
      )}

      <ImagePreviewModal
        url={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
