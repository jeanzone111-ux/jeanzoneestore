import React from 'react';
import ProductGridSkeleton from '@/components/store/shared/ProductGridSkeleton';

/**
 * Category route skeleton — paints instantly on navigation so the tap feels
 * native (no blank flash while the server streams the real page).
 */
export default function CategoryLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 animate-pulse">
      <div className="mb-6 space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-3.5 w-12 bg-gray-200 dark:bg-gray-800 rounded" />
          <span className="text-gray-300 dark:text-gray-700">/</span>
          <div className="h-3.5 w-24 bg-gray-200 dark:bg-gray-800 rounded" />
        </div>
        <div className="h-8 w-52 bg-gray-200 dark:bg-gray-800 rounded-xl" />
        <div className="h-4 w-72 max-w-full bg-gray-150 dark:bg-gray-800/60 rounded" />
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 mb-3">
        {[96, 80, 112, 88, 104].map((w, i) => (
          <div
            key={i}
            className="h-7 rounded-full bg-gray-200 dark:bg-gray-800 shrink-0"
            style={{ width: w }}
          />
        ))}
      </div>

      <ProductGridSkeleton count={8} columnsDesktop={4} columnsTablet={3} columnsMobile={2} />
    </div>
  );
}
