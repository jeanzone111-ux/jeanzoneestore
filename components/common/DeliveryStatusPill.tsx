'use client';

import React from 'react';

export interface DeliveryStatusMeta {
  label: string;
  classes: string;
}

export function getDeliveryStatusMeta(status?: string | null): DeliveryStatusMeta {
  const s = String(status || 'pending').toLowerCase().trim();
  switch (s) {
    case 'delivered':
      return {
        label: 'Delivered',
        classes:
          'bg-emerald-50 text-emerald-700 border-emerald-200/90 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      };
    case 'out_for_delivery':
      return {
        label: 'Out for Delivery',
        classes:
          'bg-sky-50 text-sky-700 border-sky-200/90 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
      };
    case 'shipped':
    case 'in_transit':
      return {
        label: 'Shipped',
        classes:
          'bg-indigo-50 text-indigo-700 border-indigo-200/90 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      };
    case 'confirmed':
      return {
        label: 'Confirmed',
        classes:
          'bg-blue-50 text-blue-700 border-blue-200/90 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
      };
    case 'processing':
      return {
        label: 'Processing',
        classes:
          'bg-violet-50 text-violet-700 border-violet-200/90 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        classes:
          'bg-rose-50 text-rose-700 border-rose-200/90 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
      };
    case 'refunded':
      return {
        label: 'Refunded',
        classes:
          'bg-orange-50 text-orange-700 border-orange-200/90 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30',
      };
    case 'returned':
    case 'return':
      return {
        label: 'Returned',
        classes:
          'bg-rose-50 text-rose-700 border-rose-200/90 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
      };
    case 'pending':
    case 'placed':
    default:
      return {
        label: 'Pending',
        classes:
          'bg-amber-50 text-amber-700 border-amber-200/90 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      };
  }
}

interface DeliveryStatusPillProps {
  status?: string | null;
  trackingNumber?: string | null;
  /** Opens our own /track-order?cn=... page when clicked (no ugly TRK number text) */
  linkToTrack?: boolean;
  className?: string;
}

/**
 * Shared real Delivery / Order Status Pill (SSOT across Orders Log desktop/mobile
 * and Reporting tables). Always shows the real status label instead of raw CN numbers.
 */
export default function DeliveryStatusPill({
  status,
  trackingNumber,
  linkToTrack = true,
  className = '',
}: DeliveryStatusPillProps) {
  const meta = getDeliveryStatusMeta(status);
  const cn = (trackingNumber || '').trim();
  const baseClass = `inline-flex items-center justify-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap leading-tight transition-all ${meta.classes} ${className}`;

  if (linkToTrack && cn) {
    return (
      <a
        href={`/track-order?cn=${encodeURIComponent(cn)}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={`Live status: ${meta.label} · CN: ${cn} (click to track)`}
        className={`${baseClass} hover:brightness-95 active:scale-95 cursor-pointer touch-manipulation`}
      >
        {meta.label}
      </a>
    );
  }

  return (
    <span title={cn ? `${meta.label} · CN: ${cn}` : meta.label} className={baseClass}>
      {meta.label}
    </span>
  );
}
