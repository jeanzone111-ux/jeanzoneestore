'use client';

import React, { useState } from 'react';
import { Share2 } from '@/components/common/Icons';
import { toast } from 'sonner';
import { HEADER_GHOST_BTN_CLASS, HEADER_GHOST_ICON_CLASS } from '@/lib/utils/styles';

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
  /**
   * `chip` (default) = bordered chip. `ghost` = borderless page-header action:
   * 44px tap row with a 40px visible surface, and the label only from md up
   * (share the cart/title row with "Back" / "Clear" — see CartHeader).
   */
  variant?: 'chip' | 'ghost';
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
  variant = 'chip',
  shareTitle,
  shareText,
  successMessage,
  errorMessage,
  className = '',
}: ShareLinkButtonProps) {
  const [busy, setBusy] = useState(false);

  /**
   * Clipboard fallback for browsers/webviews where `navigator.clipboard` is
   * unavailable or rejects (in-app browsers, non-secure contexts). Uses a
   * temporary textarea + execCommand so the share link is never silently lost.
   */
  const copyWithFallback = async (text: string): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to legacy path.
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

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

      const copied = await copyWithFallback(data.url);
      if (copied) toast.success(successMessage);
      else toast.error(errorMessage);
    } catch {
      toast.error(errorMessage);
    } finally {
      setBusy(false);
    }
  };

  if (variant === 'ghost') {
    return (
      <button
        type="button"
        onClick={handleShare}
        disabled={busy || disabled}
        className={`${HEADER_GHOST_BTN_CLASS} ${className}`}
        title={label}
        aria-label={label}
      >
        <span className={HEADER_GHOST_ICON_CLASS}>
          <Share2 className={`h-5 w-5 ${busy ? 'animate-pulse' : ''}`} />
        </span>
        <span className="hidden text-xs font-bold md:inline">{busy ? 'Creating…' : label}</span>
      </button>
    );
  }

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
