'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Lock, Send } from '@/components/common/Icons';
import { formatPrice } from '@/lib/utils/whatsapp';

const subscribeNoop = () => () => {};

interface StickyCheckoutBarProps {
  total: number;
  itemCount: number;
  currencySymbol: string;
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
 * Shape: a full-width 56px action strip pinned exactly one layer above the
 * mobile bottom nav (`--offset-cart-bar`) and flush to the viewport edges on
 * desktop. Left = item count + payable total, right = the single primary CTA
 * (44px target). No share button here — sharing lives in the cart header so
 * this strip stays a pure "keep going" affordance on a 320px screen.
 *
 * It stays hidden while the real in-page CTA is on screen, so the page never
 * shows two CTAs at once. Theme colours come from CSS variables.
 *
 * Text uses <span> (not <p>) on purpose: the global unlayered `p` base rule
 * renders every paragraph at 16px and would override these utility sizes.
 */
export default function StickyCheckoutBar({
  total,
  itemCount,
  currencySymbol,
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
  const priceText = formatPrice(total, currencySymbol);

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
      className={`keyboard-hide fixed inset-x-0 z-[var(--z-sticky-cta)] transition-all duration-300 ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-full opacity-0'
      }`}
      style={{ bottom: 'var(--offset-cart-bar)' }}
      aria-hidden={!visible}
    >
      <div className="border-t border-gray-200/80 dark:border-white/10 bg-white/97 dark:bg-[#16162a]/97 shadow-[0_-8px_28px_rgba(0,0,0,0.12)]">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-3 sm:px-4">
          {/* Left: count + payable total */}
          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 leading-none">
              {itemCount} item{itemCount === 1 ? '' : 's'}
            </span>
            <span className="block text-[16px] font-black text-gray-900 dark:text-white truncate leading-tight mt-1 tabular-nums">
              {priceText}
            </span>
          </div>

          {/* Right: the one action for this step */}
          {isSubmitMode ? (
            <button
              type="submit"
              form={formId}
              disabled={loading}
              tabIndex={visible ? 0 : -1}
              style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
              className={`flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 text-sm font-black text-white select-none transition-all duration-200 active:scale-95 ${
                loading ? 'opacity-90 cursor-wait' : 'hover:brightness-105 cursor-pointer'
              }`}
              aria-label={`${actionLabel} — ${priceText}`}
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 shrink-0 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  <span>Placing…</span>
                </>
              ) : (
                <>
                  <span>{actionLabel}</span>
                  <Send className="h-4 w-4 shrink-0 opacity-90" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onCheckout}
              disabled={loading}
              aria-busy={loading || undefined}
              tabIndex={visible ? 0 : -1}
              className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 text-sm font-black text-white select-none transition-all duration-200 cursor-pointer active:scale-95 bg-[var(--secondary)] hover:bg-[var(--accent)] disabled:opacity-90 disabled:cursor-wait"
              aria-label={`${actionLabel} — ${priceText}`}
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 shrink-0 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden="true" />
                  <span>Opening…</span>
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4 shrink-0 opacity-90" />
                  <span>{actionLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
