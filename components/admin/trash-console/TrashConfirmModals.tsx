'use client';

import React from 'react';
import { TabType } from './TrashConsoleNavigation';
import { Modal } from '@/components/common/Modal';
import { Loader2 } from '@/components/common/Icons';

export interface ConfirmDeleteExtraInfo {
  leadType?: 'whatsapp' | 'email';
  fileUrl?: string;
  [key: string]: unknown;
}

export interface ConfirmDeleteState {
  id: string;
  type: TabType;
  name: string;
  extraInfo?: ConfirmDeleteExtraInfo;
}

interface TrashConfirmModalsProps {
  confirmDelete: ConfirmDeleteState | null;
  setConfirmDelete: (val: ConfirmDeleteState | null) => void;
  handleHardDelete: () => void;
  confirmBulkDelete: boolean;
  setConfirmBulkDelete: (val: boolean) => void;
  handleBulkHardDelete: () => void;
  confirmEmptyTab: boolean;
  setConfirmEmptyTab: (val: boolean) => void;
  handleEmptyTab: () => void;
  confirmEmptyCompleteTrash: boolean;
  setConfirmEmptyCompleteTrash: (val: boolean) => void;
  handleEmptyCompleteTrash: () => void;
  activeTab: TabType;
  selectedCount: number;
  totalTrashCount: number;
  isPending: boolean;
  pendingKey?: string | null;
}

const cancelBtn =
  'flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex items-center justify-center cursor-pointer active:scale-95';
const dangerBtn =
  'flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-red-600 hover:bg-red-700 text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shadow-sm';

export const TrashConfirmModals: React.FC<TrashConfirmModalsProps> = ({
  confirmDelete,
  setConfirmDelete,
  handleHardDelete,
  confirmBulkDelete,
  setConfirmBulkDelete,
  handleBulkHardDelete,
  confirmEmptyTab,
  setConfirmEmptyTab,
  handleEmptyTab,
  confirmEmptyCompleteTrash,
  setConfirmEmptyCompleteTrash,
  handleEmptyCompleteTrash,
  activeTab,
  selectedCount,
  totalTrashCount,
  isPending,
  pendingKey = null,
}) => {
  // All four confirmations render through the shared overlay system (RULE MODAL1)
  // for smooth open/close + scroll-lock + ESC — no hand-rolled fixed overlays.
  return (
    <>
      {/* 1. Single Item Hard Delete Confirmation */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        variant="sheet"
        size="sm"
        title="Delete Permanently?"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Are you sure you want to permanently delete <strong className="text-gray-800 dark:text-gray-200">"{confirmDelete?.name}"</strong>? This action cannot be undone.
          </p>
          <div className="flex gap-2.5 justify-end pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-0 border-t border-gray-100 dark:border-gray-800">
            <button onClick={() => setConfirmDelete(null)} disabled={isPending} className={`${cancelBtn} disabled:opacity-50 disabled:cursor-not-allowed`}>
              Cancel
            </button>
            <button type="button" onClick={handleHardDelete} disabled={isPending} aria-busy={pendingKey === 'hard-delete' || undefined} className={dangerBtn}>
              {pendingKey === 'hard-delete' && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete Permanently
            </button>
          </div>
        </div>
      </Modal>

      {/* 2. Bulk Delete Confirmation */}
      <Modal
        open={confirmBulkDelete}
        onClose={() => setConfirmBulkDelete(false)}
        variant="sheet"
        size="sm"
        title="Delete Selected Items?"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Permanently delete <strong className="text-gray-800 dark:text-gray-200">{selectedCount} item(s)</strong>? This action cannot be undone.
          </p>
          <div className="flex gap-2.5 justify-end pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-0 border-t border-gray-100 dark:border-gray-800">
            <button onClick={() => setConfirmBulkDelete(false)} disabled={isPending} className={`${cancelBtn} disabled:opacity-50 disabled:cursor-not-allowed`}>
              Cancel
            </button>
            <button type="button" onClick={handleBulkHardDelete} disabled={isPending} aria-busy={pendingKey === 'bulk-hard-delete' || undefined} className={dangerBtn}>
              {pendingKey === 'bulk-hard-delete' && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete Selected
            </button>
          </div>
        </div>
      </Modal>

      {/* 3. Empty Current Tab Trash Confirmation */}
      <Modal
        open={confirmEmptyTab}
        onClose={() => setConfirmEmptyTab(false)}
        variant="sheet"
        size="sm"
        title={`Empty ${activeTab.replace('_', ' ')} Trash?`}
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Permanently delete all items currently in <strong className="text-gray-800 dark:text-gray-200">{activeTab.replace('_', ' ')}</strong>? This action cannot be undone.
          </p>
          <div className="flex gap-2.5 justify-end pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-0 border-t border-gray-100 dark:border-gray-800">
            <button onClick={() => setConfirmEmptyTab(false)} disabled={isPending} className={`${cancelBtn} disabled:opacity-50 disabled:cursor-not-allowed`}>
              Cancel
            </button>
            <button type="button" onClick={handleEmptyTab} disabled={isPending} aria-busy={pendingKey === 'empty-tab' || undefined} className={dangerBtn}>
              {pendingKey === 'empty-tab' && <Loader2 className="h-4 w-4 animate-spin" />}
              Empty Tab
            </button>
          </div>
        </div>
      </Modal>

      {/* 4. Empty Complete Trash Confirmation */}
      <Modal
        open={confirmEmptyCompleteTrash}
        onClose={() => setConfirmEmptyCompleteTrash(false)}
        variant="sheet"
        size="sm"
        title={<span className="text-red-600 dark:text-red-400">Empty Entire Trash Bin?</span>}
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Permanently delete all <strong className="text-gray-800 dark:text-gray-200">{totalTrashCount} item(s)</strong> across ALL trash categories? THIS CANNOT BE UNDONE.
          </p>
          <div className="flex gap-2.5 justify-end pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-0 border-t border-gray-100 dark:border-gray-800">
            <button onClick={() => setConfirmEmptyCompleteTrash(false)} disabled={isPending} className={`${cancelBtn} disabled:opacity-50 disabled:cursor-not-allowed`}>
              Cancel
            </button>
            <button type="button" onClick={handleEmptyCompleteTrash} disabled={isPending} aria-busy={pendingKey === 'empty-complete' || undefined} className={dangerBtn}>
              {pendingKey === 'empty-complete' && <Loader2 className="h-4 w-4 animate-spin" />}
              Empty Everything
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
};
