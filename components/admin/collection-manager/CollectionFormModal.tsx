import React, { useState, useEffect } from 'react';
import { Plus, X, Image as ImageIcon, Loader2, Zap, RefreshCw } from '@/components/common/Icons';
import { Category, Collection } from '@/lib/types';
import { toast } from 'sonner';
import MediaSelectorModal from '../MediaSelectorModal';
import RichTextEditor from '../RichTextEditor';
import CategoryAssignmentInput from './CategoryAssignmentInput';
import { Modal } from '@/components/common/Modal';
import { slugify } from '@/lib/utils/slugify';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';
import ToggleSwitch from '@/components/common/ToggleSwitch';

interface CollectionFormModalProps {
  editId: string | null;
  initialData?: Collection | null;
  categories: Category[];
  aiEnabled?: boolean;
  onClose: () => void;
  onSubmitSuccess: (collection: Collection, assignedCats: Category[]) => Promise<void>;
}

export default function CollectionFormModal({
  editId,
  initialData,
  categories,
  aiEnabled,
  onClose,
  onSubmitSuccess,
}: CollectionFormModalProps) {
  const [name, setName] = useState(initialData?.name || '');
  const [slug, setSlug] = useState(initialData?.slug || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [imageUrl, setImageUrl] = useState(initialData?.image_url || '');
  const [sortOrder, setSortOrder] = useState(initialData?.sort_order?.toString() || '0');
  const [active, setActive] = useState(initialData ? initialData.active : true);
  const [assignedCategories, setAssignedCategories] = useState<Category[]>(initialData?.categories || []);

  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const { isBusy, isPending, run } = useSingleFlightAction();
  const isAiGenerating = isPending('ai');
  const isSubmitting = isPending('save');
  const [aiConfigured] = useState<boolean>(aiEnabled ?? false);
  const [isSlugTouched, setIsSlugTouched] = useState(false);

  // Auto-fill slug when name changes (unless manually edited)
  useEffect(() => {
    if (name && !isSlugTouched) {
      setSlug(slugify(name));
    }
  }, [name, isSlugTouched]);

  const handleAICopywrite = async () => {
    if (!name.trim()) {
      return toast.error('Please enter a Collection Name first before generating AI description.');
    }
    await run('ai', async () => {
    try {
      toast.info('AI is drafting professional collection copy...');

      const payload = {
        entity_type: 'collection',
        entity_id: editId || 'new',
        entity_data: {
          name: name.trim(),
          description: description.trim() || undefined,
          slug: slug.trim()
        }
      };

      const response = await fetch('/api/seo/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) throw new Error(resData.error || 'AI generation failed');

      if (resData.skipped) {
        toast.warning(resData.message || 'AI keys not configured');
      } else {
        const data = resData.data;
        if (data.long_description) {
          setDescription(data.long_description);
        }
        toast.success('AI description generated successfully!');
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'AI generation failed');
    }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Collection Name is required');
    if (!slug.trim()) return toast.error('Collection Slug is required');

    await run('save', async () => {
    try {
      const payload: Partial<Collection> = {
        name: name.trim(),
        slug: slug.trim(),
        description: description.trim() || undefined,
        image_url: imageUrl.trim() || undefined,
        sort_order: parseInt(sortOrder) || 0,
        active
      };
      await onSubmitSuccess(payload as Collection, assignedCategories);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save collection');
    }
    });
  };

  return (
    <>
      <Modal
        open
        onClose={() => { if (!isBusy) onClose(); }}
        variant="sheet"
        size="md"
        showClose={false}
        ariaLabel={editId ? 'Edit Collection' : 'Create Collection'}
        zIndexClassName="z-[100]"
        className="!bg-transparent !border-0 !shadow-none !rounded-none !overflow-visible"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="collection-form-modal-title"
          className="relative w-full max-w-3xl mx-auto bg-white dark:bg-[#16162a] rounded-t-3xl sm:rounded-2xl border-t border-x sm:border border-gray-200 dark:border-gray-800 shadow-2xl flex flex-col max-h-[92dvh] sm:max-h-[90dvh] overflow-hidden text-gray-900 dark:text-white"
        >
          
          {/* Sticky Header */}
          <div className="flex justify-between items-center px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-150 dark:border-gray-800 shrink-0 bg-white dark:bg-[#16162a]">
            <div className="flex items-center gap-2 sm:gap-3">
              <h3 id="collection-form-modal-title" className="text-base font-extrabold tracking-tight text-gray-900 dark:text-white">
                {editId ? 'Edit Collection' : 'Create Collection'}
              </h3>
              {name.trim() !== '' && (
                <button
                  type="button"
                  onClick={aiConfigured ? handleAICopywrite : () => { toast.info('AI is not enabled. Go to Admin → Settings → AI Copywriter to enable it.', { duration: 5000 }); }}
                  disabled={isBusy}
                  aria-busy={isAiGenerating || undefined}
                  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.98] ${
                    aiConfigured
                      ? 'bg-purple-600 bg-linear-to-r from-purple-600 to-indigo-600 hover:bg-purple-700 hover:from-purple-700 hover:to-indigo-700'
                      : 'bg-gray-400 hover:bg-gray-500'
                  }`}
                  title={aiConfigured ? 'Generate AI copy' : 'Enable AI in Settings → AI Copywriter'}
                >
                  {isAiGenerating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Zap className="w-3.5 h-3.5 fill-current" />
                  )}
                  <span className="hidden sm:inline">AI Generate Copy</span>
                  <span className="sm:hidden">AI Copy</span>
                </button>
              )}
            </div>
            <button 
              type="button"
              onClick={onClose} 
              disabled={isBusy}
              className="text-gray-400 hover:text-gray-650 dark:hover:text-white cursor-pointer p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 transition-all min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Form Container */}
          <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Scrollable Form Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5 touch-pan-y scroll-smooth custom-scrollbar" style={{ WebkitOverflowScrolling: 'touch' }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500">Collection Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    const newName = e.target.value;
                    setName(newName);
                    if (!isSlugTouched) {
                      setSlug(slugify(newName));
                    }
                  }}
                  className="mt-1.5 w-full rounded-xl border border-gray-250 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 px-4 py-2.5 text-sm font-medium focus:border-[#e94560] focus:bg-white focus:outline-none transition-all dark:text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500">Collection Slug *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setSlug(slugify(name));
                      setIsSlugTouched(false);
                    }}
                    disabled={isBusy}
                    className="text-[11px] font-bold text-[var(--color-primary,#e94560)] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Generate slug from collection name"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Sync with Name</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => {
                    setIsSlugTouched(true);
                    setSlug(e.target.value);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-gray-255 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 px-4 py-2.5 text-sm font-medium focus:border-[#e94560] focus:bg-white focus:outline-none transition-all dark:text-white"
                />
                {slug && (
                  <p className="mt-1 text-[10px] text-gray-550 dark:text-gray-400 font-bold">
                    Preview Path:{' '}
                    <a
                      href={`/shop?collection=${slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#e94560] font-mono underline hover:text-[#e94560]/80 transition-colors cursor-pointer"
                    >
                      /shop?collection={slug}
                    </a>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Collection Banner/Image</label>
                <div className="flex items-center gap-4 p-4 rounded-xl border border-dashed border-gray-250 dark:border-gray-850 bg-gray-50/20 dark:bg-[#0f0f1b]/20">
                  {imageUrl ? (
                    <div className="flex flex-col items-center gap-1.5 shrink-0">
                      <div className="relative h-14 w-14 border border-gray-200 dark:border-gray-850 rounded-lg overflow-hidden bg-white dark:bg-[#0f0f1b] flex items-center justify-center p-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imageUrl} alt="Collection Image Preview" className="h-full w-full object-cover" />
                      </div>
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        disabled={isBusy}
                        className="flex items-center gap-1 text-[10px] font-bold text-red-500 hover:text-red-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-gray-100 dark:bg-white/5 text-gray-400 shrink-0">
                      <Plus className="h-6 w-6" />
                    </div>
                  )}

                  <div className="flex-1 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsMediaModalOpen(true)}
                      disabled={isBusy}
                      className="relative self-start flex items-center gap-2 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-white/5 dark:hover:bg-white/10 text-gray-700 dark:text-gray-300 text-xs font-bold rounded-lg cursor-pointer transition-colors active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <ImageIcon className="h-4 w-4" />
                      Select Media
                    </button>
                    <span className="text-[10px] text-gray-400 dark:text-gray-500">Select or upload WebP &lt; 50 KB</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500">Global Sort Order</label>
                  <input
                    type="number"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-gray-250 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 px-4 py-2.5 text-sm font-medium focus:border-[#e94560] focus:bg-white focus:outline-none transition-all dark:text-white"
                  />
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <ToggleSwitch
                    checked={active}
                    onChange={() => setActive(!active)}
                    disabled={isBusy}
                    ariaLabel="Active (Show to customers)"
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300 select-none">
                    Active (Show to customers)
                  </span>
                </div>
              </div>
            </div>

            <CategoryAssignmentInput
              categories={categories}
              assignedCategories={assignedCategories}
              setAssignedCategories={setAssignedCategories}
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500">Description</label>
                {name.trim() !== '' && (
                  <button
                    type="button"
                    onClick={aiConfigured ? handleAICopywrite : () => { toast.info('AI is not enabled. Go to Admin → Settings → AI Copywriter to enable it.', { duration: 5000 }); }}
                    disabled={isBusy}
                    aria-busy={isAiGenerating || undefined}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed select-none active:scale-[0.98] ${
                      aiConfigured
                        ? 'bg-purple-600 bg-linear-to-r from-purple-600 to-indigo-600 hover:bg-purple-700 hover:from-purple-700 hover:to-indigo-700'
                        : 'bg-gray-400 hover:bg-gray-500'
                    }`}
                    title={aiConfigured ? 'Generate AI copy' : 'Enable AI in Settings → AI Copywriter'}
                  >
                    {isAiGenerating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Zap className="w-3.5 h-3.5 fill-current" />
                    )}
                    <span>AI Generate Copy</span>
                  </button>
                )}
              </div>
              <RichTextEditor
                value={description}
                onChange={setDescription}
                placeholder="Describe your collection..."
                minHeight="180px"
              />
            </div>

            </div>

            {/* Action Buttons (Sticky Footer) */}
            <div className="p-4 sm:p-6 pt-3 sm:pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-4 border-t border-gray-150 dark:border-gray-800 bg-gray-50 dark:bg-[#11111e] shrink-0">
              <div className="flex gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isBusy}
                  className="flex-1 min-h-[44px] flex items-center justify-center text-center border border-gray-250 dark:border-gray-700 text-gray-700 dark:text-gray-350 bg-white dark:bg-transparent rounded-xl py-2.5 sm:py-3 text-sm font-bold cursor-pointer hover:bg-gray-50 dark:hover:bg-white/5 transition-colors active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  aria-busy={isSubmitting || undefined}
                  className={`relative overflow-hidden flex-1 min-h-[44px] flex items-center justify-center gap-2 text-center rounded-xl py-2.5 sm:py-3 text-sm font-bold shadow-md cursor-pointer transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed ${
                    isSubmitting
                      ? 'bg-gray-400 dark:bg-gray-600'
                      : 'bg-[#1a1a2e] dark:bg-[#e94560] hover:opacity-90 text-white'
                  }`}
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin text-white" />}
                  <span className={isSubmitting ? 'text-white' : ''}>
                    {isSubmitting ? 'Saving...' : editId ? 'Update Collection' : 'Save Collection'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </Modal>

      {isMediaModalOpen && (
        <MediaSelectorModal
          isOpen={true}
          onSelect={(url) => {
            setImageUrl(url[0]);
            setIsMediaModalOpen(false);
          }}
          onClose={() => setIsMediaModalOpen(false)}
        />
      )}
    </>
  );
}
