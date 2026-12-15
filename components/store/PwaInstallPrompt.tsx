'use client';

import React, { useEffect, useState } from 'react';
import { X, Download, Share2, Plus } from '@/components/common/Icons';

const DISMISS_KEY = 'pwa_install_dismissed_at';
const DISMISS_DAYS = 14;
const IOS_HINT_DELAY_MS = 12_000;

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

/**
 * Storefront "Install app" prompt — the one visible step of the PWA flow.
 *
 * - Android/Chrome: catches `beforeinstallprompt` and shows a themed, dismissible
 *   card; tapping Install calls the native `prompt()` from a real user gesture,
 *   so Chrome accepts it (never auto-prompted).
 * - iOS/Safari (no install event exists): shows the one-line Share → Add to Home
 *   Screen hint once, after the visitor has had a moment to browse.
 * - Hidden in standalone mode (already installed), on desktop, and for 14 days
 *   after a dismissal. 44px targets, sits above the mobile bottom nav.
 */
export default function PwaInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<'android' | 'ios' | null>(null);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;

    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
    const isAndroid = /Android/.test(ua);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setPlatform('android');
      setHidden(false);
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
      if (choice.outcome === 'accepted') {
        setHidden(true);
      } else {
        dismiss();
      }
    } catch {
      dismiss();
    } finally {
      setBusy(false);
      setDeferred(null);
    }
  };

  if (hidden || !platform) return null;

  return (
    <div
      className="fixed inset-x-3 z-[var(--z-toast)] md:hidden"
      style={{ bottom: 'var(--offset-cart-bar)' }}
      role="dialog"
      aria-label="Install this store as an app"
    >
      <div className="mx-auto max-w-md rounded-2xl border border-gray-200/80 dark:border-white/10 bg-white/98 dark:bg-[#16162a]/98 backdrop-blur-md shadow-[0_12px_36px_rgba(0,0,0,0.18)] p-3 flex items-start gap-3 animate-slide-up">
        <div
          className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-white"
          style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
          aria-hidden
        >
          <Download className="h-5 w-5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-black text-gray-900 dark:text-white leading-tight">
            Install the app
          </p>
          <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400 mt-0.5">
            {platform === 'ios'
              ? 'Tap Share, then “Add to Home Screen” for a full-screen app.'
              : 'Faster than the browser — full screen, one-tap reopening.'}
          </p>

          {platform === 'android' ? (
            <button
              type="button"
              onClick={install}
              disabled={busy}
              className="mt-2 h-10 px-4 rounded-xl text-[13px] font-black text-white active:scale-[0.98] transition-transform disabled:opacity-60"
              style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
            >
              {busy ? 'Opening…' : 'Install'}
            </button>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] font-bold text-gray-700 dark:text-gray-300">
              <Share2 className="h-3.5 w-3.5" aria-hidden />
              <span>Share</span>
              <Plus className="h-3 w-3 opacity-60" aria-hidden />
              <span>Add to Home Screen</span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="-mr-1 -mt-1 h-9 w-9 shrink-0 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 active:scale-95 transition"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
