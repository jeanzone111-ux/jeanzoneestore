'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from '@/components/common/Icons';
import { cn } from '@/lib/utils';

export interface PageBreadcrumb {
  label: string;
  href?: string;
  /** Optional handler (e.g. history-aware back) — used instead of Link navigation. */
  onClick?: () => void;
}

interface StorePageHeaderProps {
  /** Page title (comes from customizer page-title settings where available). */
  title: string;
  /** Accessible label for the back control (defaults to "Back"). */
  backLabel?: string;
  /** Fallback href used when no `onBack` is supplied. */
  backHref?: string;
  /** Custom back handler — e.g. history-aware back preserving typed state. */
  onBack?: () => void;
  /** Compact single-line breadcrumb (Home › Cart › Checkout). */
  breadcrumb?: PageBreadcrumb[];
  /** Right-aligned actions (share, clear, etc.). */
  actions?: React.ReactNode;
  /** Optional small meta pill next to the title (e.g. item count). */
  meta?: React.ReactNode;
  className?: string;
}

/**
 * ONE compact storefront page header for every width (cart / checkout / track
 * order / order receipt). Replaces the old stacked "Back" + breadcrumb + big
 * hero title blocks with a single app-like row:
 *
 *   ‹  Title [meta]                    actions
 *      Home › Cart › Checkout           (tiny single-line breadcrumb)
 *
 * Mobile-first: 44px back target, smart clamped title size, single line, no
 * `backdrop-blur`, theme-neutral colors (works in light + dark).
 */
export default function StorePageHeader({
  title,
  backLabel = 'Back',
  backHref = '/',
  onBack,
  breadcrumb,
  actions,
  meta,
  className = '',
}: StorePageHeaderProps) {
  const backBaseClass =
    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 dark:text-gray-300 transition-all duration-150 active:scale-90 active:bg-slate-100 dark:active:bg-white/10 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer -ml-1.5';

  return (
    <header
      className={cn(
        'w-full border-b border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#0f0f1b]',
        className
      )}
    >
      <div className="mx-auto flex min-h-[56px] max-w-6xl items-center gap-1.5 px-4 sm:px-6 lg:px-8">
        {onBack ? (
          <button type="button" onClick={onBack} aria-label={backLabel} className={backBaseClass}>
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <Link href={backHref} aria-label={backLabel} className={backBaseClass}>
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}

        <div className="min-w-0 flex-1 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="truncate text-[clamp(17px,4.9vw,22px)] font-black leading-tight tracking-tight text-slate-900 dark:text-white">
              {title}
            </h1>
            {meta ? <span className="shrink-0">{meta}</span> : null}
          </div>
          {breadcrumb && breadcrumb.length > 0 ? (
            <nav aria-label="Breadcrumb" className="mt-0.5 flex min-w-0 items-center gap-1 overflow-hidden text-[10.5px] font-semibold leading-none text-gray-400 dark:text-gray-500">
              {breadcrumb.map((crumb, idx) => {
                const isLast = idx === breadcrumb.length - 1;
                const content = crumb.onClick ? (
                  <button
                    type="button"
                    onClick={crumb.onClick}
                    className="truncate max-w-[120px] hover:text-[color:var(--color-primary,#EA580C)] transition-colors cursor-pointer"
                  >
                    {crumb.label}
                  </button>
                ) : crumb.href && !isLast ? (
                  <Link
                    href={crumb.href}
                    className="truncate max-w-[120px] hover:text-[color:var(--color-primary,#EA580C)] transition-colors"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={cn('truncate max-w-[140px]', isLast ? 'text-slate-600 dark:text-gray-300 font-bold' : '')}>
                    {crumb.label}
                  </span>
                );
                return (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />}
                    {content}
                  </React.Fragment>
                );
              })}
            </nav>
          ) : null}
        </div>

        {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
      </div>
    </header>
  );
}
