'use client';

import { useEffect } from 'react';
import { isChunkLoadError } from '@/lib/utils/isChunkLoadError';

const RELOAD_TS_KEY = 'chunk_listener_last_reload_at';
const RELOAD_COUNT_KEY = 'chunk_listener_reload_count';
const RELOAD_COOLDOWN_MS = 120_000; // 2 minutes minimum gap
const MAX_AUTO_RELOADS_PER_SESSION = 1; // Never trap user in an infinite auto-reload loop

/**
 * Deployment skew is the Server Action twin of a chunk mismatch: the browser
 * still holds action IDs from the previous build, Next answers 409 and throws
 * `UnrecognizedActionError` ("Server Action ... was not found on the server").
 * Same cure as a chunk error — one safe reload.
 */
const SERVER_ACTION_SKEW_PATTERNS = [
  'Failed to find Server Action',
  'UnrecognizedActionError',
  'was not found on the server',
];

function isServerActionSkew(message: string | null | undefined): boolean {
  if (!message) return false;
  return SERVER_ACTION_SKEW_PATTERNS.some((p) => message.includes(p));
}

export default function ChunkErrorListener() {
  useEffect(() => {
    const triggerSafeReload = (reasonLabel: string) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      try {
        const count = Number(sessionStorage.getItem(RELOAD_COUNT_KEY) || '0');
        if (count >= MAX_AUTO_RELOADS_PER_SESSION) {
          console.warn('[ChunkErrorListener] Max auto-reloads reached for session, skipping reload:', reasonLabel);
          return;
        }
        const last = Number(sessionStorage.getItem(RELOAD_TS_KEY) || '0');
        const now = Date.now();
        if (now - last < RELOAD_COOLDOWN_MS) {
          console.warn('[ChunkErrorListener] Cooldown active, skipping reload:', reasonLabel);
          return;
        }
        sessionStorage.setItem(RELOAD_TS_KEY, String(now));
        sessionStorage.setItem(RELOAD_COUNT_KEY, String(count + 1));
      } catch {
        // ignore sessionStorage blocks
      }
      console.warn('[ChunkErrorListener] Reloading once after genuine deploy chunk mismatch:', reasonLabel);

      // A failed hashed chunk may also be a poisoned local cache entry (flaky
      // connection stored a truncated body). Drop the asset cache so the reload
      // fetches clean bytes instead of looping on the same broken file.
      const purgeThenReload = () => window.location.reload();
      try {
        navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_STATIC' });
        if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
          caches
            .keys()
            .then((names) => Promise.all(names.filter((n) => n.startsWith('static-')).map((n) => caches.delete(n))))
            .then(purgeThenReload, purgeThenReload);
          return;
        }
      } catch {
        // fall through to a plain reload
      }
      purgeThenReload();
    };

    const verifyAssetMissingAndReload = async (assetUrl: string, kind: string) => {
      if (!assetUrl || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      try {
        const res = await fetch(assetUrl, { method: 'HEAD', cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        // Only auto-reload if server genuinely returns 404/410 or HTML fallback instead of JS/CSS.
        // Do NOT reload on transient client/network aborts (when HEAD returns 200 or throws offline).
        if (res.status === 404 || res.status === 410 || ct.includes('text/html')) {
          triggerSafeReload(`${kind} (${res.status}): ${assetUrl}`);
        }
      } catch {
        // Network disconnect / abort / extension block — never auto-reload on transient network failure
      }
    };

    const handleChunkError = (err: { name?: string | null; message?: string | null; stack?: string | null }) => {
      if (isServerActionSkew(err.message || err.name)) {
        triggerSafeReload(`server action skew: ${err.message || err.name}`);
        return;
      }
      if (!isChunkLoadError(err)) return;
      triggerSafeReload(err.message || err.name || 'chunk mismatch');
    };

    const onError = (event: ErrorEvent | Event) => {
      const target = 'target' in event ? event.target : null;
      // Resource load errors (<script>, <link>) never bubble; capture listener catches them here.
      if (target instanceof HTMLScriptElement) {
        const src = target.src || '';
        if (src.includes('/_next/static/')) {
          void verifyAssetMissingAndReload(src, 'Script asset missing');
          return;
        }
      }
      if (target instanceof HTMLLinkElement && target.rel === 'stylesheet') {
        const href = target.href || '';
        if (href.includes('/_next/static/')) {
          void verifyAssetMissingAndReload(href, 'Stylesheet asset missing');
          return;
        }
      }

      if ('message' in event) {
        const errorEvent = event as ErrorEvent;
        const errObj = errorEvent.error as { name?: string; message?: string; stack?: string } | undefined;
        handleChunkError({
          name: errObj?.name,
          message: errObj?.message || errorEvent.message,
          stack: errObj?.stack,
        });
      }
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { name?: string; message?: string; stack?: string } | undefined;
      handleChunkError({
        name: reason?.name,
        message: reason?.message || reason?.toString?.(),
        stack: reason?.stack,
      });
    };

    // Use capture=true so non-bubbling <script> and <link> asset errors are caught
    window.addEventListener('error', onError, true);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    // Deployment skew self-heals via request-time chunk errors; the service
    // worker only caches immutable `/_next/static` assets and media (never HTML),
    // so there is nothing stale to purge here. Older builds may have left a
    // `pages-*` cache behind — drop it once, silently.
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      caches
        .keys()
        .then((names) => Promise.all(names.filter((n) => n.startsWith('pages-')).map((n) => caches.delete(n))))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('error', onError, true);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return null;
}
