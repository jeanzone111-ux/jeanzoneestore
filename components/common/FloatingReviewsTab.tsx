'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Star } from '@/components/common/Icons';
import { StoreSettings } from '@/lib/types';

interface FloatingReviewsTabProps {
  settings?: StoreSettings;
  isPreview?: boolean;
}

/**
 * Compact, modern, Appearance-attached edge floating "Reviews" tab.
 * - Controlled from Customizer → Header & Navigation → Floating "Reviews" Side Tab
 *   (`settings.theme_config.floating_reviews_tab`) with instant live preview.
 * - Uses store Appearance CSS variables (--btn-primary-bg / --color-primary, --btn-primary-text, --btn-primary-hover)
 *   so it always matches the active store theme with guaranteed high contrast on both rest & hover.
 * - Docked vertically centered on the left or right edge so it never overlaps WhatsApp or CartBar.
 */
export default function FloatingReviewsTab({ settings, isPreview = false }: FloatingReviewsTabProps) {
  const pathname = usePathname();
  const cfg = settings?.theme_config?.floating_reviews_tab;

  if (cfg?.enabled === false) return null;

  if (
    !isPreview &&
    (!pathname ||
      pathname === '/reviews' ||
      pathname.startsWith('/reviews/') ||
      pathname === '/cart' ||
      pathname.startsWith('/cart/') ||
      pathname === '/checkout' ||
      pathname.startsWith('/checkout/') ||
      pathname.startsWith('/admin'))
  ) {
    return null;
  }

  const position = cfg?.position === 'left' ? 'left' : 'right';
  const label = (cfg?.label || 'Reviews').trim() || 'Reviews';
  const showStar = cfg?.show_star !== false;
  const showOnMobile = cfg?.show_on_mobile !== false;
  const isLeft = position === 'left';

  return (
    <>
      <style>{`
        a.floating-reviews-tab {
          background-color: var(--btn-primary-bg, var(--color-primary, #e94560)) !important;
          color: var(--btn-primary-text, #ffffff) !important;
          border: 1px solid rgba(255, 255, 255, 0.22);
          ${isLeft ? 'border-left: 0;' : 'border-right: 0;'}
          box-shadow: ${isLeft ? '3px' : '-3px'} 6px 20px rgba(0, 0, 0, 0.16);
          transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease, box-shadow 0.2s ease, padding 0.2s ease;
        }
        a.floating-reviews-tab:hover,
        a.floating-reviews-tab:focus-visible {
          background-color: var(--btn-primary-hover, var(--color-secondary, #1a1a2e)) !important;
          color: #ffffff !important;
          ${isLeft ? 'padding-left: 10px;' : 'padding-right: 10px;'}
          box-shadow: ${isLeft ? '5px' : '-5px'} 8px 24px rgba(0, 0, 0, 0.24);
        }
        a.floating-reviews-tab:active {
          transform: translateY(-50%) scale(0.96) !important;
        }
        a.floating-reviews-tab svg {
          color: #fde047 !important;
          fill: #fde047 !important;
        }
      `}</style>
      <Link
        href="/reviews"
        onClick={isPreview ? (e) => e.preventDefault() : undefined}
        aria-label={`Read Customer ${label}`}
        title={`Customer ${label}`}
        className={`floating-reviews-tab keyboard-hide fixed ${
          isLeft ? 'left-0 rounded-r-xl pr-2 pl-1.5' : 'right-0 rounded-l-xl pl-2 pr-1.5'
        } top-1/2 -translate-y-1/2 z-[52] ${
          showOnMobile ? 'flex' : 'hidden md:flex'
        } flex-col items-center gap-1.5 py-2.5`}
      >
        {showStar && <Star className="w-3 h-3 shrink-0" />}
        <span className="[writing-mode:vertical-rl] text-[9.5px] font-extrabold uppercase tracking-[0.18em] leading-none select-none">
          {label}
        </span>
      </Link>
    </>
  );
}
