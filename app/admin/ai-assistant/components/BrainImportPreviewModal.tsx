'use client';

import React from 'react';
import Modal from '@/components/common/Modal';
import { Loader2, Check, AlertCircle } from '@/components/common/Icons';
import type { BrainImportDiff } from '@/lib/ai/assistant-intent-guard';

interface BrainImportPreviewModalProps {
  open: boolean;
  fileName: string;
  importMode: 'replace' | 'merge' | 'append';
  diff: BrainImportDiff | null;
  applying: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function BrainImportPreviewModal({
  open,
  fileName,
  importMode,
  diff,
  applying,
  onClose,
  onConfirm,
}: BrainImportPreviewModalProps) {
  if (!diff) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Preview Brain JSON Import"
      size="lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            className="px-4 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={applying}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] disabled:opacity-70 text-white text-xs font-bold cursor-pointer"
          >
            {applying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>{applying ? 'Importing...' : `Confirm ${importMode.toUpperCase()} Import`}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="text-xs text-gray-600">
          File: <strong className="text-gray-900">{fileName}</strong> · Mode:{' '}
          <span className="px-2 py-0.5 rounded-md bg-gray-100 font-bold uppercase text-gray-800">
            {importMode}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-bold text-emerald-700">Added</div>
            <div className="text-lg font-extrabold text-emerald-900">{diff.added.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
            <div className="text-[11px] font-bold text-blue-700">Changed</div>
            <div className="text-lg font-extrabold text-blue-900">{diff.changed.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-[11px] font-bold text-rose-700">Removed</div>
            <div className="text-lg font-extrabold text-rose-900">{diff.removed.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200">
            <div className="text-[11px] font-bold text-gray-600">Duplicates</div>
            <div className="text-lg font-extrabold text-gray-800">{diff.duplicates.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
            <div className="text-[11px] font-bold text-amber-700">Conflicts</div>
            <div className="text-lg font-extrabold text-amber-900">{diff.conflicts.length}</div>
          </div>
        </div>

        {diff.conflicts.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
            <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4" />
              <span>Conflicts Detected ({diff.conflicts.length})</span>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {diff.conflicts.slice(0, 10).map((c, idx) => (
                <div key={idx} className="text-xs text-amber-900 bg-white/80 rounded-lg px-2.5 py-1.5">
                  <strong>{c.incoming.input_text}</strong>: {c.reason}
                </div>
              ))}
            </div>
          </div>
        )}

        {diff.added.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-bold text-emerald-800">New Items ({diff.added.length})</div>
            <div className="max-h-32 overflow-y-auto space-y-1">
              {diff.added.slice(0, 12).map((item, idx) => (
                <div key={idx} className="text-xs px-2.5 py-1.5 rounded-lg bg-emerald-50/60 text-gray-800">
                  <span className="font-bold uppercase text-[10px] mr-1.5 text-emerald-700">
                    {item.kind}
                  </span>
                  {item.input_text} → {item.output_text.slice(0, 70)}
                </div>
              ))}
            </div>
          </div>
        )}

        {diff.removed.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-bold text-rose-800">
              Will Be Removed ({diff.removed.length})
            </div>
            <div className="max-h-28 overflow-y-auto space-y-1">
              {diff.removed.slice(0, 10).map((item, idx) => (
                <div key={idx} className="text-xs px-2.5 py-1.5 rounded-lg bg-rose-50/60 text-rose-900 line-through">
                  [{item.kind}] {item.input_text}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
