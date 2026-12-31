'use client';

import React, { useEffect, useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Modal } from '@/components/common/Modal';
import TableThumbnail from '@/components/admin/TableThumbnail';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import { Order, StoreSettings, CartItem } from '@/lib/types';
import { formatPrice, buildOrderWhatsAppURL } from '@/lib/utils/whatsapp';
import { getItemVariant, getItemImageUrl } from '@/lib/utils/formatVariant';
import { 
  Package, 
  Check, 
  ArrowLeft, 
  ArrowRight, 
  ExternalLink, 
  MessageCircle, 
  Phone,
  Clock,
  Tag,
  X
} from '@/components/common/Icons';
import { isOrderPaid, getOrderPaymentMethod } from './orderLogUtils';
import { OrderStatusBadge } from '@/components/admin/order-detail/OrderStatusBadge';
import LiveCourierBadge from '@/components/admin/order-detail/LiveCourierBadge';

interface OrderQuickViewModalProps {
  order: Order | null;
  ordersList?: Order[];
  onSelectOrder?: (order: Order) => void;
  open: boolean;
  onClose: () => void;
  settings: StoreSettings;
}

export function OrderQuickViewModal({
  order,
  ordersList = [],
  onSelectOrder,
  open,
  onClose,
  settings,
}: OrderQuickViewModalProps) {
  const router = useRouter();
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [swapAnimation, setSwapAnimation] = useState<{ id: number; dir: 'prev' | 'next' } | null>(null);
  const swapSeqRef = React.useRef(0);

  // Reset swap animation when modal closes so reopening never replays an old slide.
  useEffect(() => {
    if (!open) setSwapAnimation(null);
  }, [open]);

  // Find index in active list
  const currentIndex = order && ordersList.length > 0 
    ? ordersList.findIndex(o => o.id === order.id) 
    : -1;

  const prevOrder = currentIndex > 0 ? ordersList[currentIndex - 1] : null;
  const nextOrder = currentIndex >= 0 && currentIndex < ordersList.length - 1 ? ordersList[currentIndex + 1] : null;

  const selectOrderWithAnimation = useCallback((target: Order | null, dir: 'prev' | 'next') => {
    if (!target || !onSelectOrder) return;
    swapSeqRef.current += 1;
    setSwapAnimation({ id: swapSeqRef.current, dir });
    onSelectOrder(target);
  }, [onSelectOrder]);

  const handlePrev = useCallback(() => {
    selectOrderWithAnimation(prevOrder, 'prev');
  }, [prevOrder, selectOrderWithAnimation]);

  const handleNext = useCallback(() => {
    selectOrderWithAnimation(nextOrder, 'next');
  }, [nextOrder, selectOrderWithAnimation]);

  // Keyboard navigation when modal is open
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowLeft' && prevOrder) {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight' && nextOrder) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, prevOrder, nextOrder, handlePrev, handleNext]);

  const getItemImage = (item: CartItem): string | undefined => getItemImageUrl(item);

  // Preload previous + next 2 orders' product thumbnails so Next/Prev navigation is instant (0ms)
  useEffect(() => {
    if (!open || typeof window === 'undefined' || currentIndex < 0) return;
    const neighbors = [
      ordersList[currentIndex - 1],
      ordersList[currentIndex + 1],
      ordersList[currentIndex + 2],
    ].filter((o): o is Order => Boolean(o));

    neighbors.forEach((neighbor) => {
      (neighbor.items || []).forEach((item) => {
        const url = getItemImage(item);
        if (url) {
          const img = new window.Image();
          img.src = url;
        }
      });
    });
  }, [open, currentIndex, ordersList]);

  // Touch swipe navigation for mobile (Left swipe = Next order, Right swipe = Prev order)
  const touchStartXRef = React.useRef<number | null>(null);
  const touchStartYRef = React.useRef<number | null>(null);
  const touchStartTimeRef = React.useRef<number>(0);
  const isSwipingRef = React.useRef(false);
  const articlesListRef = React.useRef<HTMLDivElement>(null);

  // Reset scroll to top when order changes
  useEffect(() => {
    if (articlesListRef.current) {
      articlesListRef.current.scrollTop = 0;
    }
  }, [order?.id]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (isSwipingRef.current) return;
    const target = e.target as HTMLElement | null;
    // Never ignore `[role="dialog"]` here: the Modal overlay itself carries
    // role="dialog", so it matched every touch and disabled swipe navigation.
    if (
      target?.closest(
        'input, textarea, select, button, a, [contenteditable="true"], .prevent-swipe, [data-prevent-swipe]'
      )
    ) {
      return;
    }
    const touch = e.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    touchStartTimeRef.current = Date.now();
  }, []);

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

    if (elapsed < 600 && absX >= 35 && absX > absY * 1.15) {
      if (deltaX < 0 && nextOrder) {
        // Swiped LEFT -> Next order
        isSwipingRef.current = true;
        handleNext();
        setTimeout(() => {
          isSwipingRef.current = false;
        }, 250);
      } else if (deltaX > 0 && prevOrder) {
        // Swiped RIGHT -> Previous order
        isSwipingRef.current = true;
        handlePrev();
        setTimeout(() => {
          isSwipingRef.current = false;
        }, 250);
      }
    }
  }, [handleNext, handlePrev, nextOrder, prevOrder]);

  if (!order) return null;

  const paid = isOrderPaid(order);
  const paymentMethod = getOrderPaymentMethod(order);

  // Parse address details from notes
  const notesText = order.notes || '';
  const lines = notesText.split('\n');
  let parsedAddress = '';
  let parsedCity = '';
  const otherNotes: string[] = [];

  lines.forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('address:')) parsedAddress = trimmed.substring('address:'.length).trim();
    else if (lower.startsWith('city:')) parsedCity = trimmed.substring('city:'.length).trim();
    else if (!lower.startsWith('payment method:') && !lower.startsWith('contact:')) {
      otherNotes.push(trimmed);
    }
  });

  const fullAddress = [parsedAddress, parsedCity].filter(Boolean).join(', ');

  // Admin -> Customer WhatsApp link (full order details, Admin POV)
  const whatsAppUrl = order.customer_phone ? buildOrderWhatsAppURL(order, settings) || null : null;

  const handleOpenFullOrder = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('admin_orders_return_url', window.location.pathname + window.location.search);
    }
    onClose();
    router.push(`/admin/orders/detail?id=${order.id}`);
  };

  const totalQuantity = (order.items || []).reduce((acc, i) => acc + (i.quantity || 1), 0);

  const orderDateFormatted = new Date(order.created_at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  });

  const orderTimeFormatted = new Date(order.created_at).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Karachi',
  });

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      variant="center"
      size="md"
      className="p-0 overflow-hidden flex flex-col w-full max-w-[calc(100vw-1.25rem)] sm:max-w-2xl h-[min(86dvh,640px)] max-h-[calc(100dvh-2rem)] my-auto rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800"
      fitHeight={true}
      showClose={false}
      ariaLabel={`Quick view for order ${order.order_number}`}
    >
      {/* Modal Top Header — smart two-tier native app bar (stable height, zero overlap on mobile) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        className="shrink-0 z-20 bg-white dark:bg-[#16162a] border-b border-gray-200 dark:border-gray-800"
      >
        {/* Tier 1: Order number + customer/date subtitle (truncating) + close */}
        <div className="flex items-center gap-2.5 px-3.5 sm:px-5 pt-3 pb-2">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-extrabold text-gray-900 dark:text-white text-[15px] sm:text-base leading-tight truncate">
              {order.order_number}
            </div>
            <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate" suppressHydrationWarning>
              <span suppressHydrationWarning className="font-semibold text-gray-700 dark:text-gray-300">
                {orderDateFormatted}, {orderTimeFormatted}
              </span>
              <span className="mx-1.5 text-gray-300 dark:text-gray-600">•</span>
              <span className="font-medium text-gray-600 dark:text-gray-400">
                {order.customer_name || 'Guest'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 -mr-1 rounded-full flex items-center justify-center text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-white/5 hover:bg-gray-100 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white active:scale-90 transition-all cursor-pointer shrink-0"
            aria-label="Close quick view"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tier 2: Status pills (wrap safely) + anchored Prev/Next stepper (never clips) */}
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
            {paid ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                Paid
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                Unpaid
              </span>
            )}
            <OrderStatusBadge status={order.status} size="sm" />
          </div>

          {ordersList.length > 1 && (
            <div
              className="flex items-center shrink-0 gap-0.5 p-0.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-white/[0.03] shadow-xs"
              role="group"
              aria-label="Navigate between orders"
            >
              <button
                type="button"
                onClick={handlePrev}
                disabled={!prevOrder}
                className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white active:scale-90 disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-all cursor-pointer"
                title={prevOrder ? 'Previous order (← Left Arrow)' : 'First order in this list'}
                aria-label="Previous order"
              >
                <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
              <span
                className="px-1.5 min-w-[44px] text-center text-[11px] font-bold text-gray-700 dark:text-gray-200 tabular-nums select-none whitespace-nowrap"
                aria-live="polite"
              >
                {currentIndex >= 0 ? currentIndex + 1 : '–'}
                <span className="text-gray-400 dark:text-gray-500 font-semibold"> / {ordersList.length}</span>
              </span>
              <button
                type="button"
                onClick={handleNext}
                disabled={!nextOrder}
                className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white active:scale-90 disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-all cursor-pointer"
                title={nextOrder ? 'Next order (→ Right Arrow)' : 'Last order in this list'}
                aria-label="Next order"
              >
                <ArrowRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Body: Products List as Primary Hero + Compact Shopify Metadata Strip */}
      <div
        key={`${order.id}-${swapAnimation?.id ?? 0}`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        className={`flex-1 min-h-0 flex flex-col p-3 sm:p-4 gap-2.5 overflow-hidden touch-pan-y ${
          swapAnimation ? (swapAnimation.dir === 'prev' ? 'order-swap-prev' : 'order-swap-next') : ''
        }`}
      >
        {/* Tracking CN Strip (Inside body so header never overflows or shifts buttons) */}
        {order.tracking_number && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-gray-200/80 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider shrink-0">Tracking:</span>
              <LiveCourierBadge
                trackingNumber={order.tracking_number}
                courierName={order.courier_name}
                orderStatus={order.status}
                orderNumber={order.order_number}
                customerPhone={order.customer_phone}
                accessToken={order.access_token}
              />
            </div>
          </div>
        )}
        
        {/* Section 1: Hero Products List with Maximized Scroll Space */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between mb-1.5 shrink-0 px-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Articles Ordered ({order.items?.length || 0} {order.items?.length === 1 ? 'item' : 'items'} · {totalQuantity} qty)
            </span>
            <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-md border border-indigo-200/50 dark:border-indigo-800/40">
              {paymentMethod}
            </span>
          </div>

          <div ref={articlesListRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y border border-gray-200 dark:border-gray-800 rounded-xl divide-y divide-gray-100 dark:divide-gray-800/80 bg-white dark:bg-[#16162a] shadow-xs [scrollbar-width:thin]">
            {(!order.items || order.items.length === 0) ? (
              <div className="p-4 text-center text-xs text-gray-400">
                No articles attached to this order.
              </div>
            ) : (
              order.items.map((item, idx) => {
                const variant = getItemVariant(item);
                const imageUrl = getItemImage(item);
                const unitPrice = item.unit_price || 0;
                const lineTotal = item.total ?? (unitPrice * (item.quantity || 1));

                return (
                  <div key={idx} className="p-2 sm:p-2.5 flex items-start gap-2.5 hover:bg-gray-50/60 dark:hover:bg-white/[0.02] transition-colors">
                    {/* Thumbnail with Eye Overlay & Qty Badge */}
                    <TableThumbnail
                      url={imageUrl || null}
                      alt=""

                      onPreview={setPreviewImageUrl}
                      className="w-12 h-12 rounded-lg"
                      quantity={item.quantity}
                    />

                    {/* Article Details & Variations */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-1.5">
                        <span className="text-[12.5px] sm:text-[13px] font-bold text-gray-900 dark:text-white leading-snug line-clamp-1 sm:line-clamp-2 select-text">
                          {item.product?.name || (item as unknown as { title?: string }).title || 'Item'}
                        </span>
                        {item.product?.id && (
                          <a
                            href={`/admin/products/${item.product.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center p-0.5 text-blue-600/70 hover:text-blue-600 dark:text-blue-400/70 dark:hover:text-blue-400 transition-colors shrink-0 mt-0.5 cursor-pointer"
                            title="Open product editor (new tab)"
                            aria-label={`Open ${item.product?.name || (item as unknown as { title?: string }).title || 'Item'} in editor (new tab)`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>

                      {/* Variation Chips */}
                      {variant.chips && variant.chips.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {variant.chips.map((chip, cIdx) => (
                            <span 
                              key={cIdx}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10.5px] font-semibold border ${
                                chip.label.toLowerCase() === 'size'
                                  ? 'bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800/60 font-bold'
                                  : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200/70 dark:border-gray-700/60'
                              }`}
                            >
                              {chip.colorHex && (
                                <span 
                                  className="w-2 h-2 rounded-full border border-black/15 shadow-2xs flex-shrink-0" 
                                  style={{ backgroundColor: chip.colorHex }} 
                                />
                              )}
                              <span>{chip.label}:</span>
                              <span className="font-bold">{chip.value}</span>
                            </span>
                          ))}
                        </div>
                      ) : variant.summary ? (
                        <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5">
                          {variant.summary}
                        </p>
                      ) : null}

                      {/* SKU & Price Breakdown */}
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                        <span>{formatPrice(unitPrice, settings.currency_symbol)} × {item.quantity}</span>
                        {variant.sku && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-[10px]">SKU: {variant.sku}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Line Total */}
                    <div className="text-right flex-shrink-0 pl-1">
                      <span className="text-xs sm:text-[13px] font-bold text-gray-900 dark:text-white block">
                        {formatPrice(lineTotal, settings.currency_symbol)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Section 2: Shopify-Style Smart Compact Metadata Strip (Never Clipped) */}
        <div className="shrink-0 rounded-xl bg-gray-50/70 dark:bg-white/[0.02] border border-gray-200/80 dark:border-gray-800 p-2 sm:p-2.5 space-y-1.5 text-xs">
          
          {/* Row 1: Customer & Shipping Inline Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider shrink-0">Customer:</span>
              <span className="font-bold text-gray-900 dark:text-white truncate">{order.customer_name || 'Guest'}</span>
              {order.customer_phone && (
                <span className="font-mono text-gray-500 text-[11px] shrink-0 flex items-center gap-1">
                  <Phone className="w-3 h-3 text-gray-400 shrink-0" />
                  <span>{order.customer_phone}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider shrink-0">Ship to:</span>
              <span className="text-gray-700 dark:text-gray-300 truncate" title={fullAddress}>
                {fullAddress || 'No address provided'}
              </span>
            </div>
          </div>

          {/* Optional Customer Note - Compact Sleek Inline Callout */}
          {otherNotes.length > 0 && (
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 text-[11px] text-amber-900 dark:text-amber-200">
              <span className="font-bold uppercase text-[9.5px] text-amber-800 dark:text-amber-300 shrink-0">Note:</span>
              <span className="truncate">{otherNotes.join(' · ')}</span>
            </div>
          )}

          {/* Row 2: Financial Summary Compact Bar */}
          <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-200/60 dark:border-gray-800/60">
            <div className="flex items-center gap-3 text-gray-500 dark:text-gray-400 text-[11px] flex-wrap">
              <span>Subtotal: <strong className="text-gray-800 dark:text-gray-200">{formatPrice(order.subtotal || order.total, settings.currency_symbol)}</strong></span>
              {(() => {
                const recordedShipping = order.shipping_amount !== undefined ? Number(order.shipping_amount) : 0;
                const calculatedDifference = Math.max(0, Math.round(((order.total || 0) - (order.subtotal || 0) + (order.discount_amount || 0)) * 100) / 100);
                const displayShipping = recordedShipping > 0 ? recordedShipping : calculatedDifference;
                if (displayShipping > 0) {
                  return <span>Shipping: <strong className="text-gray-800 dark:text-gray-200">{formatPrice(displayShipping, settings.currency_symbol)}</strong></span>;
                }
                return null;
              })()}
              {order.discount_amount !== undefined && order.discount_amount > 0 && (
                <span className="text-emerald-600 dark:text-emerald-400">Discount: -{formatPrice(order.discount_amount, settings.currency_symbol)}</span>
              )}
              {order.discount_amount !== undefined && order.discount_amount < 0 && (
                <span className="text-indigo-600 dark:text-indigo-400">Extra: +{formatPrice(Math.abs(order.discount_amount), settings.currency_symbol)}</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-bold text-gray-400 uppercase">Total:</span>
              <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                {formatPrice(order.total, settings.currency_symbol)}
              </span>
            </div>
          </div>

        </div>

      </div>

      {/* Sticky Bottom Actions */}
      <div className="px-3 sm:px-5 py-2.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#16162a] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800 transition-colors cursor-pointer"
        >
          Close
        </button>

        <div className="flex items-center gap-2">
          {whatsAppUrl && (
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#128C7E] dark:text-[#25D366] text-xs font-bold border border-[#25D366]/30 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          )}

          <button
            type="button"
            onClick={handleOpenFullOrder}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span>Open Full Order</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </Modal>

    <ImagePreviewModal
      url={previewImageUrl}
      onClose={() => setPreviewImageUrl(null)}
    />
    </>
  );
}
