'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ShoppingCart,
  ShoppingBag,
  Clock,
  ChevronDown,
  Edit,
  Check,
  Trash2,
  X,
  ExternalLink,
  Copy,
  Mail,
  Loader2,
} from '@/components/common/Icons';
import { Product, StatusLogItem, StoreSettings } from '@/lib/types';
import { getProductsPickerAdminAction } from '@/lib/services/products/actions';
import {
  formatPrice,
  buildAbandonedCartWhatsAppURL,
  buildAbandonedCartEmailURL,
  cleanWhatsAppPhone,
} from '@/lib/utils/whatsapp';
import { getItemVariant } from '@/lib/utils/formatVariant';
import TableThumbnail from '@/components/admin/TableThumbnail';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import CityDatalist, { PK_CITY_LIST_ID } from '@/components/common/CityDatalist';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { toast } from 'sonner';
import { AbandonedCart } from './AbandonedCartTypes';
import AbandonedCartEditor from './AbandonedCartEditor';
import { StructuredNotesList } from '@/components/admin/shared/StructuredNotesList';
import { AdminCustomerInfoBody } from '@/components/admin/shared/AdminCustomerInfoBody';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface AbandonedCartDetailCanvasProps {
  cart: AbandonedCart;
  settings: StoreSettings;
}

export default function AbandonedCartDetailCanvas({
  cart: initialCart,
  settings,
}: AbandonedCartDetailCanvasProps) {
  const router = useRouter();
  const { confirm } = useConfirm();

  const [cart, setCart] = useState<AbandonedCart>(initialCart);
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const isUpdating = isBusy;
  const converting = isPending('convert');
  const deletePending = isPending('delete');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isEditingCart, setIsEditingCart] = useState(false);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Timeline / Comment state
  const [staffNoteInput, setStaffNoteInput] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // Inline Notes & Customer state
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [editNotesValue, setEditNotesValue] = useState(initialCart.notes || '');

  const [isEditingCustomer, setIsEditingCustomer] = useState(false);
  const [editCustomerName, setEditCustomerName] = useState(initialCart.customerName || '');
  const [editCustomerPhone, setEditCustomerPhone] = useState(initialCart.customerPhone || '');
  const [editCustomerEmail, setEditCustomerEmail] = useState(initialCart.customerEmail || '');
  const [editAddress, setEditAddress] = useState(initialCart.customerAddress || '');
  const [editApt, setEditApt] = useState(initialCart.customerApartment || '');
  const [editCity, setEditCity] = useState(initialCart.customerCity || '');
  const [editPostal, setEditPostal] = useState(initialCart.customerPostalCode || '');

  // Prev/Next cache state (matches Orders Detail)
  const [activeCartIds, setActiveCartIds] = useState<string[]>([]);
  const cachedCartsMapRef = useRef<Record<string, AbandonedCart>>({});
  const hasNavigatedRef = useRef(false);
  const currentCartIdRef = useRef(initialCart.id);

  useEffect(() => {
    cachedCartsMapRef.current[initialCart.id] = initialCart;
    try {
      const raw = sessionStorage.getItem('admin_active_abandoned_carts_cache');
      if (raw) {
        const parsed = JSON.parse(raw) as { cartIds?: string[]; carts?: Record<string, AbandonedCart> };
        if (Array.isArray(parsed.cartIds) && parsed.cartIds.length > 0) {
          setActiveCartIds(parsed.cartIds);
        }
        if (parsed.carts && typeof parsed.carts === 'object') {
          cachedCartsMapRef.current = {
            ...parsed.carts,
            ...cachedCartsMapRef.current,
            [initialCart.id]: initialCart,
          };
        }
      }
    } catch {}
  }, [initialCart]);

  useEffect(() => {
    cachedCartsMapRef.current[cart.id] = cart;
    setEditNotesValue(cart.notes || '');
    setEditCustomerName(cart.customerName || '');
    setEditCustomerPhone(cart.customerPhone || '');
    setEditCustomerEmail(cart.customerEmail || '');
    setEditAddress(cart.customerAddress || '');
    setEditApt(cart.customerApartment || '');
    setEditCity(cart.customerCity || '');
    setEditPostal(cart.customerPostalCode || '');
  }, [cart]);

  useEffect(() => {
    if (!hasNavigatedRef.current && initialCart.id !== currentCartIdRef.current) {
      currentCartIdRef.current = initialCart.id;
      setCart(initialCart);
      cachedCartsMapRef.current[initialCart.id] = initialCart;
    }
  }, [initialCart]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (new URLSearchParams(window.location.search).get('edit') === 'true') {
        setIsEditingCart(true);
      }
    }
  }, []);

  useEffect(() => {
    if (isEditingCart && allProducts.length === 0) {
      getProductsPickerAdminAction()
        .then((prods) => setAllProducts(prods || []))
        .catch(() => {});
    }
  }, [isEditingCart, allProducts.length]);

  const activeIdx = activeCartIds.indexOf(cart.id);
  const prevCartId = activeIdx > 0 ? activeCartIds[activeIdx - 1] : null;
  const nextCartId =
    activeIdx >= 0 && activeIdx < activeCartIds.length - 1 ? activeCartIds[activeIdx + 1] : null;
  const currentIndexDisplay =
    activeIdx >= 0 && activeCartIds.length > 0 ? `${activeIdx + 1} of ${activeCartIds.length}` : null;

  const navigateToCart = useCallback((targetId: string | null) => {
    if (!targetId) return;
    hasNavigatedRef.current = true;
    currentCartIdRef.current = targetId;
    setIsDropdownOpen(false);
    setIsEditingNotes(false);
    setIsEditingCustomer(false);
    setEditingCommentId(null);

    const cached = cachedCartsMapRef.current[targetId];
    if (cached) {
      setCart(cached);
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState({ cartId: targetId }, '', `/admin/abandoned-carts/detail?id=${targetId}`);
    }
    fetch(`/api/admin/abandoned-carts/${targetId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.cart && currentCartIdRef.current === targetId) {
          cachedCartsMapRef.current[targetId] = data.cart;
          setCart(data.cart);
        }
      })
      .catch(() => {});
  }, []);

  const handleNavigatePrev = useCallback(() => navigateToCart(prevCartId), [navigateToCart, prevCartId]);
  const handleNavigateNext = useCallback(() => navigateToCart(nextCartId), [navigateToCart, nextCartId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditingCart || isEditingCustomer || isEditingNotes || editingCommentId) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowLeft' && prevCartId) {
        e.preventDefault();
        handleNavigatePrev();
      } else if (e.key === 'ArrowRight' && nextCartId) {
        e.preventDefault();
        handleNavigateNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isEditingCart,
    isEditingCustomer,
    isEditingNotes,
    editingCommentId,
    prevCartId,
    nextCartId,
    handleNavigatePrev,
    handleNavigateNext,
  ]);

  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || isEditingCart) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - start.time < 500) {
      if (dx < 0 && nextCartId) handleNavigateNext();
      else if (dx > 0 && prevCartId) handleNavigatePrev();
    }
  };
  const handleTouchCancel = () => {
    touchStartRef.current = null;
  };

  const handleOpenEditCart = () => {
    setIsEditingCart(true);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('edit', 'true');
      window.history.pushState({ editCart: true, cartId: cart.id }, '', url.toString());
    }
  };

  const handleCloseEditCart = () => {
    setIsEditingCart(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('edit')) {
        url.searchParams.delete('edit');
        window.history.replaceState({ cartId: cart.id }, '', url.toString());
      }
    }
  };

  const patchCart = async (payload: Record<string, unknown>, successMsg?: string, key = 'patch') => {
    return await run(key, async () => {
      try {
        const res = await fetch(`/api/admin/abandoned-carts/${cart.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.cart) throw new Error(data.error || 'Update failed');
        setCart(data.cart as AbandonedCart);
        if (successMsg) toast.success(successMsg);
        return data.cart as AbandonedCart;
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Update failed');
        return null;
      }
    });
  };

  const handleCopyValue = (key: string, val: string, label: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleCopyCartInfo = () => {
    const itemsText = (cart.items || [])
      .map((i) => `• ${i.product?.name || i.name || 'Item'} (x${i.quantity ?? 1}) - ${formatPrice((Number(i.unit_price ?? i.price ?? i.product?.price ?? 0)) * (i.quantity ?? 1), settings.currency_symbol)}`)
      .join('\n');
    const summary = `Cart #${cart.sessionId.replace('cs_', '').slice(0, 10)}\nCustomer: ${cart.customerName || 'Anonymous'}\nPhone: ${cart.customerPhone || 'N/A'}\nEmail: ${cart.customerEmail || 'N/A'}\nAddress: ${cart.customerAddress || 'N/A'} ${cart.customerCity || ''}\nSubtotal: ${formatPrice(cart.subtotal, settings.currency_symbol)}\n\nItems:\n${itemsText}`;
    handleCopyValue('cart', summary, 'Cart summary');
  };

  const handleSaveStaffNote = async () => {
    if (!staffNoteInput.trim()) return;
    const newLog: StatusLogItem = {
      id: Math.random().toString(36).substring(2, 9),
      type: 'staff_note',
      message: 'Admin commented',
      notes: staffNoteInput.trim(),
      created_at: new Date().toISOString(),
    };
    const updatedLogs = [...(cart.statusLogs || []), newLog];
    const updated = await patchCart({ statusLogs: updatedLogs }, 'Comment added to timeline', 'comment-add');
    if (updated) setStaffNoteInput('');
  };

  const handleUpdateTimelineComment = async (logId: string) => {
    if (!cart.statusLogs) return;
    const newLogs = cart.statusLogs.map((l) =>
      l.id === logId ? { ...l, notes: editingCommentText } : l
    );
    const updated = await patchCart({ statusLogs: newLogs }, 'Comment updated', `comment-update:${logId}`);
    if (updated) setEditingCommentId(null);
  };

  const handleDeleteTimelineComment = async (logId: string) => {
    if (!cart.statusLogs) return;
    const confirmed = await confirm({
      title: 'Delete Comment',
      message: 'Delete this comment?',
      variant: 'danger',
      confirmText: 'Delete',
    });
    if (!confirmed) return;
    const newLogs = (cart.statusLogs || []).filter((l) => l.id !== logId);
    await patchCart({ statusLogs: newLogs }, 'Comment deleted', `comment-delete:${logId}`);
  };

  const handleSaveNotes = async () => {
    const newLog: StatusLogItem = {
      id: Math.random().toString(36).substring(2, 9),
      type: 'status_change',
      message: 'Notes updated',
      notes: editNotesValue.trim() || 'Notes cleared',
      created_at: new Date().toISOString(),
    };
    const updated = await patchCart(
      {
        notes: editNotesValue.trim() || null,
        statusLogs: [...(cart.statusLogs || []), newLog],
      },
      'Notes updated',
      'notes-save'
    );
    if (updated) setIsEditingNotes(false);
  };

  const handleSaveCustomer = async () => {
    const newLog: StatusLogItem = {
      id: Math.random().toString(36).substring(2, 9),
      type: 'status_change',
      message: 'Customer details updated',
      notes: [editCustomerName, editCustomerPhone, editCustomerEmail, editCity].filter(Boolean).join(' · '),
      created_at: new Date().toISOString(),
    };
    const updated = await patchCart(
      {
        customerName: editCustomerName.trim() || null,
        customerPhone: editCustomerPhone.trim() || null,
        customerEmail: editCustomerEmail.trim() || null,
        customerAddress: editAddress.trim() || null,
        customerApartment: editApt.trim() || null,
        customerCity: editCity.trim() || null,
        customerPostalCode: editPostal.trim() || null,
        statusLogs: [...(cart.statusLogs || []), newLog],
      },
      'Customer details updated',
      'customer-save'
    );
    if (updated) setIsEditingCustomer(false);
  };

  const handleToggleRecovered = async (recovered: boolean) => {
    setIsDropdownOpen(false);
    const newLog: StatusLogItem = {
      id: Math.random().toString(36).substring(2, 9),
      type: 'status_change',
      message: recovered ? 'Marked as Recovered' : 'Marked as Pending Recovery',
      created_at: new Date().toISOString(),
    };
    await patchCart(
      {
        orderPlaced: recovered,
        recoveredAt: recovered ? new Date().toISOString() : null,
        statusLogs: [...(cart.statusLogs || []), newLog],
      },
      recovered ? 'Marked as Recovered' : 'Marked as Pending',
      'toggle-status'
    );
  };

  const handleConvertToOrder = async () => {
    await run('convert', async () => {
      const confirmed = await confirm({
        title: 'Convert to Order',
        message: 'Convert this abandoned cart into a confirmed order now? Stock will be deducted automatically.',
        confirmText: 'Create Order',
      });
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/admin/abandoned-carts/${cart.id}`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to convert cart');
        if (data.cart) setCart(data.cart as AbandonedCart);
        else setCart((prev) => ({ ...prev, orderPlaced: true, orderId: data.order?.id }));

        toast.success(
          `Order #${data.order?.order_number || ''} created!${
            data.skippedItems?.length ? ` (Skipped out-of-stock: ${data.skippedItems.join(', ')})` : ''
          }`
        );
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to convert cart');
      }
    });
  };

  const handleDeleteCart = async () => {
    await run('delete', async () => {
      const confirmed = await confirm({
        title: 'Delete Cart Record',
        message: 'Permanently delete this abandoned cart record?',
        variant: 'danger',
        confirmText: 'Delete',
      });
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/admin/abandoned-carts/${cart.id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed');
        toast.success('Abandoned cart deleted');
        router.push('/admin/abandoned-carts');
      } catch {
        toast.error('Failed to delete cart');
      }
    });
  };

  const safeFormatDate = (dateVal?: string | null) => {
    if (!dateVal) return 'Recently';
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
      })
        .format(d)
        .toLowerCase();
      return `${datePart} at ${timePart}`;
    } catch {
      return d.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' });
    }
  };

  const safeFormatLogDate = (dateVal?: string | null) => {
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

  const handleBack = () => {
    if (isEditingCart) {
      handleCloseEditCart();
      return;
    }
    if (typeof window !== 'undefined') {
      const returnUrl = sessionStorage.getItem('admin_abandoned_carts_return_url');
      if (returnUrl) {
        router.push(returnUrl);
        return;
      }
    }
    router.push('/admin/abandoned-carts');
  };

  const hasPhone = Boolean(cart.customerPhone);
  const hasEmail = Boolean(cart.customerEmail);
  const statusLabel = cart.orderPlaced ? 'Recovered' : hasPhone || hasEmail ? 'Recoverable' : 'Anonymous';
  const statusBadgeClass = cart.orderPlaced
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
    : hasPhone || hasEmail
      ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  const whatsappUrl = hasPhone ? buildAbandonedCartWhatsAppURL(cart, settings) : '';
  const emailUrl = hasEmail ? buildAbandonedCartEmailURL(cart, settings) : '';
  const cartShortId = `#${cart.sessionId.replace('cs_', '').slice(0, 10)}`;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      className="max-w-full sm:max-w-6xl mx-auto flex flex-col gap-3 sm:gap-4 pb-20 font-sans w-full touch-pan-y"
    >
      {!isEditingCart && (
        <div className="sticky top-0 z-30 bg-slate-50 dark:bg-[#0c0c16] -mt-3 sm:-mt-4 pt-3 sm:pt-4 pb-2 border-b border-gray-200 dark:border-white/10 -mx-3 sm:-mx-4 md:-mx-5 px-3 sm:px-4 md:px-5 flex flex-col gap-1.5 sm:gap-2 shadow-xs">
          {/* Desktop 1-row Topbar */}
          <div className="hidden sm:flex items-center justify-between gap-3 min-w-0 h-9">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={handleBack}
                className="p-1 rounded-lg text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors shrink-0 cursor-pointer"
                title="Back to Abandoned Carts"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <ShoppingCart className="h-4 w-4 text-gray-400" />
                <span className="text-lg font-black text-gray-900 dark:text-white leading-none tracking-tight whitespace-nowrap">
                  {cart.customerName ? `${cart.customerName}` : `Cart ${cartShortId}`}
                </span>
              </div>

              <span className={`inline-flex items-center gap-1 border rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-tight whitespace-nowrap ${statusBadgeClass}`}>
                {statusLabel}
              </span>

              {cart.emailSent && (
                <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60 rounded-[5px] px-1.5 py-0.5 text-[10px] font-semibold leading-tight whitespace-nowrap">
                  Emailed
                </span>
              )}

              <span className="text-gray-300 dark:text-gray-700">|</span>

              <span suppressHydrationWarning className="text-xs text-gray-500 dark:text-gray-400 truncate">
                {safeFormatDate(cart.createdAt)} · {cartShortId}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden bg-white dark:bg-[#16162a] shadow-2xs">
                <button
                  type="button"
                  onClick={handleNavigatePrev}
                  disabled={!prevCartId}
                  className="w-7 h-7 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed border-r border-gray-200 dark:border-gray-800 text-xs font-bold transition-colors cursor-pointer"
                  title="Previous cart (←)"
                >
                  &larr;
                </button>
                {currentIndexDisplay && (
                  <span className="px-2 h-7 flex items-center justify-center text-[10.5px] font-bold text-gray-600 dark:text-gray-300 border-r border-gray-200 dark:border-gray-800 select-none whitespace-nowrap bg-gray-50/50 dark:bg-white/[0.02]">
                    {currentIndexDisplay}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleNavigateNext}
                  disabled={!nextCartId}
                  className="w-7 h-7 flex items-center justify-center text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed text-xs font-bold transition-colors cursor-pointer"
                  title="Next cart (→)"
                >
                  &rarr;
                </button>
              </div>

              <button
                type="button"
                onClick={handleOpenEditCart}
                disabled={isBusy}
                className="px-2.5 h-7 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 text-xs font-bold shadow-2xs transition-colors whitespace-nowrap cursor-pointer flex items-center active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Edit
              </button>

              {!cart.orderPlaced && hasPhone && cart.items.length > 0 ? (
                <button
                  type="button"
                  onClick={handleConvertToOrder}
                  disabled={isBusy}
                  aria-busy={converting || undefined}
                  className="px-2.5 h-7 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold shadow-2xs transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {converting ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShoppingBag className="h-3 w-3" />}
                  <span>{converting ? 'Creating...' : 'Convert to Order'}</span>
                </button>
              ) : cart.orderId ? (
                <Link
                  href={`/admin/orders/detail?id=${cart.orderId}`}
                  className="px-2.5 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors whitespace-nowrap flex items-center gap-1"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Open Order</span>
                </Link>
              ) : null}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  disabled={isBusy}
                  aria-busy={isPending('toggle-status') || undefined}
                  className="px-2.5 h-7 rounded-lg bg-[#f6f6f7] dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-700 hover:bg-gray-200 text-xs font-bold shadow-2xs transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>More actions</span>
                  {isPending('toggle-status') ? (
                    <Loader2 className="h-3 w-3 animate-spin opacity-70" />
                  ) : (
                    <ChevronDown className="h-3 w-3 opacity-70" />
                  )}
                </button>

                {isDropdownOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsDropdownOpen(false)} />
                    <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 shadow-xl z-50 overflow-hidden py-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleCopyCartInfo();
                          setIsDropdownOpen(false);
                        }}
                        className="w-full text-left px-4 py-2 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-gray-300 cursor-pointer"
                      >
                        Copy Cart Info
                      </button>
                      {hasPhone && (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => setIsDropdownOpen(false)}
                          className="block w-full text-left px-4 py-2 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 text-emerald-600 dark:text-emerald-400"
                        >
                          Direct WhatsApp Recovery
                        </a>
                      )}
                      {hasEmail && (
                        <a
                          href={emailUrl}
                          onClick={() => setIsDropdownOpen(false)}
                          className="block w-full text-left px-4 py-2 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 text-indigo-600 dark:text-indigo-400"
                        >
                          Direct Email Recovery
                        </a>
                      )}
                      <div className="border-t border-gray-100 dark:border-gray-800/60 my-1" />
                      {cart.orderPlaced ? (
                        <button
                          type="button"
                          onClick={() => handleToggleRecovered(false)}
                          disabled={isBusy}
                          className="w-full text-left px-4 py-2 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 text-amber-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Mark as Pending Recovery
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleRecovered(true)}
                          disabled={isBusy}
                          className="w-full text-left px-4 py-2 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 text-emerald-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Mark as Recovered
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          handleDeleteCart();
                        }}
                        disabled={isBusy}
                        className="w-full text-left px-4 py-2 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/20 text-rose-600 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Delete Cart Record
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Mobile 2-row compact Topbar */}
          <div className="sm:hidden flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <button type="button" onClick={handleBack} className="p-1 -ml-1 text-gray-500 shrink-0 cursor-pointer">
                  <ArrowLeft className="h-4.5 w-4.5" />
                </button>
                <span className="text-sm font-black text-gray-900 dark:text-white truncate">
                  {cart.customerName || `Cart ${cartShortId}`}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenEditCart}
                  disabled={isBusy}
                  className="px-2.5 h-6 rounded-md bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 text-[11px] font-bold active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Edit
                </button>
                {!cart.orderPlaced && hasPhone && cart.items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleConvertToOrder}
                    disabled={isBusy}
                    aria-busy={converting || undefined}
                    className="inline-flex items-center justify-center gap-1 min-w-[42px] px-2.5 h-6 rounded-md bg-[#008060] text-white text-[11px] font-bold active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {converting ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Order'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDeleteCart}
                  disabled={isBusy}
                  aria-busy={deletePending || undefined}
                  className="inline-flex items-center justify-center px-2 h-6 rounded-md bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
                  title="Delete cart"
                >
                  {deletePending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                <span className={`inline-flex items-center border rounded px-1.5 py-0.5 text-[10px] font-bold uppercase leading-tight shrink-0 ${statusBadgeClass}`}>
                  {statusLabel}
                </span>
                <span className="text-[10.5px] text-gray-400 truncate">
                  {safeFormatDate(cart.createdAt)}
                </span>
              </div>
              <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-md overflow-hidden bg-white dark:bg-[#16162a] shrink-0">
                <button
                  type="button"
                  onClick={handleNavigatePrev}
                  disabled={!prevCartId}
                  className="w-6 h-6 flex items-center justify-center text-gray-600 disabled:opacity-30 border-r border-gray-200 text-xs font-bold"
                >
                  &larr;
                </button>
                {currentIndexDisplay && (
                  <span className="px-1.5 h-6 flex items-center justify-center text-[10px] font-bold text-gray-600 border-r border-gray-200 bg-gray-50/50">
                    {currentIndexDisplay}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleNavigateNext}
                  disabled={!nextCartId}
                  className="w-6 h-6 flex items-center justify-center text-gray-600 disabled:opacity-30 text-xs font-bold"
                >
                  &rarr;
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isEditingCart ? (
        <AbandonedCartEditor
          cart={cart}
          settings={settings}
          products={allProducts}
          onSave={(updated) => {
            setCart(updated);
            handleCloseEditCart();
            router.refresh();
          }}
          onCancel={handleCloseEditCart}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-3 sm:gap-4 items-start">
          {/* Main Left Column */}
          <div className="flex flex-col gap-3 sm:gap-4">
            {/* Items Left in Cart */}
            <div className="bg-white dark:bg-[#16162a] rounded-xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
              <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-gray-200 dark:border-gray-800 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1 border rounded-[5px] px-2 py-0.5 text-[11px] font-bold uppercase ${statusBadgeClass}`}>
                    {statusLabel} ({cart.items.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleOpenEditCart}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Edit className="h-3.5 w-3.5" />
                  <span>Edit Items</span>
                </button>
              </div>

              {(cart.items || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">No items in cart.</div>
              ) : (
                cart.items.map((item, idx) => {
                  const variantDetails = getItemVariant(item);
                  const imgUrl = variantDetails.imageUrl || item.product?.images?.[0]?.url || '';
                  const productId = item.product_id || item.product?.id;
                  const unitPrice = Number(item.unit_price ?? item.price ?? item.product?.price ?? 0);
                  const qty = Number(item.quantity ?? 1);
                  const lineTotal = Number(item.total ?? unitPrice * qty);

                  return (
                    <div
                      key={idx}
                      className="flex items-center sm:items-start gap-2.5 sm:gap-3.5 px-3 py-2.5 sm:px-4 sm:py-3 border-b border-gray-100 dark:border-gray-800/80 last:border-b-0"
                    >
                      <TableThumbnail
                        url={imgUrl || null}
                        alt={item.product?.name || item.name || 'Product'}
                        onPreview={(url) => setLightboxImage(url)}
                        className="w-11 h-11 sm:w-13 sm:h-13 rounded-lg flex-shrink-0"
                        fallbackIcon={<ShoppingBag className="h-5 w-5 text-gray-400" />}
                        quantity={qty}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start gap-1.5">
                          <span className="text-xs sm:text-[13.5px] font-bold text-gray-900 dark:text-white leading-snug line-clamp-1 sm:line-clamp-2 select-text" title={item.product?.name || item.name || 'Product'}>
                            {item.product?.name || item.name || 'Product'}
                          </span>
                          {productId && (
                            <a
                              href={`/admin/products/${productId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center p-0.5 text-blue-600/70 hover:text-blue-600 dark:text-blue-400/70 shrink-0 mt-0.5"
                              title="Open product in editor (new tab)"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-1">
                          {variantDetails.chips.map((chip, cIdx) => (
                            <span
                              key={cIdx}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] sm:text-[11px] font-semibold border ${
                                chip.label.toLowerCase() === 'size'
                                  ? 'bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/70 dark:border-indigo-800/60 font-bold'
                                  : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200/70 dark:border-gray-700/60'
                              }`}
                            >
                              <span className="text-gray-500 dark:text-gray-400 font-normal">{chip.label}:</span>
                              <span className="font-bold">{chip.value}</span>
                            </span>
                          ))}

                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] sm:text-[11px] font-semibold bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-300 border border-gray-200/60 dark:border-gray-800">
                            <span className="text-gray-400 font-normal">Qty:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{qty}</span>
                          </span>

                          {qty > 1 && (
                            <span className="text-[10px] sm:text-[11px] text-gray-400">
                              ({formatPrice(unitPrice, settings.currency_symbol)} ea)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="font-bold text-xs sm:text-sm text-gray-900 dark:text-white text-right shrink-0 whitespace-nowrap pl-2">
                        {formatPrice(lineTotal, settings.currency_symbol)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Cart Value Summary */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden p-4">
              <div className="flex justify-between py-1.5 text-[13px] text-gray-600 dark:text-gray-400">
                <span>Cart Subtotal</span>
                <span>{formatPrice(cart.subtotal, settings.currency_symbol)}</span>
              </div>
              <div className="flex justify-between py-1.5 text-[13px] text-gray-600 dark:text-gray-400">
                <span>Currency Context</span>
                <span>{cart.currency}</span>
              </div>
              {cart.orderId && (
                <div className="flex justify-between py-1.5 text-[13px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span>Converted Order</span>
                  <Link href={`/admin/orders/detail?id=${cart.orderId}`} className="hover:underline inline-flex items-center gap-1">
                    <span>Open Order</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              )}
              <div className="flex justify-between py-2 mt-1 border-t border-gray-200 dark:border-gray-800 text-[13.5px]">
                <span className="font-bold">Total Estimated Value</span>
                <span className="font-bold">{formatPrice(cart.subtotal, settings.currency_symbol)}</span>
              </div>
            </div>

            {/* Recovery Actions Card */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-bold text-gray-800 dark:text-gray-200">Recovery Actions</span>
                {cart.orderPlaced && (
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Recovered</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!cart.orderPlaced && hasPhone && cart.items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleConvertToOrder}
                    disabled={isBusy}
                    aria-busy={converting || undefined}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold cursor-pointer active:scale-95 transition-all shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {converting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShoppingBag className="h-3.5 w-3.5" />}
                    <span>{converting ? 'Creating Order...' : 'Convert to Order'}</span>
                  </button>
                )}
                {hasPhone && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer active:scale-95 transition-all shadow-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Direct WhatsApp Recovery</span>
                  </a>
                )}
                {hasEmail && (
                  <a
                    href={emailUrl}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer active:scale-95 transition-all shadow-xs"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>Direct Email Recovery</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleCopyCartInfo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs font-bold cursor-pointer"
                >
                  {copiedKey === 'cart' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copy Cart Info</span>
                </button>
              </div>
            </div>

            {/* Timeline & Comments Card — Exact same as Orders */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 space-y-4">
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

              <div className="space-y-3">
                {[...(cart.statusLogs || [])].reverse().map((log) => {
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
                                  onClick={() => {
                                    setEditingCommentId(log.id);
                                    setEditingCommentText(log.notes || '');
                                  }}
                                  disabled={isBusy}
                                  className="text-gray-400 hover:text-blue-600 cursor-pointer active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                                  title="Edit comment"
                                >
                                  <Edit className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTimelineComment(log.id)}
                                  disabled={isBusy}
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
                                disabled={isBusy}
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
                                disabled={isBusy}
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
                            }>
                              {log.notes}
                            </p>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Baseline system events */}
                {cart.orderPlaced && (
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600">
                      <Check className="h-3 w-3" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900 dark:text-white">Cart recovered / order placed</span>
                        {cart.recoveredAt && (
                          <span className="text-[10px] text-gray-400 whitespace-nowrap">
                            {safeFormatLogDate(cart.recoveredAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500">
                    <Clock className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-gray-900 dark:text-white">Abandoned cart created</span>
                      <span className="text-[10px] text-gray-400 whitespace-nowrap">
                        {safeFormatLogDate(cart.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Sidebar: Notes & Editable Customer Details */}
          <div className="flex flex-col gap-4 min-w-0 max-w-full">
            {/* Notes Card */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-4 min-w-0">
              <div className="flex justify-between items-center mb-2.5">
                <span className="text-[13.5px] font-bold text-gray-900 dark:text-white">Notes</span>
                <button
                  type="button"
                  onClick={() => setIsEditingNotes(!isEditingNotes)}
                  disabled={isBusy}
                  className="p-1 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer active:scale-90 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Edit note"
                >
                  <Edit className="h-4 w-4" />
                </button>
              </div>
              {isEditingNotes ? (
                <div className="space-y-2">
                  <textarea
                    value={editNotesValue}
                    onChange={(e) => setEditNotesValue(e.target.value)}
                    placeholder="Enter internal note or follow-up details..."
                    rows={3}
                    className="w-full text-xs p-2.5 border border-gray-300 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveNotes}
                      disabled={isBusy}
                      aria-busy={isPending('notes-save') || undefined}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer active:scale-95 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isPending('notes-save') && <Loader2 className="h-3 w-3 animate-spin" />}
                      {isPending('notes-save') ? 'Saving...' : 'Save Note'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingNotes(false)}
                      disabled={isBusy}
                      className="px-3 py-1.5 border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 text-xs font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <StructuredNotesList notes={cart.notes} emailHrefOverride={emailUrl || undefined} />
              )}
            </div>

            {/* Customer Card — Inline Editable Matching OrderCustomerCard */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3.5 flex items-center justify-between border-b border-gray-200 dark:border-gray-800">
                <div className="text-[13.5px] font-bold text-gray-900 dark:text-white">Customer</div>
                {!isEditingCustomer ? (
                  <button
                    type="button"
                    onClick={() => setIsEditingCustomer(true)}
                    disabled={isBusy}
                    className="w-7 h-7 rounded flex items-center justify-center text-gray-500 hover:bg-[#f1f1f1] dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer active:scale-90 disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Edit Customer"
                  >
                    <Edit className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsEditingCustomer(false)}
                      disabled={isBusy}
                      className="text-[12px] font-medium text-gray-600 px-1.5 hover:underline cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCustomer}
                      disabled={isBusy}
                      aria-busy={isPending('customer-save') || undefined}
                      className="inline-flex items-center gap-1 text-[12px] font-bold text-blue-600 px-1.5 hover:underline cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isPending('customer-save') && <Loader2 className="h-3 w-3 animate-spin" />}
                      {isPending('customer-save') ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                )}
              </div>

              <div className="p-4">
                {isEditingCustomer ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Name</label>
                        <input
                          type="text"
                          value={editCustomerName}
                          onChange={(e) => setEditCustomerName(e.target.value)}
                          className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Phone</label>
                        <input
                          type="text"
                          value={editCustomerPhone}
                          onChange={(e) => setEditCustomerPhone(e.target.value)}
                          className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Email</label>
                      <input
                        type="email"
                        value={editCustomerEmail}
                        onChange={(e) => setEditCustomerEmail(e.target.value)}
                        className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Address</label>
                      <input
                        type="text"
                        value={editAddress}
                        onChange={(e) => setEditAddress(e.target.value)}
                        className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Apt/Suite</label>
                      <input
                        type="text"
                        value={editApt}
                        onChange={(e) => setEditApt(e.target.value)}
                        className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">City</label>
                        <input
                          type="text"
                          list={PK_CITY_LIST_ID}
                          value={editCity}
                          onChange={(e) => setEditCity(e.target.value)}
                          className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                        />
                        <CityDatalist />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1">Postal Code</label>
                        <input
                          type="text"
                          value={editPostal}
                          onChange={(e) => setEditPostal(e.target.value)}
                          className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <AdminCustomerInfoBody
                    customerName={cart.customerName}
                    phone={cart.customerPhone}
                    whatsappHref={whatsappUrl}
                    email={cart.customerEmail}
                    emailHref={emailUrl || undefined}
                    address={cart.customerAddress}
                    apartment={cart.customerApartment}
                    city={cart.customerCity}
                    postalCode={cart.customerPostalCode}
                    emptyNameFallback="Anonymous Shopper"
                    emptyAddressFallback="No address entered yet"
                    showBillingAddress
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ImagePreviewModal url={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
