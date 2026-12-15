'use client';

import { useEffect, useRef } from 'react';
import { notifyAdminCountsChanged } from './adminCountsSync';

export type AdminPullRefreshHandler = () => Promise<void> | void;

const listeners = new Set<AdminPullRefreshHandler>();

/**
 * Subscribe a page-level data fetcher to global Admin PWA Pull-to-Refresh gestures.
 * Keeps a stable ref to the latest handler so callers don't need manual memoization.
 */
export function useAdminPullRefresh(handler: AdminPullRefreshHandler): void {
  const handlerRef = useRef<AdminPullRefreshHandler>(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    const wrapped: AdminPullRefreshHandler = () => handlerRef.current();
    listeners.add(wrapped);
    return () => {
      listeners.delete(wrapped);
    };
  }, []);
}

/**
 * Invokes all active page-level pull-to-refresh handlers and refreshes admin counts.
 *
 * @returns `true` when at least one page subscribed its own data fetcher. Pages
 * without a handler must be refreshed by re-mounting their client subtree (a
 * bare `router.refresh()` never re-runs client `useEffect` fetches).
 */
export async function triggerAdminPullRefresh(): Promise<boolean> {
  notifyAdminCountsChanged();
  if (listeners.size === 0) return false;
  await Promise.allSettled(
    Array.from(listeners).map((fn) => Promise.resolve(fn()))
  );
  return true;
}
