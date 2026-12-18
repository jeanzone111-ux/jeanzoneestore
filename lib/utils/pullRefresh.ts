'use client';

import { useEffect, useRef } from 'react';

export type PullRefreshHandler = () => Promise<void> | void;

const listeners = new Set<PullRefreshHandler>();

/**
 * Register a page/tab-level refresh handler with the shared PWA Pull-to-Refresh
 * system (storefront + admin). Used for client-fetched views whose data is not
 * automatically refreshed by `router.refresh()`.
 */
export function usePullToRefresh(handler: PullRefreshHandler): void {
  const handlerRef = useRef<PullRefreshHandler>(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    const wrapped: PullRefreshHandler = () => handlerRef.current();
    listeners.add(wrapped);
    return () => {
      listeners.delete(wrapped);
    };
  }, []);
}

/**
 * Invoke every active page-level pull-to-refresh handler.
 * Returns `true` when at least one handler was subscribed.
 */
export async function triggerPullRefresh(): Promise<boolean> {
  if (listeners.size === 0) return false;
  await Promise.allSettled(
    Array.from(listeners).map((fn) => Promise.resolve(fn()))
  );
  return true;
}
