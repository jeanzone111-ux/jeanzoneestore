'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Lock, ArrowRight, Send } from '@/components/common/Icons';
import { formatPrice } from '@/lib/utils/whatsapp';
import ShareCartButton from './ShareCartButton';
import type { SharedCartLine } from '@/lib/cart/share-token';

const subscribeNoop = () => () => {};

interface StickyCheckoutBarProps {
  total: number;
  itemCount: number;
  currencySymbol: string;
  /** cart identities, so the share action works from the bar too */
  lines?: SharedCartLine[];
  /** id of the in-page CTA — the bar only appears once that CTA scrolls away */
  watchId: string;
  // ── Mode A (cart step): navigate to the checkout view ──
  onCheckout?: () => void;
  // ── Mode B (checkout step): submit the checkout <form> natively ──
  formId?: string;
  loading?: boolean;
  /** visible label — "Checkout" on the cart step, "Confirm Order" on checkout */
  label?: string;
}

/**
 * Smart sticky action bar (app-style) — ONE component for both cart steps.
 *
 * Cart step  → "Checkout" (secondary colour, navigates).
 * Checkout   → "Confirm Order" (primary colour, natively submits the form via
 *              the `form` attribute, so the server action path is identical to
 *              the in-page button; no duplicated submit logic).
 *
 * Sits exactly one layer above the mobile bottom nav on phones
 * (`--offset-cart-bar` = nav height + safe-area) and floats bottom-center on
 * desktop. It stays hidden while the real CTA is on screen, so the page never
 * shows two CTAs at once — it only rescues the user once that CTA has scrolled
 * out of view. Theme colours come from CSS variables; nothing hardcoded.
 */
export default function StickyCheckoutBar({
  total,
  itemCount,
  currencySymbol,
  lines = [],
  watchId,
  onCheckout,
  formId,
  loading = false,
  label,
}: StickyCheckoutBarProps) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [visible, setVisible] = useState(false);

  const isSubmitMode = Boolean(formId);
  const actionLabel = label || (isSubmitMode ? 'Confirm Order' : 'Checkout');

  useEffect(() => {
    if (!mounted) return;
    const target = document.getElementById(watchId);
    // No in-page CTA (e.g. hidden by layout) → always offer the sticky one.
    if (!target) {
      const rafId = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(rafId);
    }

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      { threshold: 0, rootMargin: '0px 0px -64px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [mounted, watchId]);

  if (!mounted) return null;

  return (
    <div
      className={`fixed inset-x-0 z-[var(--z-sticky-cta)] px-3 transition-all duration-300 ${
        visible ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-8'
      }`}
      style={{ bottom: 'var(--offset-cart-bar)' }}
      aria-hidden={!visible}
    >
      <div className="mx-auto max-w-md md:max-w-2xl">
        <div className="flex items-center gap-2 rounded-2xl border border-gray-200/90 dark:border-white/15 bg-white/95 dark:bg-[#16162a]/95 backdrop-blur-md shadow-[0_12px_36px_rgba(0,0,0,0.18)] px-2.5 py-2">
          <div className="min-w-0 flex-1 pl-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 leading-none">
              {itemCount} item{itemCount === 1 ? '' : 's'}
            </p>
            <p className="text-[15px] font-black text-gray-900 dark:text-white truncate leading-tight mt-1">
              {formatPrice(total, currencySymbol)}
            </p>
          </div>

          {lines.length > 0 && <ShareCartButton lines={lines} iconOnly />}

          {isSubmitMode ? (
            <button
              type="submit"
              form={formId}
              disabled={loading}
              tabIndex={visible ? 0 : -1}
              style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
              className={`flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-black text-white transition-all duration-200 select-none shrink-0 shadow-sm active:scale-95 ${
                loading ? 'opacity-90 cursor-wait' : 'hover:brightness-105 cursor-pointer'
              }`}
              aria-label={`${actionLabel} — ${formatPrice(total, currencySymbol)}`}
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
                  <span>Processing…</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 shrink-0 opacity-80" />
                  <span>{actionLabel}</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onCheckout}
              tabIndex={visible ? 0 : -1}
              className="flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-black text-white bg-[var(--secondary)] hover:bg-[var(--accent)] transition-colors duration-200 select-none cursor-pointer active:scale-95 shadow-sm shrink-0"
              aria-label={`${actionLabel} — ${formatPrice(total, currencySymbol)}`}
            >
              <Lock className="h-4 w-4 shrink-0 opacity-80" />
              <span>{actionLabel}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
