'use client';

import { useEffect, useState } from 'react';

/**
 * Clock used to re-evaluate effect schedules while a page stays open.
 * Returns null during SSR / first paint so nothing mismatches on hydration.
 */
export function useScheduleNow(intervalMs = 30_000): number | null {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, intervalMs);
    const frame = window.requestAnimationFrame(tick);
    return () => {
      window.clearInterval(interval);
      window.cancelAnimationFrame(frame);
    };
  }, [intervalMs]);

  return now;
}
