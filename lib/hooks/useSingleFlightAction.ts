'use client';

import { useCallback, useRef, useState } from 'react';

/**
 * RULE DS27 (loading state mandate) — one in-flight action at a time.
 *
 * Every toggle / button that triggers a network mutation must run through this
 * hook so the tapped control shows a loader, all sibling controls are disabled
 * while the action is pending, and a double-tap can never fire twice.
 *
 * The ref lock makes the guard synchronous (state updates are async), so two
 * clicks in the same frame still execute only the first action.
 */
export function useSingleFlightAction() {
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);

  const run = useCallback(async <T,>(key: string, task: () => Promise<T>): Promise<T | undefined> => {
    if (pendingRef.current !== null) return undefined;
    pendingRef.current = key;
    setPendingKey(key);
    try {
      return await task();
    } finally {
      pendingRef.current = null;
      setPendingKey(null);
    }
  }, []);

  const isPending = useCallback((key: string) => pendingKey === key, [pendingKey]);
  const isBusy = pendingKey !== null;

  return { pendingKey, isBusy, isPending, run };
}
