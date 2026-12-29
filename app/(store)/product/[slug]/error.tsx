'use client';

import React from 'react';
import Link from 'next/link';

export default function ProductPageError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
      <div className="bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-3">
        <h1 className="text-xl font-black text-gray-900 dark:text-white">
          Unable to Load This Product Right Now
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          This link may be outdated or temporarily unavailable. Try refreshing or browse our live collection.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-xl text-sm font-extrabold text-white bg-[var(--btn-primary-bg,var(--color-primary,#e94560))] hover:brightness-95 transition-all cursor-pointer"
          >
            Try Again
          </button>
          <Link
            href="/shop"
            className="px-5 py-2.5 rounded-xl text-sm font-bold border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
          >
            Browse Shop
          </Link>
        </div>
      </div>
    </div>
  );
}
