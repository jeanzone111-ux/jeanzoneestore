'use client';

import React from 'react';
import { Trash2, Clock } from '@/components/common/Icons';
import ShareCartButton from './ShareCartButton';
import StorePageHeader from '@/components/store/StorePageHeader';
import type { SharedCartLine } from '@/lib/cart/share-token';
import { HEADER_GHOST_ICON_CLASS } from '@/lib/utils/styles';

interface CartHeaderProps {
  /** Page title from customizer page-title settings. */
  title: string;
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
 * CartHeader — ONE compact header built on the shared `StorePageHeader`
 * (back + title + actions + breadcrumb, single row at every width).
 * The reservation banner (when enabled) sits as one compact row right below.
 * UI only — cart logic, timer and clear/share handlers are untouched.
 */
export default function CartHeader({
  title,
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
    <div data-cart-header>
      <StorePageHeader
        title={title}
        backLabel="Back"
        backHref="/"
        breadcrumb={[
          { label: 'Home', href: '/' },
          { label: title },
        ]}
        meta={
          <span
            className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold leading-5 text-slate-600 tabular-nums dark:bg-white/10 dark:text-gray-300"
            aria-label={`${itemCount} item${itemCount === 1 ? '' : 's'}`}
          >
            {itemCount}
          </span>
        }
        actions={
          <>
            <ShareCartButton lines={shareLines} variant="ghost" label="Share" />
            <button
              type="button"
              onClick={onClearClick}
              aria-label={isConfirmingClear ? 'Confirm clear cart' : 'Clear cart'}
              title={isConfirmingClear ? 'Confirm clear cart' : 'Clear cart'}
              aria-pressed={isConfirmingClear}
              className={`inline-flex h-11 items-center justify-center rounded-xl transition-all duration-150 active:scale-90 cursor-pointer ${
                isConfirmingClear
                  ? 'px-3 bg-rose-500 text-white hover:bg-rose-600'
                  : 'w-11 text-slate-600 hover:text-red-500 hover:bg-slate-100 dark:text-gray-300 dark:hover:bg-white/10'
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
              {isConfirmingClear && <span className="mx-1 text-xs font-bold">Confirm?</span>}
            </button>
          </>
        }
      />

      {showBanner && (
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-2">
          <div
            role="status"
            aria-live="polite"
            className={`flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-[5px] ${
              isTimerExpired
                ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400'
                : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold truncate">
                {isTimerExpired ? 'Reservation expired — checkout soon.' : 'Cart reserved — checkout before it releases.'}
              </span>
            </div>
            {!isTimerExpired && (
              <span className="shrink-0 text-xs font-black tabular-nums">{timeLeftStr}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
