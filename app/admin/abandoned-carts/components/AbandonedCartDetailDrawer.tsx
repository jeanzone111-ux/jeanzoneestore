'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Package,
  ShoppingBag,
  Mail,
  Trash2,
  ExternalLink,
  Loader2,
} from '@/components/common/Icons';
import { Modal } from '@/components/common/Modal';
import TableThumbnail from '@/components/admin/TableThumbnail';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import { formatPrice, buildAbandonedCartWhatsAppURL, buildAbandonedCartEmailURL } from '@/lib/utils/whatsapp';
import { getItemVariant } from '@/lib/utils/formatVariant';
import { StoreSettings } from '@/lib/types';
import { toast } from 'sonner';
import { AbandonedCart } from './AbandonedCartTypes';

interface AbandonedCartDetailDrawerProps {
  selectedCart: AbandonedCart | null;
  setSelectedCartId: (id: string | null) => void;
  selectedCartIndex: number;
  filteredCarts: AbandonedCart[];
  copiedId: string | null;
  deleting: string | null;
  converting?: string | null;
  isBusy?: boolean;
  handleCopyDetails: (cart: AbandonedCart) => void;
  handlePrevCart: () => void;
  handleNextCart: () => void;
  handleDelete: (id: string) => void;
  handleConvertToOrder?: (id: string) => void;
  getStatusBadgeStyles: (cart: AbandonedCart) => string;
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'whatsapp_footer'> | null;
}

export default function AbandonedCartDetailDrawer({
  selectedCart,
  setSelectedCartId,
  selectedCartIndex,
  filteredCarts,
  deleting,
  converting,
  isBusy = false,
  handlePrevCart,
  handleNextCart,
  handleDelete,
  handleConvertToOrder,
  getStatusBadgeStyles,
  settings,
}: AbandonedCartDetailDrawerProps) {
  const router = useRouter();
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [cachedCart, setCachedCart] = useState<AbandonedCart | null>(selectedCart);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (selectedCart) {
      setCachedCart(selectedCart);
    }
  }, [selectedCart]);

  // Preload neighbor carts' product thumbnails so Next/Prev switching is instant
  useEffect(() => {
    if (!selectedCart || typeof window === 'undefined' || selectedCartIndex < 0) return;
    const neighbors = [
      filteredCarts[selectedCartIndex - 1],
      filteredCarts[selectedCartIndex + 1],
      filteredCarts[selectedCartIndex + 2],
    ].filter((c): c is AbandonedCart => Boolean(c));

    neighbors.forEach((cart) => {
      (cart.items || []).forEach((item) => {
        const variantDetails = getItemVariant(item);
        const imgUrl = variantDetails.imageUrl || item.product?.images?.[0]?.url || '';
        if (imgUrl) {
          const img = new window.Image();
          img.src = imgUrl;
        }
      });
    });
  }, [selectedCart, selectedCartIndex, filteredCarts]);

  // Keyboard arrows when modal is open
  useEffect(() => {
    if (!selectedCart) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && selectedCartIndex > 0) {
        e.preventDefault();
        handlePrevCart();
      } else if (e.key === 'ArrowRight' && selectedCartIndex < filteredCarts.length - 1) {
        e.preventDefault();
        handleNextCart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCart, selectedCartIndex, filteredCarts.length, handlePrevCart, handleNextCart]);

  const activeCart = selectedCart || cachedCart;
  if (!activeCart) return null;

  const handleOpenFullCart = () => {
    if (typeof window !== 'undefined') {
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
    setSelectedCartId(null);
    router.push(`/admin/abandoned-carts/detail?id=${activeCart.id}`);
  };

  const handleCopyField = (key: string, val: string, label: string) => {
    navigator.clipboard.writeText(val);
    setCopiedField(key);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedField(null), 1600);
  };

  const hasPhone = Boolean(activeCart.customerPhone);
  const hasEmail = Boolean(activeCart.customerEmail);
  const totalQty = (activeCart.items || []).reduce((sum, i) => sum + (i.quantity ?? 1), 0);

  return (
    <>
      <Modal
        open={Boolean(selectedCart)}
        onClose={() => setSelectedCartId(null)}
        variant="center"
        showClose={false}
        className="!max-w-2xl w-full h-[min(86dvh,640px)] flex flex-col overflow-hidden !bg-white dark:!bg-[#16162a] border border-gray-200 dark:border-gray-800 shadow-2xl"
      >
        {/* Fixed Header */}
        <div className="px-4 sm:px-5 py-3 bg-white dark:bg-[#16162a] border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2 shrink-0 min-h-[64px]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-black text-gray-900 dark:text-white truncate">
                {activeCart.customerName || `Cart #${activeCart.sessionId.replace('cs_', '').slice(0, 10)}`}
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase border whitespace-nowrap ${getStatusBadgeStyles(activeCart)}`}>
                {activeCart.orderPlaced ? 'Recovered' : hasPhone || hasEmail ? 'Recoverable' : 'Anonymous'}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
              {new Date(activeCart.createdAt).toLocaleString()} · {activeCart.items.length} items ({totalQty} qty)
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden bg-gray-50 dark:bg-white/5">
              <button
                type="button"
                onClick={handlePrevCart}
                disabled={selectedCartIndex <= 0}
                className="w-7 h-7 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 cursor-pointer"
                title="Previous Cart (←)"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              {selectedCartIndex >= 0 && (
                <span className="px-2 text-[11px] font-bold text-gray-600 dark:text-gray-300 border-x border-gray-200 dark:border-gray-800 whitespace-nowrap">
                  {selectedCartIndex + 1} of {filteredCarts.length}
                </span>
              )}
              <button
                type="button"
                onClick={handleNextCart}
                disabled={selectedCartIndex < 0 || selectedCartIndex >= filteredCarts.length - 1}
                className="w-7 h-7 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 cursor-pointer"
                title="Next Cart (→)"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSelectedCartId(null)}
              aria-label="Close"
              className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Middle Area */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
            <Package className="h-3.5 w-3.5" />
            <span>Cart Items ({activeCart.items.length})</span>
          </div>

          <div className="divide-y divide-gray-100 dark:divide-gray-800/70 border border-gray-200 dark:border-gray-800 rounded-xl px-3.5 bg-gray-50/40 dark:bg-white/[0.02]">
            {activeCart.items.map((item, idx) => {
              const variantDetails = getItemVariant(item);
              const imgUrl = variantDetails.imageUrl || item.product?.images?.[0]?.url || '';
              const productId = item.product_id || (item.product as { id?: string })?.id;
              const unitPrice = Number(item.unit_price ?? item.price ?? item.product?.price ?? 0);
              const qty = Number(item.quantity ?? 1);

              return (
                <div key={idx} className="py-3 flex gap-3 items-start">
                  <TableThumbnail
                    url={imgUrl || null}
                    alt={item.product?.name || 'Product'}
                    onPreview={setPreviewImageUrl}
                    className="h-12 w-12 rounded-lg flex-shrink-0"
                    fallbackIcon={<ShoppingBag className="h-5 w-5 text-gray-400" />}
                    quantity={qty}
                  />
                  <div className="flex-1 min-w-0">
                    {productId ? (
                      <a
                        href={`/admin/products/${productId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-gray-900 dark:text-white hover:text-indigo-600 line-clamp-2 inline-flex items-center gap-1"
                      >
                        <span>{item.product?.name || item.name || 'Product'}</span>
                        <ExternalLink className="h-3 w-3 opacity-60 shrink-0" />
                      </a>
                    ) : (
                      <h4 className="text-xs font-bold text-gray-900 dark:text-white line-clamp-2">
                        {item.product?.name || item.name || 'Product'}
                      </h4>
                    )}
                    {variantDetails.summary && (
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold mt-0.5">
                        {variantDetails.summary}
                      </p>
                    )}
                    <p className="text-[11px] text-gray-400 mt-0.5 font-semibold">
                      {formatPrice(unitPrice, settings?.currency_symbol)} × {qty}
                    </p>
                  </div>
                  <div className="text-right shrink-0 text-xs font-black text-gray-900 dark:text-white">
                    {formatPrice(Number(item.total ?? unitPrice * qty), settings?.currency_symbol)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Contact & Address Summary */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3.5 bg-gray-50/70 dark:bg-white/[0.02] space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-gray-900 dark:text-white">
                  {activeCart.customerName || 'Anonymous Shopper'}
                </span>
                {hasPhone && (
                  <button
                    type="button"
                    onClick={() => handleCopyField('phone', activeCart.customerPhone || '', 'Phone')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 font-mono text-[11px] text-gray-700 dark:text-gray-300 hover:bg-gray-100 cursor-pointer"
                    title="Copy phone"
                  >
                    <span>{activeCart.customerPhone}</span>
                    {copiedField === 'phone' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 opacity-60" />}
                  </button>
                )}
                {hasEmail && (
                  <button
                    type="button"
                    onClick={() => handleCopyField('email', activeCart.customerEmail || '', 'Email')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-[11px] text-indigo-600 dark:text-indigo-400 hover:bg-gray-100 cursor-pointer"
                    title="Copy email"
                  >
                    <span>{activeCart.customerEmail}</span>
                    {copiedField === 'email' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 opacity-60" />}
                  </button>
                )}
              </div>
              <span className="font-black text-sm text-gray-900 dark:text-white">
                {formatPrice(activeCart.subtotal, settings?.currency_symbol)}
              </span>
            </div>

            {(activeCart.customerAddress || activeCart.customerCity) && (
              <p className="text-[11px] text-gray-600 dark:text-gray-400">
                {[activeCart.customerAddress, activeCart.customerApartment, activeCart.customerCity, activeCart.customerPostalCode]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            )}
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="px-4 sm:px-5 py-3 bg-gray-50/90 dark:bg-[#121224] border-t border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCartId(null)}
              disabled={isBusy}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => handleDelete(activeCart.id)}
              disabled={isBusy || deleting === activeCart.id}
              aria-busy={deleting === activeCart.id || undefined}
              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/20 text-rose-600 hover:bg-rose-100 cursor-pointer active:scale-90 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Delete cart"
            >
              {deleting === activeCart.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {hasPhone && (
              <a
                href={buildAbandonedCartWhatsAppURL(activeCart, settings)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-100"
              >
                <span>WhatsApp</span>
              </a>
            )}
            {hasEmail && (
              <a
                href={buildAbandonedCartEmailURL(activeCart, settings)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-400 text-xs font-bold hover:bg-indigo-100"
              >
                <Mail className="h-3 w-3" />
                <span>Email</span>
              </a>
            )}
            {!activeCart.orderPlaced && hasPhone && activeCart.items.length > 0 && handleConvertToOrder && (
              <button
                type="button"
                onClick={() => handleConvertToOrder(activeCart.id)}
                disabled={isBusy || converting === activeCart.id}
                aria-busy={converting === activeCart.id || undefined}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {converting === activeCart.id && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{converting === activeCart.id ? 'Creating...' : 'Convert to Order'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenFullCart}
              disabled={isBusy}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span>Open Full Cart</span>
              <ExternalLink className="h-3 w-3" />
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
