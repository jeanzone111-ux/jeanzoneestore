'use client';

import { useState, useEffect, useRef, useTransition } from 'react';
import { formatPaymentMethodLabel } from '@/lib/utils/paymentMethodLabel';
import { useSearchParams, useRouter } from 'next/navigation';
import { StoreSettings, CartItem } from '@/lib/types';
import { isFeatureEnabled } from '@/lib/features/premium';
import { useCartStore } from '@/lib/store/cartStore';
import { CART_SESSION_KEY } from '@/lib/store/storageKeys';
import { generateWhatsAppMessage, buildWhatsAppURL, formatPrice } from '@/lib/utils/whatsapp';
import { trackEvent } from '@/lib/trackEvent';
import { toast } from 'sonner';
import { validateCouponCode } from '@/lib/services/coupons';
import { isValidPkMobile, normalizePkPhone } from '@/lib/phone';
import { getClientSiteUrl } from '@/lib/site-url';
import { invalidateClientSearchCatalog } from '@/lib/services/product-search/catalog-cache';
import { resolveShippingZone, resolveZoneShippingCost } from '@/lib/utils/shipping-zones';
import {
  computeOrderDiscountBreakdown,
  computeFinalTotal,
} from '@/lib/pricing/discounts';
import { useCartTimer } from './hooks/useCartTimer';
import { useCartMethods } from './hooks/useCartMethods';
import {
  useCheckoutFormState,
  persistCheckoutInfo,
  persistSaveInfoPreference,
  clearSavedCheckoutInfo,
} from './hooks/useCheckoutFormState';

interface ClientStockIssue {
  productId: string;
  variantId: string | null;
  productName: string;
  size: string | null;
  requested: number;
  available: number;
  reason: 'unavailable' | 'out_of_stock' | 'low_stock';
}

export type CartView = 'cart' | 'checkout' | 'success';

export function useCartContainerState(
  settings: StoreSettings,
  initialCustomer?: { id: string; name: string; email: string | null; phone: string | null } | null
) {
  const items = useCartStore((state) => state.items);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const totalPrice = useCartStore((state) => state.totalPrice());
  const clearCart = useCartStore((state) => state.clearCart);
  const appliedCoupon = useCartStore((state) => state.appliedCoupon);
  const applyCoupon = useCartStore((state) => state.applyCoupon);

  const [submitError, setSubmitError] = useState<{ message: string; whatsappFallbackUrl?: string } | null>(null);
  const idempotencyKeyRef = useRef<string>('');
  const checkoutRenderedAtRef = useRef<number>(0);
  const lastStockCheckAtRef = useRef<number>(0);
  const [honeypot, setHoneypot] = useState('');

  useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2);
    }
  }, []);

  const timerState = useCartTimer(settings);
  const methodsState = useCartMethods();

  const router = useRouter();
  const searchParams = useSearchParams();
  // URL is the single source of truth for the step: every step has its own
  // history entry, so browser back / swipe-back and the designed back button
  // return to the previous step with items and typed checkout details intact.
  const step = searchParams.get('step');
  const view: CartView = step === 'checkout' || step === 'success' ? step : 'cart';
  const [isViewPending, startViewTransition] = useTransition();

  useEffect(() => {
    if (view === 'checkout') {
      checkoutRenderedAtRef.current = Date.now();
    }
  }, [view]);

  // Live DB stock sync on mount, view switch, and tab focus (catches sold-out items before submit)
  const applyStockIssuesToCart = (cartItems: CartItem[], issues: ClientStockIssue[]) => {
    const removedNames: string[] = [];
    const adjustedNames: string[] = [];

    for (const issue of issues) {
      const matching = cartItems.filter((it) => {
        if (it.product?.id !== issue.productId) return false;
        if (issue.variantId) {
          if (it.selected_variant?.id) return it.selected_variant.id === issue.variantId;
          if (issue.size && it.selected_variant?.size) return it.selected_variant.size === issue.size;
        }
        return !issue.variantId || !it.selected_variant;
      });
      const label = issue.size ? `${issue.productName} (${issue.size})` : issue.productName;
      for (const it of matching) {
        if (issue.available <= 0) {
          removeItem(it.id);
          removedNames.push(label);
        } else if (it.quantity > issue.available) {
          updateQuantity(it.id, issue.available);
          adjustedNames.push(`${label} (only ${issue.available} left)`);
        }
      }
    }

    const remainingCount = useCartStore.getState().items.length;
    return { removedNames, adjustedNames, remainingCount };
  };

  useEffect(() => {
    // Immediate localStorage clamp
    items.forEach((it) => {
      const stock = it.selected_variant ? it.selected_variant.stock : it.product.stock;
      const isExempt = Boolean(it.product.is_service || it.product.is_preorder);
      if (!isExempt && typeof stock === 'number') {
        if (stock <= 0) {
          removeItem(it.id);
        } else if (it.quantity > stock) {
          updateQuantity(it.id, stock);
        }
      }
    });

    if (items.length === 0 || (view !== 'cart' && view !== 'checkout')) return;

    let cancelled = false;
    const runLiveStockSync = (force = false) => {
      const currentItems = useCartStore.getState().items;
      if (currentItems.length === 0) return;
      const now = Date.now();
      if (!force && now - lastStockCheckAtRef.current < 4000) return;
      lastStockCheckAtRef.current = now;

      fetch('/api/cart/validate-stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: currentItems }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; stockIssues?: ClientStockIssue[] } | null) => {
          if (cancelled || !data || !Array.isArray(data.stockIssues) || data.stockIssues.length === 0) return;
          invalidateClientSearchCatalog();
          const { removedNames, adjustedNames, remainingCount } = applyStockIssuesToCart(
            useCartStore.getState().items,
            data.stockIssues
          );
          if (removedNames.length > 0 && remainingCount === 0) {
            toast.error(`Sorry! ${removedNames.join(', ')} is now sold out and was removed from your cart.`, { duration: 6000 });
            if (view === 'checkout') {
              setSubmitError(null);
              router.replace('/cart');
            }
          } else if (removedNames.length > 0 || adjustedNames.length > 0) {
            const notes: string[] = [];
            if (removedNames.length > 0) notes.push(`Sold out & removed: ${removedNames.join(', ')}`);
            if (adjustedNames.length > 0) notes.push(`Quantity updated: ${adjustedNames.join(', ')}`);
            toast.warning(notes.join(' · '), { duration: 6000 });
          }
        })
        .catch(() => {});
    };

    runLiveStockSync(true);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') runLiveStockSync(false);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const setView = (newView: CartView) => {
    if (newView === view) return;
    if (newView === 'checkout') {
      try {
        window.sessionStorage.setItem('cart_step_from', 'cart');
      } catch {}
      startViewTransition(() => {
        router.push('/cart?step=checkout');
      });
    } else if (newView === 'cart') {
      // History-aware back: if the visitor came from the cart step, pop the
      // checkout entry (exact previous entry, no new history entry). Direct
      // deep links replace instead so browser back still leaves cleanly.
      let cameFromCart = false;
      try {
        cameFromCart = window.sessionStorage.getItem('cart_step_from') === 'cart';
        if (cameFromCart) window.sessionStorage.removeItem('cart_step_from');
      } catch {}
      if (cameFromCart) {
        router.back();
      } else {
        router.replace('/cart');
      }
    } else {
      startViewTransition(() => {
        router.replace('/cart?step=success');
      });
    }
  };

  const {
    emailOrPhone, setEmailOrPhone,
    firstName, setFirstName,
    lastName, setLastName,
    address, setAddress,
    apartment, setApartment,
    city, setCity,
    postalCode, setPostalCode,
    phone, setPhone,
    saveInfo, setSaveInfo,
    notes, setNotes,
    placedOrder, setPlacedOrder,
    coordinates,
    markOrdered
  } = useCheckoutFormState(settings.currency || 'PKR', view, initialCustomer);

  const [discountCode, setDiscountCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (appliedCoupon && appliedCoupon.min_cart_amount && totalPrice < appliedCoupon.min_cart_amount) {
      applyCoupon(null);
      toast.error(`Coupon ${appliedCoupon.code} removed (Subtotal fell below Rs. ${appliedCoupon.min_cart_amount})`);
    }
  }, [totalPrice, appliedCoupon, applyCoupon]);

  useEffect(() => {
    if (view === 'checkout' && items.length > 0) {
      trackEvent('InitiateCheckout', {
        content_ids: items.map((item) => item.selected_variant?.id || item.product.id),
        content_type: 'product',
        value: totalPrice,
        currency: settings.currency || 'PKR',
        num_items: items.reduce((sum, item) => sum + item.quantity, 0),
      });
    }
  }, [view, items, totalPrice, settings.currency]);

  const selectedShipping = methodsState.shippingMethods.find((m) => m.id === methodsState.selectedShippingId);
  const selectedPayment = methodsState.paymentMethods.find((p) => p.id === methodsState.selectedPaymentId);
  const subtotal = totalPrice;
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);

  // City-based shipping zone (optional). When a zone matches the entered city, its cost
  // overrides the flat shipping-method cost. When no zones are configured, legacy flat cost wins.
  const matchedZone = resolveShippingZone(methodsState.shippingZones, city);
  const zoneResolved = resolveZoneShippingCost(matchedZone, subtotal);
  const baseShippingCost = zoneResolved ? zoneResolved.cost : (selectedShipping?.cost ?? 200);
  const shippingMethodLabel = matchedZone?.name ?? selectedShipping?.name ?? 'Standard Delivery';

  const freeShippingThreshold = settings.free_shipping_threshold ?? 2000;
  const qualifiesForFreeShipping =
    (zoneResolved?.free ?? false) ||
    (isFeatureEnabled(settings, 'free_shipping_bar') && subtotal >= freeShippingThreshold);
  const shippingCost = qualifiesForFreeShipping ? 0 : baseShippingCost;
  const amountToFreeShipping = Math.max(0, freeShippingThreshold - subtotal);
  const shippingPercent = Math.min((subtotal / freeShippingThreshold) * 100, 100);

  const volumeDiscountThreshold = settings.volume_discount_threshold ?? 3;
  const volumeDiscountPercentage = settings.volume_discount_percentage ?? 10;
  const qualifiesForVolumeDiscount =
    isFeatureEnabled(settings, 'volume_discounts') && itemCount >= volumeDiscountThreshold;
  const { volumeDiscountAmount, couponDiscountAmount, discountAmount } = computeOrderDiscountBreakdown({
    subtotal,
    itemCount,
    coupon: appliedCoupon,
    rules: {
      volumeDiscountsEnabled: isFeatureEnabled(settings, 'volume_discounts'),
      volumeDiscountThreshold,
      volumeDiscountPercentage,
    },
  });
  const finalTotal = computeFinalTotal(subtotal, discountAmount, shippingCost);

  const handleApplyDiscount = async (e: React.MouseEvent) => {
    e.preventDefault();
    const clean = discountCode.trim().toUpperCase();
    if (!clean) return;

    if (applyingCoupon) return;
    setApplyingCoupon(true);
    setCouponError('');
    try {
      const result = await validateCouponCode(clean, subtotal);
      if (result && 'coupon' in result) {
        applyCoupon(result.coupon);
        setDiscountCode('');
        setCouponError('');
        toast.success(`Coupon "${result.coupon.code}" applied successfully!`);
      } else if (result && 'error' in result) {
        setCouponError(result.error);
      } else {
        setCouponError('Invalid or expired coupon code');
      }
    } catch {
      setCouponError('Invalid or expired coupon code');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Double-submit guard: ignore re-entry while an order is already in flight
    if (loading) return;

    if (items.length === 0) {
      toast.error('Your cart is empty.');
      return;
    }

    // Strict client-side stock validation
    for (const it of items) {
      const stock = it.selected_variant ? it.selected_variant.stock : it.product.stock;
      const isExempt = Boolean(it.product.is_service || it.product.is_preorder);
      if (!isExempt && typeof stock === 'number') {
        if (stock <= 0) {
          toast.error(`"${it.product.name}" is sold out and has been removed.`);
          removeItem(it.id);
          invalidateClientSearchCatalog();
          if (useCartStore.getState().items.length === 0) {
            setSubmitError(null);
            router.replace('/cart');
          }
          return;
        }
        if (it.quantity > stock) {
          toast.warning(`"${it.product.name}" has only ${stock} available. Cart adjusted — tap Confirm Order to proceed.`);
          updateQuantity(it.id, stock);
          return;
        }
      }
    }

    const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
    if (!fullName) {
      toast.error('Please enter your name');
      return;
    }
    if (!address.trim()) {
      toast.error('Please enter your shipping address');
      return;
    }
    if (!city.trim()) {
      toast.error('Please enter your city');
      return;
    }

    // Smart phone fallback: if top Contact field holds a valid PK phone and bottom phone is blank, reuse it
    const effectivePhone = phone.trim() || (isValidPkMobile(emailOrPhone.trim()) ? emailOrPhone.trim() : '');
    if (!effectivePhone) {
      toast.error('Please enter your phone number');
      return;
    }
    if (!isValidPkMobile(effectivePhone)) {
      toast.error('Enter a valid Pakistani mobile number (e.g. 0300 1234567)');
      return;
    }
    if (methodsState.paymentMethods.length > 0 && !methodsState.selectedPaymentId) {
      toast.error('Please select a payment method');
      return;
    }

    try {
      setLoading(true);
      setSubmitError(null);

      const normalizedPhone = normalizePkPhone(effectivePhone);
      const formattedAddress = [
        `Address: ${address.trim()}`,
        apartment.trim() ? `Apt/Suite: ${apartment.trim()}` : '',
        `City: ${city.trim()}`,
        postalCode.trim() ? `Postal: ${postalCode.trim()}` : '',
        `Phone: ${normalizedPhone}`,
        emailOrPhone.trim() ? `Contact: ${emailOrPhone.trim()}` : '',
        notes.trim() ? `Notes: ${notes.trim()}` : '',
        coordinates.trim() ? `Coordinates: ${coordinates.trim()}` : '',
        `Payment Method: ${formatPaymentMethodLabel(selectedPayment?.name)}`,
        volumeDiscountAmount > 0
          ? `Volume Discount: -${formatPrice(volumeDiscountAmount, settings.currency_symbol)}`
          : '',
        couponDiscountAmount > 0
          ? `Coupon Discount (${appliedCoupon?.code}): -${formatPrice(couponDiscountAmount, settings.currency_symbol)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const checkoutRes = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: fullName,
          customerPhone: normalizedPhone,
          customerEmail: emailOrPhone.includes('@') ? emailOrPhone.trim() : undefined,
          items,
          subtotal,
          total: finalTotal,
          notes: formattedAddress,
          shippingCost,
          discountAmount,
          discountCode: appliedCoupon?.code,
          shippingMethodName: shippingMethodLabel,
          shippingAddress: {
            name: fullName,
            phone: normalizedPhone,
            email: emailOrPhone.includes('@') ? emailOrPhone.trim() : undefined,
            address1: address.trim(),
            address2: apartment.trim() || undefined,
            city: city.trim(),
            postalCode: postalCode.trim() || undefined,
            country: 'Pakistan',
            paymentMethod: selectedPayment?.name ?? 'Cash on delivery',
          },
          idempotencyKey: idempotencyKeyRef.current || undefined,
          honeypot: honeypot || undefined,
          renderedAt: checkoutRenderedAtRef.current || undefined,
        }),
      });

      const checkoutJson = (await checkoutRes.json().catch(() => ({}))) as {
        success?: boolean;
        order?: { id: string; order_number: string; access_token?: string | null };
        error?: string;
        code?: string;
        stockIssues?: ClientStockIssue[];
      };

      if (checkoutRes.status === 409 && checkoutJson.code === 'INSUFFICIENT_STOCK' && Array.isArray(checkoutJson.stockIssues)) {
        invalidateClientSearchCatalog();
        const { removedNames, adjustedNames, remainingCount } = applyStockIssuesToCart(
          items,
          checkoutJson.stockIssues
        );
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : Math.random().toString(36).substring(2);

        // Never render the scary "Order Needs Attention / failed" fallback card for sold-out stock updates.
        setSubmitError(null);

        if (remainingCount === 0) {
          const soldList = removedNames.length > 0 ? removedNames.join(', ') : 'The selected item(s)';
          toast.error(`Sorry! ${soldList} just went out of stock and was removed from your cart.`, {
            duration: 6000,
          });
          router.replace('/cart');
          return;
        }

        const parts: string[] = [];
        if (removedNames.length > 0) parts.push(`Sold out & removed: ${removedNames.join(', ')}`);
        if (adjustedNames.length > 0) parts.push(`Quantity updated: ${adjustedNames.join(', ')}`);
        const stockMsg =
          parts.length > 0
            ? `${parts.join(' · ')}. Your cart & total have been updated — tap Confirm Order to proceed.`
            : checkoutJson.error || 'Cart updated to match live stock. Tap Confirm Order to proceed.';

        toast.warning(stockMsg, { duration: 7000 });
        return;
      }

      if (!checkoutRes.ok || !checkoutJson.order) {
        throw new Error(checkoutJson.error || 'Could not submit your order.');
      }

      const order = checkoutJson.order;
      const orderTrackUrl = order.access_token
        ? `${getClientSiteUrl()}/order/${order.access_token}`
        : undefined;

      persistSaveInfoPreference(saveInfo);
      if (saveInfo) {
        persistCheckoutInfo({
          emailOrPhone: emailOrPhone.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          address: address.trim(),
          apartment: apartment.trim(),
          city: city.trim(),
          postalCode: postalCode.trim(),
          phone: normalizedPhone,
        });
      } else {
        clearSavedCheckoutInfo();
      }

      const baseMsg = generateWhatsAppMessage(items, settings);
      const fullMsg = [
        baseMsg,
        '',
        '*Shipping Details:*',
        `• Name: ${fullName}`,
        `• Phone: ${normalizedPhone}`,
        `• Address: ${address.trim()}`,
        apartment.trim() ? `• Apt/Suite: ${apartment.trim()}` : '',
        `• City: ${city.trim()}`,
        postalCode.trim() ? `• Postal: ${postalCode.trim()}` : '',
        emailOrPhone.trim() ? `• Contact: ${emailOrPhone.trim()}` : '',
        notes.trim() ? `• Notes: ${notes.trim()}` : '',
        volumeDiscountAmount > 0
          ? `• Volume Discount: -${formatPrice(volumeDiscountAmount, settings.currency_symbol)}`
          : '',
        couponDiscountAmount > 0
          ? `• Coupon Discount (${appliedCoupon?.code}): -${formatPrice(couponDiscountAmount, settings.currency_symbol)}`
          : '',
        `• Shipping: ${shippingMethodLabel} (${formatPrice(shippingCost, settings.currency_symbol)})`,
        `• Payment Method: ${formatPaymentMethodLabel(selectedPayment?.name)}`,
        `*Grand Total: ${formatPrice(finalTotal, settings.currency_symbol)}*`,
        '',
        `• Order No: ${order.order_number}`,
        orderTrackUrl ? `• Track: ${orderTrackUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      trackEvent('Purchase', {
        transaction_id: order.order_number || order.id,
        value: finalTotal,
        currency: settings.currency || 'PKR',
        content_ids: items.map((item) => item.selected_variant?.id || item.product.id),
        content_type: 'product',
        num_items: items.reduce((sum, item) => sum + item.quantity, 0),
      });

      const whatsappUrl = buildWhatsAppURL(settings.whatsapp_number || '923001234567', fullMsg);

      const orderData = {
        orderNumber: order.order_number,
        createdAt: new Date().toISOString(),
        total: finalTotal,
        items: [...items],
        customerName: fullName,
        phone: normalizedPhone,
        address: address.trim(),
        apartment: apartment.trim(),
        city: city.trim(),
        postalCode: postalCode.trim(),
        emailOrPhone: emailOrPhone.trim(),
        shippingMethodName: shippingMethodLabel,
        shippingCost: shippingCost,
        subtotal: subtotal,
        discountAmount: discountAmount,
        paymentMethodName: selectedPayment?.name ?? 'Cash on delivery',
        paymentInstructions: selectedPayment?.instructions ?? undefined,
        orderTrackUrl,
        whatsappUrl,
      };

      localStorage.setItem('last_placed_order', JSON.stringify(orderData));
      setPlacedOrder(orderData);
      setSubmitError(null);

      // Non-blocking markOrdered (never delays customer transition)
      markOrdered(order.id).catch(() => {});

      if (typeof window !== 'undefined') {
        localStorage.removeItem(CART_SESSION_KEY);
      }

      clearCart();
      invalidateClientSearchCatalog();
      router.replace('/cart?step=success');

      // WhatsApp Redirect — in iOS/Android standalone PWA, NEVER navigate the PWA WebView itself
      // via window.location.assign (that leaves the PWA stuck on a blank white screen after handoff).
      if (settings.enable_whatsapp_redirect !== false) {
        const isStandalonePwa =
          typeof window !== 'undefined' &&
          (window.matchMedia?.('(display-mode: standalone)').matches ||
            Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));

        if (isStandalonePwa) {
          toast.success('Order placed! Opening WhatsApp...');
          setTimeout(() => {
            const opened = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
            if (!opened) {
              const a = document.createElement('a');
              a.href = whatsappUrl;
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              document.body.appendChild(a);
              a.click();
              a.remove();
            }
          }, 300);
        } else {
          toast.success('Order placed! Redirecting to WhatsApp...');
          setTimeout(() => {
            try {
              window.location.assign(whatsappUrl);
            } catch {
              window.location.href = whatsappUrl;
            }
          }, 250);
        }
      } else {
        toast.success('Order placed successfully! Thank you.');
      }
    } catch (err: unknown) {
      console.error('[checkout] Order submit error:', err);
      const errMsg = (err as Error)?.message || 'Could not submit your order automatically. Your cart is saved.';
      const fullNameFallback = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
      const phoneFallback = phone.trim() || emailOrPhone.trim();

      const storeBrandName = settings.store_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Online Store';
      const fallbackMsg = [
        `*Order Fallback — ${storeBrandName}*`,
        '',
        `• Customer: ${fullNameFallback}`,
        `• Phone: ${phoneFallback}`,
        `• Address: ${address.trim()}${apartment.trim() ? `, ${apartment.trim()}` : ''}, ${city.trim()}`,
        `• Items:`,
        ...items.map(
          (it) => `  - ${it.product.name} (${it.selected_variant?.color || ''} ${it.selected_variant?.size || ''}) x${it.quantity} - Rs. ${it.unit_price * it.quantity}`
        ),
        `• Shipping: ${shippingMethodLabel} (Rs. ${shippingCost})`,
        `• Total: ${formatPrice(finalTotal, settings.currency_symbol)}`,
        `• Payment: ${selectedPayment?.name ?? 'Cash on delivery'}`,
      ].filter(Boolean).join('\n');

      const whatsappFallbackUrl = buildWhatsAppURL(
        settings.whatsapp_number || '923001234567',
        fallbackMsg
      );

      setSubmitError({
        message: errMsg,
        whatsappFallbackUrl,
      });

      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const summaryProps = {
    settings,
    items,
    subtotal,
    itemCount,
    shippingCost,
    loadingMethods: methodsState.loadingMethods,
    appliedCoupon,
    applyCoupon,
    discountCode,
    setDiscountCode,
    couponError,
    setCouponError,
    handleApplyDiscount,
    applyingCoupon,
    qualifiesForFreeShipping,
    freeShippingThreshold,
    amountToFreeShipping,
    shippingPercent,
    qualifiesForVolumeDiscount,
    volumeDiscountThreshold,
    volumeDiscountPercentage,
    volumeDiscountAmount,
    couponDiscountAmount,
    finalTotal,
    removeItem,
    updateQuantity,
  };

  return {
    items,
    updateQuantity,
    removeItem,
    clearCart,
    view,
    setView,
    isViewPending,
    mounted: timerState.mounted,
    timeLeftStr: timerState.timeLeftStr,
    isTimerExpired: timerState.isTimerExpired,
    isConfirmingClear: timerState.isConfirmingClear,
    setIsConfirmingClear: timerState.setIsConfirmingClear,
    emailOrPhone,
    setEmailOrPhone,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    address,
    setAddress,
    apartment,
    setApartment,
    city,
    setCity,
    postalCode,
    setPostalCode,
    phone,
    setPhone,
    notes,
    setNotes,
    saveInfo,
    setSaveInfo,
    placedOrder,
    setPlacedOrder,
    shippingMethods: methodsState.shippingMethods,
    selectedShippingId: methodsState.selectedShippingId,
    setSelectedShippingId: methodsState.setSelectedShippingId,
    loadingMethods: methodsState.loadingMethods,
    paymentMethods: methodsState.paymentMethods,
    selectedPaymentId: methodsState.selectedPaymentId,
    setSelectedPaymentId: methodsState.setSelectedPaymentId,
    loadingPayments: methodsState.loadingPayments,
    shippingZones: methodsState.shippingZones,
    loading,
    itemCount,
    handleOrderSubmit,
    submitError,
    clearSubmitError: () => setSubmitError(null),
    summaryProps,
    router,
    honeypot,
    setHoneypot,
  };
}
