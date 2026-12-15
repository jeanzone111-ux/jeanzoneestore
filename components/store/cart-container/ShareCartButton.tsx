'use client';

import React, { useState } from 'react';
import { Share2 } from '@/components/common/Icons';
import { toast } from 'sonner';
import type { SharedCartLine } from '@/lib/cart/share-token';

interface ShareCartButtonProps {
  /** Cart identities only (product / variant / modifiers / qty) — prices are re-read on open. */
  lines: SharedCartLine[];
  className?: string;
  /** Compact icon-only variant for the sticky checkout bar. */
  iconOnly?: boolean;
}

/**
 * "Share cart" — builds a link through `/api/cart/share` (one encoder for all
 * clients) and hands it to the native share sheet, falling back to clipboard.
 * Mobile-first: 44px target, matches the cart header chips.
 */
export default function ShareCartButton({ lines, className = '', iconOnly = false }: ShareCartButtonProps) {
  const [busy, setBusy] = useState(false);

  const handleShare = async () => {
    if (busy || lines.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch('/api/cart/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines }),
      });
      const data = (await res.json()) as { success?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast.error(data.error || 'Could not create the cart link');
        return;
      }

      const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
      if (typeof nav.share === 'function') {
        try {
          await nav.share({
            title: 'My cart',
            text: 'Have a look at the items I picked',
            url: data.url,
          });
          return;
        } catch (err) {
          // User dismissed the native sheet — no error toast.
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      await navigator.clipboard.writeText(data.url);
      toast.success('Cart link copied — share it anywhere');
    } catch {
      toast.error('Could not share the cart. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={busy || lines.length === 0}
      className={`min-h-[44px] ${iconOnly ? 'w-11 px-0' : 'px-3.5 py-2'} text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border transition-all duration-200 select-none cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-transparent border-gray-200 dark:border-gray-800 text-gray-500 hover:text-[#e94560] hover:border-[#e94560]/30 dark:hover:border-[#e94560]/30 ${className}`}
      title="Share this cart"
      aria-label="Share this cart"
    >
      <Share2 className={`h-3.5 w-3.5 ${busy ? 'animate-pulse' : ''}`} />
      {!iconOnly && <span>{busy ? 'Creating link…' : 'Share Cart'}</span>}
    </button>
  );
}
