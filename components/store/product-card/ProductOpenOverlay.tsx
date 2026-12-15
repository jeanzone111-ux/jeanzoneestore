'use client';

import React from 'react';

/**
 * ProductOpenOverlay — the visible "opening this product" state shared by every
 * product card (SSOT for the tap → route-change gap).
 *
 * A tap on a product card starts a client navigation; until the new route
 * commits (and on a cold/slow connection that can be several hundred ms) the
 * old screen stays completely still — which reads as "tap register nahi hua".
 * This overlay appears on the very next frame, is purely decorative
 * (`pointer-events-none`, `aria-hidden`) so it can never intercept the
 * navigation it is announcing, and is theme-neutral (light + dark).
 */
export default function ProductOpenOverlay({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <div
      aria-hidden="true"
      data-product-open-overlay=""
      className="pointer-events-none absolute inset-0 z-[30] flex items-center justify-center rounded-[inherit] bg-white/55 backdrop-blur-[1px] dark:bg-black/45"
    >
      <span className="h-7 w-7 rounded-full border-2 border-gray-300 border-t-gray-800 animate-spin motion-reduce:animate-none dark:border-white/25 dark:border-t-white" />
    </div>
  );
}
