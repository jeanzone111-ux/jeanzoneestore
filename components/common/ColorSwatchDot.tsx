'use client';

import React from 'react';
import { extractColorsFromName } from '@/lib/utils/swatch';

interface ColorSwatchDotProps {
  colorName: string;
  /** Optional explicit hex or comma-separated hex list */
  colorHex?: string | null;
  /** Optional variant thumbnail URL (renders a crisp mini photo swatch when available) */
  imageUrl?: string | null;
  size?: 'xs' | 'sm' | 'md';
  outOfStock?: boolean;
  className?: string;
}

const SIZE_CLASS = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
};

/**
 * Shared visual color swatch dot/thumbnail (SSOT across Store, Admin Order Edit,
 * Abandoned Cart Edit & AI Assistant cards). Uses `extractColorsFromName` from
 * `lib/utils/swatch.ts` — zero hardcoded brand data.
 */
export default function ColorSwatchDot({
  colorName,
  colorHex,
  imageUrl,
  size = 'sm',
  outOfStock = false,
  className = '',
}: ColorSwatchDotProps) {
  const sizeCls = SIZE_CLASS[size];

  if (imageUrl) {
    return (
      <span
        className={`relative inline-block ${sizeCls} rounded-full overflow-hidden border border-black/15 dark:border-white/20 shrink-0 ${
          outOfStock ? 'opacity-45 grayscale' : ''
        } ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt="" className="w-full h-full object-cover" />
        {outOfStock && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="w-[140%] h-[1.5px] bg-rose-600/80 rotate-45 block" />
          </span>
        )}
      </span>
    );
  }

  const rawHex = (colorHex || extractColorsFromName(colorName) || '').trim();
  const hexes = rawHex
    .split(',')
    .map((h) => h.trim())
    .filter((h) => /^#[0-9a-f]{3,8}$/i.test(h));

  const background =
    hexes.length === 0
      ? '#cbd5e1'
      : hexes.length === 1
      ? hexes[0]
      : `linear-gradient(135deg, ${hexes.slice(0, 2).map((h, i) => `${h} ${i * 50}%, ${h} ${(i + 1) * 50}%`).join(', ')})`;

  return (
    <span
      className={`relative inline-block ${sizeCls} rounded-full border border-black/20 dark:border-white/25 shrink-0 shadow-2xs ${
        outOfStock ? 'opacity-45' : ''
      } ${className}`}
      style={{ background }}
      aria-hidden="true"
    >
      {outOfStock && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="w-[140%] h-[1.5px] bg-rose-600/85 rotate-45 block" />
        </span>
      )}
    </span>
  );
}
