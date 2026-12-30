'use client';

import React, { useState, useMemo } from 'react';
import { Modal } from '@/components/common/Modal';
import { UnifiedSearchInput, highlightSearchMatch } from '@/components/common/UnifiedSearchInput';
import { Product } from '@/lib/types';
import { Loader2, Plus, Trash2, Check, Edit } from '@/components/common/Icons';
import { toast } from 'sonner';
import type { ReportingProductGroup } from './productSalesUtils';

const COLOR_SWATCHES = ['#6366f1', '#7c3aed', '#2563eb', '#0d9488', '#ea580c', '#dc2626', '#db2777', '#d97706'];

interface ProductGroupManagerModalProps {
  open: boolean;
  onClose: () => void;
  groups: ReportingProductGroup[];
  products: Product[];
  prefillProductIds?: string[];
  onGroupsChanged: (next: ReportingProductGroup[]) => void;
}

export default function ProductGroupManagerModal({
  open,
  onClose,
  groups,
  products,
  prefillProductIds = [],
  onGroupsChanged,
}: ProductGroupManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => prefillProductIds);
  const [search, setSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.deleted_at).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.category?.name || '').toLowerCase().includes(q)
    );
  }, [activeProducts, search]);

  const startCreate = () => {
    setEditingId(null);
    setName('');
    setColor('#6366f1');
    setSelectedIds([]);
  };

  const startEdit = (g: ReportingProductGroup) => {
    setEditingId(g.id);
    setName(g.name);
    setColor(g.color || '#6366f1');
    setSelectedIds(g.product_ids || []);
  };

  const toggleProduct = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error('Please enter a group name');
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/reporting/groups', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          id: editingId || undefined,
          name: trimmed,
          color,
          product_ids: selectedIds,
          sort_order: editingId ? undefined : groups.length,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { group?: ReportingProductGroup; error?: string };
      if (!res.ok || !json.group) {
        throw new Error(json.error || 'Failed to save group');
      }
      const next = editingId
        ? groups.map((g) => (g.id === editingId ? json.group! : g))
        : [...groups, json.group];
      onGroupsChanged(next);
      toast.success(editingId ? 'Group updated' : 'Group saved to database');
      startCreate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save group');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/reporting/groups?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || 'Failed to delete group');
      }
      onGroupsChanged(groups.filter((g) => g.id !== id));
      if (editingId === id) startCreate();
      toast.success('Group deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete group');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="sheet"
      size="md"
      title={editingId ? 'Edit Product Group' : 'Manage Custom Product Groups'}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
            {selectedIds.length} product{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={startCreate}
                className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !name.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{editingId ? 'Update Group' : 'Save Group'}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Existing Saved Groups */}
        {groups.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Saved Groups ({groups.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <div
                  key={g.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                    editingId === g.id
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                      : 'border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 text-gray-800 dark:text-gray-200'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                  <span>{g.name}</span>
                  <span className="text-[10px] text-gray-400">({g.product_ids?.length || 0})</span>
                  <button
                    type="button"
                    onClick={() => startEdit(g)}
                    className="p-1 rounded-md text-gray-500 hover:text-indigo-600 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                    title="Edit group"
                  >
                    <Edit className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(g.id)}
                    disabled={deletingId === g.id}
                    className="p-1 rounded-md text-gray-400 hover:text-red-600 hover:bg-white dark:hover:bg-white/10 cursor-pointer disabled:opacity-40"
                    title="Delete group"
                  >
                    {deletingId === g.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Group Name + Color */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-gray-200 dark:border-gray-800">
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">
              Group Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Supplier A, Featured Sets, Zaynahs..."
              className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] px-3 py-2 text-sm font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">
              Group Color
            </label>
            <div className="flex items-center gap-2 pt-1.5 flex-wrap">
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  aria-label={`Color ${hex}`}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                    color === hex ? 'ring-2 ring-offset-2 ring-gray-900 dark:ring-white scale-110' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {color === hex && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Product Picker */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Select Products for this Group
            </span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
              >
                Clear ({selectedIds.length})
              </button>
            )}
          </div>
          <UnifiedSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search product name, SKU, or category..."
            resultCount={filteredProducts.length}
          />
          <div className="max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-[#16162a]">
            {filteredProducts.slice(0, 120).map((p) => {
              const checked = selectedIds.includes(p.id);
              const thumb = p.images?.find((i) => i.is_primary)?.url || p.images?.[0]?.url;
              return (
                <label
                  key={p.id}
                  className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
                    checked ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : 'hover:bg-gray-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleProduct(p.id)}
                    className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                  />
                  {thumb ? (
                    <img src={thumb} alt="" loading="lazy" className="w-8 h-8 rounded-lg object-cover border border-gray-200 dark:border-gray-700 shrink-0" />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-gray-900 dark:text-white truncate">
                      {highlightSearchMatch(p.name, search)}
                    </div>
                    <div className="text-[10px] text-gray-400 font-semibold truncate">
                      {p.category?.name || 'Uncategorized'} · Rs. {Number(p.price || 0).toLocaleString()}
                    </div>
                  </div>
                </label>
              );
            })}
            {filteredProducts.length === 0 && (
              <div className="py-8 text-center text-xs text-gray-400 font-semibold">
                No matching products
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
