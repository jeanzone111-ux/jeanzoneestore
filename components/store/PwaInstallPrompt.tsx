'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { X, Download, Share2, Plus } from '@/components/common/Icons';

const DISMISS_KEY = 'pwa_install_dismissed_at';
const SESSION_KEY = 'pwa_install_prompted';
const DISMISS_DAYS = 14;
const IOS_HINT_DELAY_MS = 12_000;

/**
 * Routes where a nudge is noise: auth and order-tracking flows. It is an
 * in-flow banner (never an overlay), so it can never cover a CTA or a card.
 */
const QUIET_PREFIXES = ['/checkout', '/login', '/signup', '/reset-password', '/track-order'];

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function recentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function alreadyPromptedThisSession(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Storefront "Install app" banner — ONE slim strip at the TOP of the page, not a
 * floating card over the content.
 *
 * Why top + in-flow: a bottom sheet (the previous version) covered the product
 * grid and swallowed taps, and it re-appeared on every page load. This version:
 *   • renders at the top of the store layout, directly under the navbar, so it
 *     can never sit on top of a product card, sticky CTA or the bottom nav;
 *   • shows at most once per browser session, plus a 14-day dismiss;
 *   • is hidden when already installed (standalone), on desktop, and on
 *     auth/checkout/tracking routes.
 *
 * Android/Chrome → native `prompt()` from the real tap (never auto-prompted).
 * iOS/Safari → "Share → Add to Home Screen" hint (no install event exists).
 *
 * Text is <span>/<div>, never <p>: the global unlayered `p { … text-base … }`
 * base rule would blow these sizes up to 16px.
 */
export default function PwaInstallPrompt() {
  const pathname = usePathname();
  const quiet = QUIET_PREFIXES.some((p) => (pathname || '/').startsWith(p));

  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<'android' | 'ios' | null>(null);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isStandalone() || recentlyDismissed() || alreadyPromptedThisSession()) return;

    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
    const isAndroid = /Android/.test(ua);

    const remember = () => {
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // ignore
      }
    };

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setPlatform('android');
      setHidden(false);
      remember();
    };

    const onInstalled = () => {
      setHidden(true);
      setDeferred(null);
      try {
        localStorage.removeItem(DISMISS_KEY);
      } catch {
        // ignore
      }
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    // iOS has no install event — offer the manual path once, after a short dwell.
    let iosTimer: ReturnType<typeof setTimeout> | undefined;
    if (isIOS && !isAndroid) {
      iosTimer = setTimeout(() => {
        setPlatform('ios');
        setHidden(false);
        remember();
      }, IOS_HINT_DELAY_MS);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      if (iosTimer) clearTimeout(iosTimer);
    };
  }, []);

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const install = async () => {
    if (!deferred || busy) return;
    setBusy(true);
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') setHidden(true);
      else dismiss();
    } catch {
      dismiss();
    } finally {
      setBusy(false);
      setDeferred(null);
    }
  };

  if (hidden || !platform || quiet) return null;

  return (
    <div
      className="md:hidden w-full border-b border-gray-200/80 dark:border-white/10 bg-white dark:bg-[#16162a] animate-slide-down"
      role="region"
      aria-label="Install this store as an app"
    >
      <div className="flex items-center gap-2.5 px-3 py-2">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
          style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
          aria-hidden
        >
          <Download className="h-[18px] w-[18px]" />
        </div>

        <div className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-black leading-tight text-gray-900 dark:text-white">
            Install the app
          </span>
          <span className="block truncate text-[11px] leading-tight text-gray-500 dark:text-gray-400">
            {platform === 'ios'
              ? 'Share → Add to Home Screen for full screen.'
              : 'Full screen, one-tap reopen, faster.'}
          </span>
        </div>

        {platform === 'android' ? (
          <button
            type="button"
            onClick={install}
            disabled={busy}
            className="h-9 shrink-0 rounded-lg px-3.5 text-[12px] font-black text-white transition-transform active:scale-95 disabled:opacity-60"
            style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
          >
            {busy ? '…' : 'Install'}
          </button>
        ) : (
          <span className="flex shrink-0 items-center gap-1 rounded-lg bg-gray-100 dark:bg-white/10 px-2 py-1.5 text-[11px] font-bold text-gray-700 dark:text-gray-200">
            <Share2 className="h-3.5 w-3.5" aria-hidden />
            <Plus className="h-3 w-3 opacity-60" aria-hidden />
          </span>
        )}

        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:text-gray-600 active:scale-95 dark:hover:text-gray-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
