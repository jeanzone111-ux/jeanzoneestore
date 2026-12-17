'use client';

import React, { useState } from 'react';
import { SizeGuide } from '@/lib/types';
import { Plus, Edit2, Trash2, Save, Loader2 } from '@/components/common/Icons';
import PromptDialog from '@/components/common/PromptDialog';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface SizeGuideFormCardProps {
  editingGuide: SizeGuide | null;
  newName: string;
  setNewName: (v: string) => void;
  newUnit: string;
  setNewUnit: (v: string) => void;
  newColumns: string;
  setNewColumns: React.Dispatch<React.SetStateAction<string>>;
  newRows: Record<string, string>[];
  setNewRows: React.Dispatch<React.SetStateAction<Record<string, string>[]>>;
  saving: boolean;
  handleSave: () => void;
  setEditingGuide: (g: SizeGuide | null) => void;
  confirm: (opts: { title: string; message: string; variant: 'danger' | 'warning' | 'info'; confirmText?: string }) => Promise<boolean>;
}

export default function SizeGuideFormCard({
  editingGuide,
  newName,
  setNewName,
  newUnit,
  setNewUnit,
  newColumns,
  setNewColumns,
  newRows,
  setNewRows,
  saving,
  handleSave,
  setEditingGuide,
  confirm,
}: SizeGuideFormCardProps) {
  const [promptState, setPromptState] = useState<{ title: string; defaultValue: string; target: 'add' | 'rename'; col?: string } | null>(null);
  const { isBusy, run } = useSingleFlightAction();
  const locked = saving || isBusy;

  const applyColumnPrompt = (value: string) => {
    if (!promptState) return;
    if (promptState.target === 'add') {
      const val = newColumns ? `${newColumns}, ${value}` : value;
      setNewColumns(val);
      const cols = val.split(',').map((s) => s.trim()).filter(Boolean);
      setNewRows((prev) =>
        prev.map((row) => {
          const updated = { ...row };
          cols.forEach((col) => {
            if (updated[col] === undefined) updated[col] = '';
          });
          return updated;
        })
      );
      return;
    }
    const col = promptState.col || '';
    if (value === col) return;
    const cols = newColumns.split(',').map((s) => s.trim()).filter(Boolean);
    setNewColumns(cols.map((c) => (c === col ? value : c)).join(', '));
    setNewRows((prev) =>
      prev.map((row) => {
        const updated = { ...row };
        if (updated[col] !== undefined) {
          updated[value] = updated[col];
          delete updated[col];
        }
        return updated;
      })
    );
  };

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 p-6 shadow-sm space-y-4">
      <h2 className="text-sm font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
        {editingGuide ? `Edit Guide: ${editingGuide.name}` : 'Create Size Guide Preset'}
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Preset Name</label>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Kids Fleece Tracksuit"
            className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-4 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#e94560]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
            Measurement Type / Unit
          </label>
          <div className="flex gap-2 min-w-0">
            <select
              value={['INCHES', 'CM', 'MM', 'ML', 'KG', 'GRAMS'].includes(newUnit.toUpperCase()) ? newUnit.toUpperCase() : 'CUSTOM'}
              onChange={(e) => {
                if (e.target.value !== 'CUSTOM') {
                  setNewUnit(e.target.value);
                }
              }}
              className="shrink-0 max-w-[48%] rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2.5 text-xs font-bold focus:outline-none focus:border-[#e94560] cursor-pointer appearance-none"
            >
              <option value="INCHES">Inches (in)</option>
              <option value="CM">Centimeters (cm)</option>
              <option value="MM">Millimeters (mm)</option>
              <option value="ML">Milliliters (ml)</option>
              <option value="KG">Kilograms (kg)</option>
              <option value="GRAMS">Grams (g)</option>
              <option value="CUSTOM">Custom Unit...</option>
            </select>
            <input
              type="text"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value.toUpperCase())}
              placeholder="e.g. INCHES, CM, ML"
              className="flex-1 min-w-0 w-full box-border rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2.5 text-xs font-black uppercase focus:outline-none focus:border-[#e94560]"
            />
          </div>
          <span className="text-[10px] text-gray-400 mt-1 block">
            Will display on store as: &ldquo;MEASUREMENTS IN {newUnit || 'INCHES'}&rdquo;
          </span>
        </div>
      </div>

      <div className="hidden">
        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Table Columns (Comma-separated)</label>
        <input
          type="text"
          value={newColumns}
          onChange={(e) => {
            const val = e.target.value;
            setNewColumns(val);
            const cols = val.split(',').map((s) => s.trim()).filter(Boolean);
            setNewRows((prev) =>
              prev.map((row) => {
                const updated = { ...row };
                cols.forEach((col) => {
                  if (updated[col] === undefined) updated[col] = '';
                });
                return updated;
              })
            );
          }}
          placeholder="Size, Chest, Length, Shoulder"
          className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-4 py-2.5 text-sm focus:outline-none focus:border-[#e94560]"
        />
      </div>

      {/* Sizing Rows Table */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs font-bold text-gray-500 uppercase">Sizing Rows</label>
          <button
            type="button"
            onClick={() => setPromptState({ title: 'Add Column', defaultValue: '', target: 'add' })}
            disabled={locked}
            className="flex items-center gap-1.5 text-[#e94560] hover:text-[#d8344e] text-xs font-bold py-1.5 px-3 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed border border-[#e94560]/20 hover:border-[#e94560]/40"
          >
            <Plus className="h-3.5 w-3.5" /> Add Column
          </button>
        </div>
        <div className="border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-[#0f0f1b]">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left border-collapse min-w-[300px]">
              <thead>
                <tr className="bg-gray-50 dark:bg-white/5 border-b border-gray-200 dark:border-gray-800">
                  {newColumns
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .map((col, i) => (
                      <th
                        key={i}
                        className="px-4 py-3 text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap group"
                      >
                        <div className="flex items-center gap-2 bg-gray-100/50 dark:bg-white/5 py-1 px-2 rounded-lg border border-gray-200/50 dark:border-gray-800/50">
                          <span className="text-gray-700 dark:text-gray-300">{col}</span>
                          <div className="flex items-center gap-1 ml-1 pl-2 border-l border-gray-200 dark:border-gray-700">
                            <button
                              type="button"
                              onClick={() => setPromptState({ title: 'Edit Column Name', defaultValue: col, target: 'rename', col })}
                              disabled={locked}
                              className="text-gray-400 hover:text-blue-500 transition-colors p-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Edit column name"
                            >
                              <Edit2 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => {
                                void run(`remove-column:${col}`, async () => {
                                  const confirmed = await confirm({
                                    title: 'Remove Column',
                                    message: `Remove column "${col}"?`,
                                    variant: 'danger',
                                    confirmText: 'Remove',
                                  });
                                  if (confirmed) {
                                    const cols = newColumns.split(',').map((s) => s.trim()).filter(Boolean);
                                    const updatedCols = cols.filter((c) => c !== col);
                                    setNewColumns(updatedCols.join(', '));
                                    setNewRows((prev) =>
                                      prev.map((row) => {
                                        const updated = { ...row };
                                        delete updated[col];
                                        return updated;
                                      })
                                    );
                                  }
                                });
                              }}
                              className="text-gray-400 hover:text-red-500 transition-colors p-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="Remove column"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </th>
                    ))}
                  <th className="px-4 py-3 text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider text-center whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {newRows.map((row, ri) => {
                  const activeCols = newColumns.split(',').map((s) => s.trim()).filter(Boolean);
                  return (
                    <tr key={ri} className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50/30">
                      {activeCols.map((col, ci) => (
                        <td key={ci} className="px-2 py-2">
                          <input
                            type="text"
                            value={row[col] || ''}
                            onChange={(e) => {
                              const updated = [...newRows];
                              updated[ri] = { ...updated[ri], [col]: e.target.value };
                              setNewRows(updated);
                            }}
                            disabled={locked}
                            placeholder="-"
                            className="w-full min-h-[44px] px-2 py-1.5 text-xs border border-transparent hover:border-gray-200 focus:border-[#e94560] dark:focus:border-[#e94560] bg-transparent rounded-lg font-semibold focus:outline-none transition-colors"
                          />
                        </td>
                      ))}
                      <td className="px-4 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setNewRows((prev) => prev.filter((_, idx) => idx !== ri));
                          }}
                          disabled={locked}
                          className="p-1.5 text-gray-400 hover:text-red-500 dark:hover:text-red-400 rounded-lg transition-colors cursor-pointer mx-auto disabled:opacity-50 disabled:cursor-not-allowed"
                          title="Delete Row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {newRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={newColumns.split(',').filter(Boolean).length + 1}
                      className="text-center py-6 text-xs italic text-gray-400"
                    >
                      No sizing rows added. Click below to add your first row!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="p-3 bg-gray-50/50 dark:bg-white/5 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={() => {
                const cols = newColumns.split(',').map((s) => s.trim()).filter(Boolean);
                const newRow: Record<string, string> = {};
                cols.forEach((col) => {
                  newRow[col] = '';
                });
                setNewRows((prev) => [...prev, newRow]);
              }}
              disabled={locked}
              className="flex items-center gap-1.5 text-[#e94560] hover:text-[#d8344e] text-xs font-bold py-1.5 px-3 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed border border-[#e94560]/20 hover:border-[#e94560]/40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Sizing Row</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={locked}
          aria-busy={saving || undefined}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#e94560] text-white text-sm font-bold hover:bg-[#d8344e] transition-colors cursor-pointer active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? 'Saving…' : editingGuide ? 'Update Guide' : 'Save Guide'}
        </button>
        {editingGuide && (
          <button
            type="button"
            onClick={() => {
              setEditingGuide(null);
              setNewName('');
              setNewColumns('Size, Chest, Length, Shoulder');
              setNewRows([
                { Size: 'S', Chest: '38', Length: '26', Shoulder: '17' },
                { Size: 'M', Chest: '40', Length: '27', Shoulder: '18' },
                { Size: 'L', Chest: '42', Length: '28', Shoulder: '19' },
              ]);
            }}
            disabled={locked}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-sm font-bold hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel Edit
          </button>
        )}
      </div>

      <PromptDialog
        open={Boolean(promptState)}
        title={promptState?.title || ''}
        placeholder={promptState?.target === 'add' ? 'e.g. Waist' : 'Column name'}
        defaultValue={promptState?.defaultValue || ''}
        confirmLabel={promptState?.target === 'add' ? 'Add Column' : 'Rename'}
        onClose={() => setPromptState(null)}
        onSubmit={applyColumnPrompt}
      />
    </div>
  );
}
