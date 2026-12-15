'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft, Trash2, ShoppingCart, Clock } from '@/components/common/Icons';
import ShareCartButton from './ShareCartButton';
import type { SharedCartLine } from '@/lib/cart/share-token';
import { HEADER_GHOST_BTN_CLASS, HEADER_GHOST_ICON_CLASS } from '@/lib/utils/styles';

interface CartHeaderProps {
  /** Total units in the cart (badge next to the title). */
  itemCount: number;
  /** Two-step clear: first tap arms, second tap clears (logic stays in the parent). */
  isConfirmingClear: boolean;
  onClearClick: () => void;
  /** Cart identities only — the share handler itself is untouched (RULE E5). */
  shareLines: SharedCartLine[];
  /** Reservation banner — hidden entirely when the timer feature is off. */
  showTimer: boolean;
  isTimerExpired: boolean;
  /** `mm:ss` countdown from the shared cart timer hook. */
  timeLeftStr: string;
}

/**
 * CartHeader — ONE header for every width (mobile-first, RULE F1b/D1).
 *
 * Replaces the old stacked control soup (a bordered "Clear" box, a bordered
 * "Share Cart" box and a floating "Reservation expired!" pill, each on its own
 * row, on a transparent background the page pattern showed through):
 *
 *   row 1  ‹ Back                                  ⤴   🗑      (44px, no wrap)
 *   row 2  🛒 Cart (4)
 *   row 3  ⏱ reservation banner, full width, one shape, equal height both states
 *
 * UI only — cart logic, reservation timer, clear handler and share handler all
 * stay exactly where they were. The header paints a solid brand-tinted surface
 * so nothing behind it (patterns/effects) can clutter the controls.
 */
export default function CartHeader({
  itemCount,
  isConfirmingClear,
  onClearClick,
  shareLines,
  showTimer,
  isTimerExpired,
  timeLeftStr,
}: CartHeaderProps) {
  const showBanner = showTimer && Boolean(timeLeftStr);

  return (
    <header
      className="cart-header-shell -mx-4 -mt-8 px-4 pt-2.5 pb-2.5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 border-b border-slate-200 dark:border-gray-800"
      data-cart-header
    >
      {/* ── Row 1: Back | Share · Clear (44px, never wraps) ── */}
      <div className="flex h-11 flex-nowrap items-center justify-between gap-2">
        <Link
          href="/"
          className="flex h-11 min-w-0 items-center gap-1 pl-0 pr-2 text-[15px] font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-gray-300 dark:hover:text-white select-none"
        >
          <ChevronLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="truncate">Back</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <ShareCartButton lines={shareLines} variant="ghost" label="Share" />

          <button
            type="button"
            onClick={onClearClick}
            aria-label={isConfirmingClear ? 'Confirm clear cart' : 'Clear cart'}
            title={isConfirmingClear ? 'Confirm clear cart' : 'Clear cart'}
            aria-pressed={isConfirmingClear}
            className={`${HEADER_GHOST_BTN_CLASS} ${
              isConfirmingClear
                ? 'rounded-xl bg-rose-500 pr-2 text-white hover:bg-rose-600 hover:text-white md:px-3'
                : 'text-slate-600 hover:text-red-500 md:hover:text-red-500'
            }`}
          >
            <span className={`${HEADER_GHOST_ICON_CLASS} ${isConfirmingClear ? 'group-hover:bg-rose-600 group-active:bg-rose-600' : ''}`}>
              <Trash2
                className={`h-5 w-5 ${
                  isConfirmingClear
                    ? 'animate-bounce motion-reduce:animate-none'
                    : 'transition-colors group-hover:text-red-500 group-active:text-red-500'
                }`}
                aria-hidden="true"
              />
            </span>
            <span className="hidden text-xs font-bold md:inline">
              {isConfirmingClear ? 'Confirm?' : 'Clear'}
            </span>
          </button>
        </div>
      </div>

      {/* ── Row 2: 🛒 Cart + count badge (single line at every width) ── */}
      <h1 className="mt-2 flex flex-nowrap items-center gap-2 whitespace-nowrap text-[clamp(22px,6.6vw,26px)] font-black leading-none tracking-tight text-slate-900 dark:text-white md:text-[32px]">
        <ShoppingCart className="h-6 w-6 shrink-0 text-accent" aria-hidden="true" />
        <span>Cart</span>
        <span
          className="ml-0.5 shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold leading-5 text-slate-600 tabular-nums dark:bg-white/10 dark:text-gray-300"
          aria-label={`${itemCount} item${itemCount === 1 ? '' : 's'}`}
        >
          {itemCount}
        </span>
      </h1>

      {/* ── Row 3: reservation banner (one shape, equal height in both states) ── */}
      {showBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-2 flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-[5px] ${
            isTimerExpired
              ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400'
              : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400'
          }`}
        >
          <div className="flex min-w-0 items-start gap-2">
            <Clock className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="cart-banner-title">
                {isTimerExpired ? 'Reservation expired' : 'Cart reserved'}
              </p>
              <p
                className={`cart-banner-sub ${
                  isTimerExpired
                    ? 'text-rose-500/90 dark:text-rose-400/80'
                    : 'text-amber-600/90 dark:text-amber-400/80'
                }`}
              >
                {isTimerExpired ? 'Stock may sell out. Checkout soon.' : 'Checkout before it releases.'}
              </p>
            </div>
          </div>

          {!isTimerExpired && (
            <span className="cart-banner-time shrink-0">{timeLeftStr}</span>
          )}
        </div>
      )}
    </header>
  );
}
