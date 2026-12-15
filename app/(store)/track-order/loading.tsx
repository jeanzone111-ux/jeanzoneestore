import React from 'react';

/** Track-order skeleton — form-first layout, instant paint. */
export default function TrackOrderLoading() {
  return (
    <div className="mx-auto max-w-xl px-4 sm:px-6 py-8 animate-pulse">
      <div className="h-7 w-44 bg-gray-200 dark:bg-gray-800 rounded-xl mb-2" />
      <div className="h-3.5 w-64 max-w-full bg-gray-150 dark:bg-gray-800/60 rounded mb-6" />

      <div className="rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 sm:p-6 space-y-4">
        <div className="h-3 w-24 bg-gray-200 dark:bg-gray-800 rounded" />
        <div className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800/70" />
        <div className="h-3 w-24 bg-gray-200 dark:bg-gray-800 rounded" />
        <div className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800/70" />
        <div className="h-12 rounded-xl bg-gray-200 dark:bg-gray-800" />
      </div>
    </div>
  );
}
