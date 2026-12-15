import React from 'react';

/**
 * Route-level skeleton shown immediately while /admin/orders/detail?id=... streams
 * over slow networks (RULE DS27 / UX-FEEDBACK1).
 */
export default function AdminOrderDetailLoading() {
  return (
    <div className="max-w-full sm:max-w-6xl mx-auto flex flex-col gap-3 sm:gap-4 pb-20 w-full animate-pulse">
      {/* Topbar skeleton */}
      <div className="flex items-center justify-between gap-3 py-3 border-b border-gray-200 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-lg bg-gray-200 dark:bg-gray-800" />
          <div className="h-6 w-24 rounded-md bg-gray-200 dark:bg-gray-700" />
          <div className="h-5 w-16 rounded bg-gray-100 dark:bg-gray-800" />
          <div className="h-5 w-20 rounded bg-gray-100 dark:bg-gray-800" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-7 w-28 rounded-lg bg-gray-200 dark:bg-gray-800" />
          <div className="h-7 w-14 rounded-lg bg-gray-200 dark:bg-gray-800" />
          <div className="h-7 w-24 rounded-lg bg-gray-200 dark:bg-gray-800" />
        </div>
      </div>

      {/* Main grid skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_310px] gap-4 items-start">
        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 space-y-3">
            <div className="h-6 w-32 rounded-full bg-gray-200 dark:bg-gray-700" />
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center gap-3 pt-2">
                <div className="h-13 w-13 rounded-lg bg-gray-200 dark:bg-gray-800 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
                  <div className="h-3 w-1/3 rounded bg-gray-100 dark:bg-gray-800" />
                </div>
                <div className="h-4 w-16 rounded bg-gray-200 dark:bg-gray-700" />
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 space-y-2.5">
            <div className="h-4 w-full rounded bg-gray-100 dark:bg-gray-800" />
            <div className="h-4 w-5/6 rounded bg-gray-100 dark:bg-gray-800" />
            <div className="h-5 w-1/2 rounded bg-gray-200 dark:bg-gray-700 pt-1" />
          </div>

          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 h-28" />
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 h-44" />
          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 h-52" />
        </div>
      </div>
    </div>
  );
}
