'use client';

import { useEffect, useState } from 'react';

/** Respect the OS "reduce motion" preference — effects stay off entirely. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    const frame = window.requestAnimationFrame(update);
    query.addEventListener('change', update);

    return () => {
      window.cancelAnimationFrame(frame);
      query.removeEventListener('change', update);
    };
  }, []);

  return reduced;
}
