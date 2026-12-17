'use client';

import React, { useState, useEffect } from 'react';
import { X, Image, Plus, Package, Send, Check, Search, Loader2 } from '@/components/common/Icons';
import { Modal } from '@/components/common/Modal';
import { submitAdminCustomReview } from '@/lib/services/reviews';
import { submitSocialProof, updateSocialProof } from '@/lib/services/social-proof/mutate';
import { getProductsPickerAdminAction } from '@/lib/services/products/actions';
import { SocialProof, Product } from '@/lib/types';
import MediaSelectorModal from './MediaSelectorModal';
import { toast } from 'sonner';
import StarRating from '@/components/store/StarRating';
import { rankProducts } from '@/lib/services/product-search/useInMemoryProductSearch';
import ProductSearchPicker from '@/components/common/ProductSearchPicker';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface PostReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editProof?: SocialProof | null;
}

export default function PostReviewModal({ isOpen, onClose, onSuccess, editProof }: PostReviewModalProps) {
  const [postType, setPostType] = useState<'review' | 'social_proof'>('social_proof');
  const [products, setProducts] = useState<Product[]>([]);
  const [showMediaSelector, setShowMediaSelector] = useState(false);
  const { isBusy: submitting, run } = useSingleFlightAction();

  // Review fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [screenshotUrl, setScreenshotUrl] = useState('');

  // Social proof fields
  const [proofImageUrl, setProofImageUrl] = useState('');
  const [proofCaption, setProofCaption] = useState('');
  const [proofSourceType, setProofSourceType] = useState<'whatsapp' | 'instagram' | 'facebook' | 'manual'>('whatsapp');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');

  const isEditing = !!editProof;

  useEffect(() => {
    if (!isOpen) return;
    getProductsPickerAdminAction().then(setProducts).catch(() => {});
    if (editProof) {
      setPostType('social_proof');
      setProofImageUrl(editProof.image_url);
      setProofCaption(editProof.caption || '');
      setProofSourceType(editProof.source_type);
      setSelectedProductIds(editProof.product_ids || []);
    }
  }, [isOpen, editProof]);

  const resetForm = () => {
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setRating(5);
    setComment('');
    setSelectedProductId('');
    setScreenshotUrl('');
    setProofImageUrl('');
    setProofCaption('');
    setProofSourceType('whatsapp');
    setSelectedProductIds([]);
  };

  const toggleProductId = (id: string) => {
    setSelectedProductIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      toast.error('Customer name is required');
      return;
    }
    await run('submit-review', async () => {
      try {
        await submitAdminCustomReview({
          productId: selectedProductId || null,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          customerEmail: customerEmail.trim() || undefined,
          rating,
          comment: comment.trim() || undefined,
          screenshotUrl: screenshotUrl || undefined
        });
        toast.success('Custom review posted successfully');
        resetForm();
        onSuccess();
        onClose();
      } catch (err) {
        toast.error('Failed to post review');
      }
    });
  };

  const handleSubmitSocialProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofImageUrl) {
      toast.error('Please select or upload an image');
      return;
    }
    await run('submit-proof', async () => {
      try {
        if (isEditing && editProof) {
          await updateSocialProof(editProof.id, {
            imageUrl: proofImageUrl,
            caption: proofCaption.trim() || undefined,
            sourceType: proofSourceType,
            productIds: selectedProductIds
          });
          toast.success('Social proof updated');
        } else {
          await submitSocialProof({
            imageUrl: proofImageUrl,
            caption: proofCaption.trim() || undefined,
            sourceType: proofSourceType,
            productIds: selectedProductIds
          });
          toast.success('Social proof posted successfully');
        }
        resetForm();
        onSuccess();
        onClose();
      } catch (err) {
        toast.error('Failed to post social proof');
      }
    });
  };

  const mediaSelectHandler = (urls: string[]) => {
    if (urls[0]) {
      if (postType === 'review') setScreenshotUrl(urls[0]);
      else setProofImageUrl(urls[0]);
    }
    setShowMediaSelector(false);
  };

  return (
    <Modal
      open={isOpen}
      onClose={() => { if (!submitting) onClose(); }}
      variant="sheet"
      showClose={false}
      size="md"
      className="!max-h-[92dvh] sm:!max-h-[90vh]"
    >
      {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white">
              {isEditing ? 'Edit Social Proof' : 'Post Customer Content'}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {isEditing ? 'Update the social proof entry' : 'Create a review or share social proof'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-white transition-all cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Type Toggle (only when not editing) */}
        {!isEditing && (
          <div className="flex border-b border-gray-100 dark:border-gray-800 px-6 pt-3 gap-4">
            <button
              type="button"
              onClick={() => setPostType('review')}
              disabled={submitting}
              className={`pb-3 text-sm font-bold transition-all cursor-pointer border-b-2 disabled:opacity-50 disabled:cursor-not-allowed ${postType === 'review' ? 'border-[#e94560] text-[#e94560]' : 'border-transparent text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'}`}
            >
              <Package className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
              Product Review
            </button>
            <button
              type="button"
              onClick={() => { setPostType('social_proof'); setSelectedProductIds([]); }}
              disabled={submitting}
              className={`pb-3 text-sm font-bold transition-all cursor-pointer border-b-2 disabled:opacity-50 disabled:cursor-not-allowed ${postType === 'social_proof' ? 'border-[#e94560] text-[#e94560]' : 'border-transparent text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'}`}
            >
              <Image className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
              Social Proof Wall
            </button>
          </div>
        )}

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 p-6">
          {postType === 'review' && !isEditing ? (
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Screenshot / Image (Optional)</label>
                {screenshotUrl ? (
                  <div className="relative w-full h-32 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 mb-2">
                    <img src={screenshotUrl} alt="Review screenshot" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setScreenshotUrl('')} className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 cursor-pointer text-xs">X</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setShowMediaSelector(true)} disabled={submitting} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 text-sm font-medium hover:border-[#e94560] hover:text-[#e94560] transition-all cursor-pointer active:scale-98 w-full justify-center disabled:opacity-50 disabled:cursor-not-allowed">
                    <Plus className="w-4 h-4" />
                    Upload or Select Image
                  </button>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Attach to Product (Optional)</label>
                <ProductSearchPicker
                  value={selectedProductId}
                  onChange={(id) => setSelectedProductId(id)}
                  initialProducts={products.map((p) => ({
                    id: p.id,
                    name: p.name,
                    slug: p.slug,
                    price: p.price,
                    sku: p.sku,
                    image: p.images?.[0]?.url || '',
                  }))}
                  placeholder="Search products to attach (or leave empty for general store review)..."
                  allowClear={true}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Customer Name <span className="text-red-500">*</span></label>
                  <input type="text" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Muhammad Shoaib" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:outline-none transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">WhatsApp / Phone</label>
                  <input type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="e.g. 03284114551" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:outline-none transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Email Address</label>
                  <input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="e.g. customer@example.com" className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:outline-none transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Rating <span className="text-red-500">*</span></label>
                  <StarRating rating={rating} interactive={true} onChange={setRating} starSize={24} showText={false} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Review Comment</label>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write the customer's review..." rows={3} className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:outline-none transition-all resize-none" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={onClose} disabled={submitting} className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5 transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button>
                <button type="submit" disabled={submitting || !customerName.trim()} aria-busy={submitting || undefined} className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-bold transition-all cursor-pointer active:scale-95">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{submitting ? 'Posting...' : 'Post Review'}</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitSocialProof} className="space-y-4">
              {/* Privacy lockout notice */}
              <div className="bg-amber-50 dark:bg-amber-500/5 border border-amber-200 dark:border-amber-500/20 rounded-xl px-4 py-3 text-xs font-medium text-amber-700 dark:text-amber-400 flex items-center gap-2">
                <Check className="w-4 h-4 flex-shrink-0" />
                Administrative Privacy Rule: Customer PII (Name, Phone, Email) is strictly excluded from this layer.
              </div>

              {/* Image */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Screenshot / Image Source <span className="text-red-500">*</span></label>
                {proofImageUrl ? (
                  <div className="relative w-full h-40 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 mb-2">
                    <img src={proofImageUrl} alt="Social proof" className="w-full h-full object-contain bg-gray-50 dark:bg-black/20" />
                    <button type="button" onClick={() => setProofImageUrl('')} className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 cursor-pointer text-xs">X</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setShowMediaSelector(true)} disabled={submitting} className="flex items-center gap-2 px-4 py-8 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 text-sm font-medium hover:border-[#e94560] hover:text-[#e94560] transition-all cursor-pointer active:scale-98 w-full justify-center disabled:opacity-50 disabled:cursor-not-allowed">
                    <Plus className="w-5 h-5" />
                    Upload or Select Image from Media Library
                  </button>
                )}
              </div>

              {/* Source Type */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Source Type</label>
                <select value={proofSourceType} onChange={(e) => setProofSourceType(e.target.value as 'whatsapp' | 'instagram' | 'facebook' | 'manual')} className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#e94560] focus:outline-none transition-all">
                  <option value="whatsapp">WhatsApp</option>
                  <option value="instagram">Instagram DM</option>
                  <option value="facebook">Facebook</option>
                  <option value="manual">Manual / Other</option>
                </select>
              </div>

              {/* Caption */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Caption (Optional)</label>
                <textarea value={proofCaption} onChange={(e) => setProofCaption(e.target.value)} placeholder="Add a caption or context for this social proof..." rows={2} className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:outline-none transition-all resize-none" />
              </div>

              {/* Multi-product tags with search */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 mb-1.5">Tag Multiple Products (Optional)</label>
                <p className="text-[10px] text-gray-400 mb-2">Search and select all products referenced in this conversation</p>
                <div className="border border-gray-200 dark:border-gray-700 rounded-xl bg-gray-50/50 dark:bg-[#0f0f1b]/50 overflow-hidden">
                  <div className="relative border-b border-gray-200 dark:border-gray-700">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search products by name or SKU..."
                      className="w-full pl-9 pr-3 py-2.5 text-sm font-medium bg-transparent text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto p-2">
                    {products.length === 0 && (
                      <p className="text-xs text-gray-400 italic text-center py-4">No products found</p>
                    )}
                    {(() => {
                      const filtered = rankProducts(products, productSearch);
                      if (filtered.length === 0 && productSearch) {
                        return <p className="text-xs text-gray-400 italic text-center py-4">No products match &quot;{productSearch}&quot;</p>;
                      }
                      return filtered.map((p) => (
                        <label
                          key={p.id}
                          className={`flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-all text-sm font-medium ${
                            selectedProductIds.includes(p.id)
                              ? 'bg-[#e94560]/10 dark:bg-[#e94560]/20 text-[#e94560] dark:text-[#e94560] border border-[#e94560]/30'
                              : 'hover:bg-gray-100 dark:hover:bg-white/5 text-gray-700 dark:text-gray-300 border border-transparent'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedProductIds.includes(p.id)}
                            onChange={() => toggleProductId(p.id)}
                            className="w-4 h-4 rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] cursor-pointer"
                          />
                          <div className="relative w-8 h-8 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 shrink-0 border border-gray-200 dark:border-gray-700">
                            {p.images?.[0]?.url ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={p.images[0].url} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-400">
                                <Package className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="truncate text-xs sm:text-sm font-semibold">{p.name}</div>
                            {typeof p.price === 'number' && (
                              <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                Rs. {p.price.toLocaleString()}
                              </div>
                            )}
                          </div>
                        </label>
                      ));
                    })()}
                  </div>
                </div>
                {selectedProductIds.length > 0 && (
                  <p className="text-[10px] text-gray-400 mt-1.5">
                    {selectedProductIds.length} product{selectedProductIds.length !== 1 ? 's' : ''} tagged
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-2">
                <button type="button" onClick={onClose} disabled={submitting} className="min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5 transition-all cursor-pointer active:scale-95 flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button>
                <button type="submit" disabled={submitting || !proofImageUrl} aria-busy={submitting || undefined} className="min-h-[44px] flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-bold transition-all cursor-pointer active:scale-95">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{submitting ? 'Saving...' : isEditing ? 'Update Proof' : 'Post to Wall'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {showMediaSelector && (
          <MediaSelectorModal
            isOpen={showMediaSelector}
            onClose={() => setShowMediaSelector(false)}
            onSelect={mediaSelectHandler}
            multiple={false}
          />
        )}
    </Modal>
  );
}
