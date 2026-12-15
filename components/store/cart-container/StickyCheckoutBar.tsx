'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Lock, ArrowRight } from '@/components/common/Icons';
import { formatPrice } from '@/lib/utils/whatsapp';
import ShareCartButton from './ShareCartButton';
import type { SharedCartLine } from '@/lib/cart/share-token';

const subscribeNoop = () => () => {};

interface StickyCheckoutBarProps {
  total: number;
  itemCount: number;
  currencySymbol: string;
  /** cart identities, so the share action works from the bar too */
  lines: SharedCartLine[];
  onCheckout: () => void;
  /** id of the in-page checkout button — the bar only appears once it scrolls away */
  watchId: string;
}

/**
 * Smart sticky checkout (app-style).
 *
 * Sits exactly one layer above the mobile bottom nav on phones
 * (`--offset-cart-bar` = nav height + safe-area) and floats bottom-center on
 * desktop. It stays hidden while the real checkout button is on screen, so the
 * page never shows two CTAs at once — it only rescues the user once that button
 * has scrolled out of view. Theme colours come from CSS variables; nothing is
 * hardcoded per store.
 */
export default function StickyCheckoutBar({
  total,
  itemCount,
  currencySymbol,
  lines,
  onCheckout,
  watchId,
}: StickyCheckoutBarProps) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [visible, setVisible] = useState(false);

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

          <ShareCartButton lines={lines} iconOnly />

          <button
            type="button"
            onClick={onCheckout}
            tabIndex={visible ? 0 : -1}
            className="flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl text-sm font-black text-white bg-[var(--secondary)] hover:bg-[var(--accent)] transition-colors duration-200 select-none cursor-pointer active:scale-95 shadow-sm shrink-0"
            aria-label={`Checkout — ${formatPrice(total, currencySymbol)}`}
          >
            <Lock className="h-4 w-4 shrink-0 opacity-80" />
            <span>Checkout</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
}
