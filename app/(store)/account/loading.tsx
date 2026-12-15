import React from 'react';

/** Account route skeleton — instant paint on tap, no blank flash. */
export default function AccountLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 animate-pulse">
      <div className="flex items-center gap-3 mb-6">
        <div className="h-12 w-12 rounded-full bg-gray-200 dark:bg-gray-800" />
        <div className="space-y-2">
          <div className="h-4 w-40 bg-gray-200 dark:bg-gray-800 rounded" />
          <div className="h-3 w-28 bg-gray-150 dark:bg-gray-800/60 rounded" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 mb-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-20 rounded-2xl bg-gray-100 dark:bg-gray-800/70" />
        ))}
      </div>

      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-[#16162a]"
          />
        ))}
      </div>
    </div>
  );
}
