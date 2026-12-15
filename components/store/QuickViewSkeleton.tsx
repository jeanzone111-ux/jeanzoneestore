'use client';

import React from 'react';

/**
 * Shared loading skeleton for QuickViewModal while its dynamic JS bundle downloads
 * on slow mobile networks (RULE DS27 / UX-FEEDBACK1 — zero blank click waits).
 */
export function QuickViewSkeleton() {
  return (
    <div
      className="fixed inset-0 z-[var(--z-modal,80)] flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150"
      role="status"
      aria-label="Loading quick view"
    >
      <div className="w-full sm:max-w-3xl bg-white dark:bg-[#16162a] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden border border-gray-200/80 dark:border-gray-800 p-4 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 animate-pulse">
          <div className="aspect-square w-full rounded-xl bg-gray-200 dark:bg-gray-800" />
          <div className="flex flex-col justify-between gap-4 py-1">
            <div className="space-y-3">
              <div className="h-5 w-4/5 rounded bg-gray-200 dark:bg-gray-800" />
              <div className="h-4 w-2/5 rounded bg-gray-200 dark:bg-gray-800" />
              <div className="h-7 w-1/3 rounded bg-gray-200 dark:bg-gray-700 mt-2" />
              <div className="flex gap-2 pt-3">
                <div className="h-9 w-16 rounded-lg bg-gray-100 dark:bg-gray-800" />
                <div className="h-9 w-16 rounded-lg bg-gray-100 dark:bg-gray-800" />
                <div className="h-9 w-16 rounded-lg bg-gray-100 dark:bg-gray-800" />
              </div>
              <div className="space-y-2 pt-3">
                <div className="h-3 w-full rounded bg-gray-100 dark:bg-gray-800" />
                <div className="h-3 w-5/6 rounded bg-gray-100 dark:bg-gray-800" />
              </div>
            </div>
            <div className="h-12 w-full rounded-xl bg-gray-200 dark:bg-gray-800" />
          </div>
        </div>
      </div>
    </div>
  );
}
