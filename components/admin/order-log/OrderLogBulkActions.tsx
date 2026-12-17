'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from '@/components/common/Icons';

interface OrderLogBulkActionsProps {
  selectedOrderIds: string[];
  setSelectedOrderIds: React.Dispatch<React.SetStateAction<string[]>>;
  handleBulkFulfil: () => Promise<void>;
  handleBulkUnfulfil: () => Promise<void>;
  handleBulkCancel: () => Promise<void>;
  handleBulkTrash: () => Promise<void>;
  pendingKey?: string | null;
  isBusy?: boolean;
}

export function OrderLogBulkActions({
  selectedOrderIds,
  setSelectedOrderIds,
  handleBulkFulfil,
  handleBulkUnfulfil,
  handleBulkCancel,
  handleBulkTrash,
  pendingKey = null,
  isBusy = false,
}: OrderLogBulkActionsProps) {
  const router = useRouter();

  if (selectedOrderIds.length === 0) return null;

  return (
    <div className="bg-[#e3f2fd] dark:bg-blue-950/40 border-x border-b border-blue-200 dark:border-blue-900/60 px-4 py-3 flex items-center justify-between animate-fade-in text-xs md:text-sm">
      <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200 font-bold">
        <span>{selectedOrderIds.length} order{selectedOrderIds.length !== 1 ? 's' : ''} selected</span>
        <button
          type="button"
          onClick={() => setSelectedOrderIds([])}
          disabled={isBusy}
          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          (Clear selection)
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleBulkFulfil}
          disabled={isBusy}
          aria-busy={pendingKey === 'bulk-fulfil' || undefined}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {pendingKey === 'bulk-fulfil' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Fulfill
        </button>
        <button
          type="button"
          onClick={handleBulkUnfulfil}
          disabled={isBusy}
          aria-busy={pendingKey === 'bulk-unfulfil' || undefined}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {pendingKey === 'bulk-unfulfil' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Unfulfill
        </button>
        <button
          type="button"
          onClick={handleBulkCancel}
          disabled={isBusy}
          aria-busy={pendingKey === 'bulk-cancel' || undefined}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {pendingKey === 'bulk-cancel' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Cancel
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => router.push(`/admin/orders/postex-booking?id=${selectedOrderIds.join(',')}`)}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Courier Booking
        </button>
        <button
          type="button"
          onClick={handleBulkTrash}
          disabled={isBusy}
          aria-busy={pendingKey === 'bulk-delete' || undefined}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Move to trash"
        >
          {pendingKey === 'bulk-delete' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Trash
        </button>
      </div>
    </div>
  );
}
