'use client';

import React, { useState } from 'react';
import { Share2 } from '@/components/common/Icons';
import { toast } from 'sonner';

interface ShareLinkButtonProps {
  /** POST endpoint that returns `{ url, token }` (cart share, wishlist share, …). */
  endpoint: string;
  /** Request body — identities only, never prices or customer data. */
  payload: unknown;
  /** Nothing to share → button stays disabled. */
  disabled?: boolean;
  label: string;
  /** Compact icon-only variant (sticky bars, tight headers). */
  iconOnly?: boolean;
  shareTitle: string;
  shareText: string;
  successMessage: string;
  errorMessage: string;
  className?: string;
}

/**
 * ONE share implementation for every "share this list" surface.
 *
 * Builds the link server-side (one encoder per feature), hands it to the native
 * share sheet on phones, falls back to clipboard on desktop. Mobile-first:
 * 44px target, `active:scale-95`, theme-neutral chip styling.
 */
export default function ShareLinkButton({
  endpoint,
  payload,
  disabled = false,
  label,
  iconOnly = false,
  shareTitle,
  shareText,
  successMessage,
  errorMessage,
  className = '',
}: ShareLinkButtonProps) {
  const [busy, setBusy] = useState(false);

  const handleShare = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { success?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast.error(data.error || errorMessage);
        return;
      }

      const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
      if (typeof nav.share === 'function') {
        try {
          await nav.share({ title: shareTitle, text: shareText, url: data.url });
          return;
        } catch (err) {
          // User dismissed the native sheet — no error toast.
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      await navigator.clipboard.writeText(data.url);
      toast.success(successMessage);
    } catch {
      toast.error(errorMessage);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={busy || disabled}
      className={`min-h-[44px] ${iconOnly ? 'w-11 px-0' : 'px-3.5 py-2'} text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border transition-all duration-200 select-none cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-transparent border-gray-200 dark:border-gray-800 text-gray-500 hover:text-[#e94560] hover:border-[#e94560]/30 dark:hover:border-[#e94560]/30 ${className}`}
      title={label}
      aria-label={label}
    >
      <Share2 className={`h-3.5 w-3.5 ${busy ? 'animate-pulse' : ''}`} />
      {!iconOnly && <span>{busy ? 'Creating link…' : label}</span>}
    </button>
  );
}
