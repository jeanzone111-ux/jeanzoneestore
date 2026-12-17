'use client';

import React, { useState } from 'react';
import { Plus, Edit, Trash2, X, Loader2 } from '@/components/common/Icons';
import { Modal } from '@/components/common/Modal';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { Badge } from '@/lib/types';
import { createBadge, updateBadge, deleteBadge } from '@/lib/services/badges';
import { isSystemBadgeName } from '@/lib/services/badges-constants';
import { toast } from 'sonner';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface BadgeManagerProps {
  initialBadges: Badge[];
}

const sortBadgesWithSystemFirst = (list: Badge[]) => {
  const systemOrder = ['featured', 'hot', 'sale', 'new'];
  return [...list].sort((a, b) => {
    const aSys = isSystemBadgeName(a.name);
    const bSys = isSystemBadgeName(b.name);
    if (aSys && !bSys) return -1;
    if (!aSys && bSys) return 1;
    if (aSys && bSys) {
      const idxA = systemOrder.indexOf(a.name.trim().toLowerCase());
      const idxB = systemOrder.indexOf(b.name.trim().toLowerCase());
      return (idxA !== -1 ? idxA : 99) - (idxB !== -1 ? idxB : 99);
    }
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });
};

export default function BadgeManager({ initialBadges }: BadgeManagerProps) {
  const { confirm } = useConfirm();
  const [badges, setBadges] = useState<Badge[]>(() => sortBadgesWithSystemFirst(initialBadges));
  
  // Modal states
  const [isOpen, setIsOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  
  // Form fields
  const [name, setName] = useState('');
  const [bgColor, setBgColor] = useState('#e94560');
  const [textColor, setTextColor] = useState('#ffffff');
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const isSubmitting = isPending('save');

  const handleOpenNew = () => {
    setEditId(null);
    setName('');
    setBgColor('#e94560');
    setTextColor('#ffffff');
    setIsOpen(true);
  };

  const handleOpenEdit = (badge: Badge) => {
    setEditId(badge.id);
    setName(badge.name);
    setBgColor(badge.bg_color);
    setTextColor(badge.text_color);
    setIsOpen(true);
  };

  const handleDelete = async (id: string) => {
    await run(`delete:${id}`, async () => {
      const confirmed = await confirm({
        title: 'Delete Badge',
        message: 'Are you sure you want to delete this badge? This will remove it from all linked products.',
        variant: 'danger',
        confirmText: 'Delete'
      });
      if (!confirmed) return;
      try {
        await deleteBadge(id);
        setBadges(prev => prev.filter(b => b.id !== id));
        toast.success('Badge deleted successfully');
      } catch (err) {
        toast.error('Failed to delete badge');
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Badge Name is required');
    if (!bgColor.trim()) return toast.error('Background Color is required');
    if (!textColor.trim()) return toast.error('Text Color is required');

    await run('save', async () => {
      const payload = {
        name: name.trim(),
        bgColor: bgColor.trim(),
        textColor: textColor.trim()
      };

      try {
        if (editId) {
          const updated = await updateBadge(editId, payload);
          setBadges(prev => sortBadgesWithSystemFirst(prev.map(b => b.id === editId ? updated : b)));
          toast.success('Badge updated successfully');
        } else {
          const created = await createBadge(payload);
          setBadges(prev => sortBadgesWithSystemFirst([created, ...prev]));
          toast.success('Badge created successfully');
        }
        setIsOpen(false);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Failed to save badge';
        toast.error(errMsg);
      }
    });
  };

  const displayBadges = sortBadgesWithSystemFirst(badges);

  return (
    <div className="space-y-6">
      {/* Header action */}
      <div className="flex justify-between items-center bg-white dark:bg-[#16162a] p-4 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">
          Total Saved Badges: {displayBadges.length}
        </div>
        <button
          type="button"
          onClick={handleOpenNew}
          disabled={isBusy}
          className="flex items-center gap-1.5 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] text-white px-5 py-2.5 text-sm font-bold shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="h-4.5 w-4.5" />
          <span>Create Badge</span>
        </button>
      </div>

      {/* Grid listing */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {displayBadges.map(badge => {
          const isSystemBadge = isSystemBadgeName(badge.name);
          return (
            <div 
              key={badge.id} 
              className="bg-white dark:bg-[#16162a] p-5 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col justify-between space-y-5 text-gray-900 dark:text-white transition-colors"
            >
              <div>
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-gray-900 dark:text-white text-base truncate max-w-[150px]">{badge.name}</h3>
                    {isSystemBadge && (
                      <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/30 px-1.5 py-0.5 rounded uppercase border border-indigo-200 dark:border-indigo-800">
                        System
                      </span>
                    )}
                  </div>
                  <span 
                    className="px-2.5 py-0.5 text-xs font-extrabold uppercase rounded-lg shadow-sm tracking-wider"
                    style={{ backgroundColor: badge.bg_color, color: badge.text_color }}
                  >
                    {badge.name}
                  </span>
                </div>
                
                <div className="mt-4 flex gap-4 text-xs font-medium text-gray-500 dark:text-gray-400">
                  <div>
                    <span className="block font-bold text-[10px] uppercase text-gray-400">Background</span>
                    <code className="bg-gray-50 dark:bg-[#0f0f1b] px-1.5 py-0.5 rounded font-mono text-[11px]">{badge.bg_color}</code>
                  </div>
                  <div>
                    <span className="block font-bold text-[10px] uppercase text-gray-400">Text Color</span>
                    <code className="bg-gray-50 dark:bg-[#0f0f1b] px-1.5 py-0.5 rounded font-mono text-[11px]">{badge.text_color}</code>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-3.5 border-t border-gray-100 dark:border-gray-800 justify-end">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(badge)}
                  disabled={isBusy}
                  className="flex items-center gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-[#e94560] bg-gray-50 dark:bg-white/5 hover:bg-gray-100 dark:hover:bg-white/10 px-3 py-2 rounded-lg cursor-pointer transition-colors active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Edit className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                {!isSystemBadge && (
                  <button
                    type="button"
                    onClick={() => handleDelete(badge.id)}
                    disabled={isBusy}
                    aria-busy={pendingKey === `delete:${badge.id}` || undefined}
                    className="flex items-center gap-1 text-xs font-semibold text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 px-3 py-2 rounded-lg cursor-pointer transition-colors active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {pendingKey === `delete:${badge.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>{pendingKey === `delete:${badge.id}` ? 'Deleting...' : 'Delete'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {badges.length === 0 && (
        <div className="text-center py-12 bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 rounded-2xl">
          <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">No badges found. Click "Create Badge" to add one!</p>
        </div>
      )}

      {/* modal overlay */}
      <Modal
        open={isOpen}
        onClose={() => setIsOpen(false)}
        variant="sheet"
        size="sm"
        showClose={false}
        zIndexClassName="z-[1055]"
        className="!bg-transparent !border-0 !shadow-none !rounded-none !overflow-visible"
      >
        <div className="bg-white dark:bg-[#16162a] w-full max-w-lg mx-auto rounded-t-3xl sm:rounded-2xl border-t border-x sm:border border-gray-200 dark:border-gray-800 shadow-xl overflow-hidden text-gray-900 dark:text-white will-change-transform flex flex-col max-h-[92dvh] sm:max-h-[90dvh]">
            <div className="flex justify-between items-center px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 dark:border-gray-800 shrink-0">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {editId ? 'Edit Badge' : 'Create New Badge'}
              </h3>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                disabled={isSubmitting}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-600 dark:hover:text-white cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Badge Label Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-850 bg-gray-50 dark:bg-[#0f0f1b] px-4 py-2.5 text-base sm:text-sm font-medium focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all text-gray-900 dark:text-white min-h-[44px] sm:min-h-0"
                  placeholder="e.g. FEATURED, SALE, HOT"
                />

                {/* Quick Presets */}
                <div className="mt-2.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">Quick Presets</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Featured', name: 'FEATURED', bg: '#e94560', text: '#ffffff' },
                      { label: 'Hot', name: 'HOT', bg: '#ea580c', text: '#ffffff' },
                      { label: 'Sale', name: 'SALE', bg: '#10b981', text: '#ffffff' },
                      { label: 'New', name: 'NEW', bg: '#d97706', text: '#ffffff' },
                      { label: 'Limited', name: 'LIMITED', bg: '#8b5cf6', text: '#ffffff' },
                    ].map(p => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setName(p.name);
                          setBgColor(p.bg);
                          setTextColor(p.text);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-bold border border-gray-200 dark:border-gray-700 hover:scale-105 transition-all cursor-pointer shadow-2xs"
                        style={{ backgroundColor: p.bg, color: p.text }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Background *</label>
                  <div className="flex gap-2 items-center mt-1.5">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-10 w-10 p-0 border border-gray-200 dark:border-gray-700 rounded-lg cursor-pointer bg-transparent"
                    />
                    <input
                      type="text"
                      required
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 dark:border-gray-850 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2 text-sm font-medium font-mono text-gray-900 dark:text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Text Color *</label>
                  <div className="flex gap-2 items-center mt-1.5">
                    <input
                      type="color"
                      value={textColor}
                      onChange={(e) => setTextColor(e.target.value)}
                      className="h-10 w-10 p-0 border border-gray-200 dark:border-gray-700 rounded-lg cursor-pointer bg-transparent"
                    />
                    <input
                      type="text"
                      required
                      value={textColor}
                      onChange={(e) => setTextColor(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 dark:border-gray-850 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2 text-sm font-medium font-mono text-gray-900 dark:text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Real-time Badge visual preview */}
              <div className="pt-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">Live Preview</span>
                <div className="flex justify-center p-8 bg-gray-50 dark:bg-[#0f0f1b]/50 rounded-2xl border border-dashed border-gray-200 dark:border-gray-800">
                  <span 
                    className="px-3.5 py-1 text-xs font-extrabold uppercase rounded-lg shadow-sm tracking-wider"
                    style={{ backgroundColor: bgColor, color: textColor }}
                  >
                    {name || 'PREVIEW PILL'}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 sm:gap-4 pt-3 sm:pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-0">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isSubmitting}
                  className="flex-1 min-h-[44px] flex items-center justify-center text-center border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 bg-white dark:bg-[#16162a] hover:bg-gray-50 dark:hover:bg-white/5 rounded-xl py-2.5 sm:py-3 text-sm font-semibold cursor-pointer transition-colors active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting || undefined}
                  className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 text-center rounded-xl py-2.5 sm:py-3 text-sm font-bold shadow-md cursor-pointer transition-all active:scale-[0.98] ${
                    isSubmitting
                      ? 'bg-gray-400 dark:bg-gray-600 text-white cursor-not-allowed'
                      : 'bg-[#1a1a2e] hover:bg-[#e94560] text-white'
                  }`}
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{isSubmitting ? 'Saving...' : 'Save Badge'}</span>
                </button>
              </div>
            </form>
          </div>
      </Modal>
    </div>
  );
}
