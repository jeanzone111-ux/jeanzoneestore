'use client';

import React, { useState, useEffect } from 'react';
import {
  ShoppingCart,
  Plus,
  Minus,
  Check,
  Heart,
  Share2,
  Eye,
  HelpCircle,
  Ruler,
  WhatsAppIcon
} from '@/components/common/Icons';
import { StoreSettings, Product, ProductVariant, ProductModifier } from '@/lib/types';
import { isFeatureEnabled } from '@/lib/features/premium';
import VariantSelector from '../VariantSelector';
import { formatPrice } from '@/lib/utils/whatsapp';
import { ProductDetailPriceTimer } from './info/ProductDetailPriceTimer';
import { ProductDetailTrustBadges } from './info/ProductDetailTrustBadges';
import { AddToCartButton } from '@/components/store/AddToCartButton';
import { useCartStore } from '@/lib/store/cartStore';

interface ProductDetailInfoProps {
  product: Product;
  settings: StoreSettings;
  selectedVariant?: ProductVariant;
  onVariantChange: (v?: ProductVariant) => void;
  selectedModifiers: ProductModifier[];
  onModifierToggle: (m: ProductModifier) => void;
  quantity: number;
  setQuantity: React.Dispatch<React.SetStateAction<number>>;
  stockAvailable: number;
  unitPrice: number;
  minPrice: number;
  maxPrice: number;
  hasPriceRange: boolean;
  displayRating: number;
  displayCount: number;
  viewerCount: number;
  timeLeft: { hours: number; minutes: number; seconds: number; expired: boolean; isIncoming: boolean; isInfinite: boolean };
  isWishlisted: boolean;
  onToggleWishlist: (e: React.MouseEvent) => void;
  onAddToCart: (e: React.MouseEvent) => void;
  onOpenShareModal: () => void;
  onOpenSizeGuide: () => void;
  whatsappUrl: string;
  onPreviewImage?: (url: string) => void;
}

export default function ProductDetailInfo({
  product,
  settings,
  selectedVariant,
  onVariantChange,
  selectedModifiers,
  onModifierToggle,
  quantity,
  setQuantity,
  stockAvailable,
  unitPrice,
  minPrice,
  maxPrice,
  hasPriceRange,
  displayRating,
  displayCount,
  viewerCount,
  timeLeft,
  isWishlisted,
  onToggleWishlist,
  onAddToCart,
  onOpenShareModal,
  onOpenSizeGuide,
  whatsappUrl,
  onPreviewImage,
}: ProductDetailInfoProps) {
  const [mounted, setMounted] = useState(false);
  const [missingAxes, setMissingAxes] = useState<string[]>([]);
  const [highlightMissing, setHighlightMissing] = useState(false);
  const sizeGuide = product.size_guide;

  useEffect(() => {
    setMounted(true);
  }, []);

  const showMissingHighlight = highlightMissing && !selectedVariant;

  const handlePromptMissingVariant = () => {
    setHighlightMissing(true);
    const el = document.querySelector<HTMLElement>('[data-missing-variant="true"]');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => setHighlightMissing(false), 1800);
  };

  return (
    <div className="flex flex-col justify-between space-y-6">
      <div className="space-y-4">
        <div className="space-y-1.5 sm:space-y-2">
          {product.category && (
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
              {product.category.name}
            </span>
          )}
          <h1
            style={{ textWrap: 'wrap' }}
            className="product-title-clean w-full text-[18px] sm:text-[21px] md:text-2xl font-semibold tracking-[-0.015em] text-gray-900 dark:text-white leading-[1.32] break-words"
          >
            {product.name}
          </h1>

          {/* Ratings and Reviews count */}
          {mounted && (displayCount > 0 || displayRating > 0) && (
            <div className="flex items-center gap-1.5 pt-0.5">
              <div className="flex items-center text-amber-400">
                {[...Array(5)].map((_, i) => {
                  const starVal = i + 1;
                  if (displayRating >= starVal) {
                    return <span key={i} className="text-base">★</span>;
                  } else if (displayRating >= starVal - 0.5) {
                    return <span key={i} className="text-base">★</span>;
                  } else {
                    return <span key={i} className="text-gray-200 dark:text-gray-700 text-base">★</span>;
                  }
                })}
              </div>
              <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                {displayCount} reviews
              </span>
            </div>
          )}
        </div>

        {/* Pricing & Flash Sale Countdown Timer */}
        <ProductDetailPriceTimer
          settings={settings}
          selectedVariant={selectedVariant}
          unitPrice={unitPrice}
          minPrice={minPrice}
          maxPrice={maxPrice}
          hasPriceRange={hasPriceRange}
          productComparePrice={product.compare_price}
          mounted={mounted}
          timeLeft={timeLeft}
          isPreorder={product.is_preorder}
          preorderEndDate={product.preorder_end_date}
          preorderDispatchDate={product.preorder_dispatch_date}
        />

        {/* Short Description */}
        {settings.product_detail_show_short_description !== false && product.short_description && (
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
            {product.short_description}
          </p>
        )}

        {/* Live views trust element */}
        {mounted && settings.enable_fake_views && (
          <div className="flex items-center gap-2 bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-gray-800/80 rounded-xl px-4 py-2.5 text-xs text-gray-700 dark:text-gray-300 w-fit">
            <Eye className="h-4 w-4 text-[#e94560]" />
            <span>
              <strong className="font-extrabold text-[#e94560]">{viewerCount}</strong> people are viewing this right now
            </span>
          </div>
        )}

        {/* Stock status — ALWAYS visible when Sold Out */}
        {!product.is_service && (
          <div className="text-xs font-semibold">
            {stockAvailable > 0 ? (
              settings.show_stock ? (
                <span className="text-[#10b981]">In Stock ({stockAvailable} left)</span>
              ) : null
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 font-bold border border-red-200 dark:border-red-900/40">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-ping" />
                Sold Out / Out of Stock
              </span>
            )}
          </div>
        )}

        {/* Stock Urgency Banner */}
        {!product.is_service && isFeatureEnabled(settings, 'stock_urgency') && stockAvailable > 0 && stockAvailable <= 5 && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-[#e94560] bg-rose-50 dark:bg-rose-950/20 px-3 py-1.5 rounded-lg font-bold w-fit animate-pulse border border-rose-100 dark:border-rose-900/30">
            <span>🔥 Hurry! Only {stockAvailable} left in stock!</span>
          </div>
        )}

        {/* Variant Selector */}
        {product.has_variants && product.variants.length > 0 && (
          <div className="border-t border-gray-100 dark:border-gray-800 pt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Options</span>
              {isFeatureEnabled(settings, 'size_guide') && sizeGuide && (
                <button
                  type="button"
                  onClick={onOpenSizeGuide}
                  className="text-xs font-bold text-[#e94560] hover:underline cursor-pointer flex items-center gap-1"
                >
                  📏 Size Guide
                </button>
              )}
            </div>
            <VariantSelector
              variants={product.variants}
              selectedVariant={selectedVariant}
              onChangeSelectedVariant={onVariantChange}
              enableSwatches={product.enable_swatches}
              settings={settings}
              variationOrder={product.variation_order}
              onPreviewImage={onPreviewImage}
              highlightMissing={showMissingHighlight}
              onMissingAxesChange={setMissingAxes}
            />
          </div>
        )}

        {/* Modifiers List */}
        {product.modifiers && product.modifiers.filter(m => m.active).length > 0 && (
          <div className="border-t border-gray-100 dark:border-gray-800 pt-4 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Add-ons / Customizations</span>
            <div className="space-y-2">
              {product.modifiers.filter(m => m.active).map(mod => {
                const isSelected = selectedModifiers.some(m => m.id === mod.id);
                return (
                  <button
                    key={mod.id}
                    onClick={() => onModifierToggle(mod)}
                    className={`flex w-full items-center justify-between p-3.5 border rounded-xl transition-all cursor-pointer ${isSelected
                      ? 'border-[#1a1a2e] bg-[#1a1a2e]/5 dark:border-[#e94560] dark:bg-[#e94560]/10'
                      : 'border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-white/5 bg-white dark:bg-[#16162a]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div className={`flex h-5 w-5 items-center justify-center rounded border transition-all ${isSelected ? 'bg-[#1a1a2e] border-[#1a1a2e] text-white dark:bg-[#e94560] dark:border-[#e94560]' : 'border-gray-300 dark:border-gray-700 bg-white dark:bg-transparent'}`}>
                        {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                      </div>
                      <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">{mod.name}</span>
                    </div>
                    <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                      +{formatPrice(mod.price, settings.currency_symbol)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Ask a Question & Share Link Row */}
        {mounted && (
          <div className="flex items-center gap-6 border-t border-gray-100 dark:border-gray-800 pt-4 text-xs font-bold uppercase tracking-wider text-gray-500">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 hover:text-[var(--color-primary,#C2185B)] transition-colors cursor-pointer"
            >
              <HelpCircle className="h-4.5 w-4.5" />
              <span>Ask a question</span>
            </a>

            <button
              onClick={onOpenShareModal}
              className="flex items-center gap-1.5 hover:text-[var(--color-primary,#C2185B)] transition-colors cursor-pointer"
            >
              <Share2 className="h-4.5 w-4.5" />
              <span>Share</span>
            </button>

            {isFeatureEnabled(settings, 'size_guide') && sizeGuide && (
              <button
                type="button"
                onClick={onOpenSizeGuide}
                className="flex items-center gap-1.5 hover:text-[var(--color-primary,#C2185B)] transition-colors cursor-pointer"
              >
                <Ruler className="h-4.5 w-4.5" />
                <span>Size Guide</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Action Row */}
      {(() => {
        const cartItems = useCartStore.getState().items;
        const cartItemId = `${product.id}-${selectedVariant?.id ?? 'base'}-${selectedModifiers.map(m => m.id).join('-')}`;
        const inCartQty = cartItems.find(i => i.id === cartItemId)?.quantity || 0;
        const isExempt = Boolean(product.is_service || product.is_preorder);
        const remainingStock = isExempt ? 999 : Math.max(0, stockAvailable - inCartQty);
        const isMaxInCart = !isExempt && stockAvailable > 0 && inCartQty >= stockAvailable;

        return (
          <div className="border-t border-gray-100 dark:border-gray-800 pt-4 space-y-4">
            {/* Quantity Selector */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-gray-700 dark:text-gray-300">Quantity</span>
              <div className="flex items-center border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden bg-white dark:bg-[#16162a]">
                <button
                  type="button"
                  onClick={() => setQuantity(q => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="p-2.5 text-gray-700 dark:text-gray-300 hover:text-gray-950 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 active:bg-gray-200 dark:active:bg-white/15 disabled:opacity-30 cursor-pointer transition-colors"
                  disabled={quantity <= 1}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="px-4 text-sm font-bold text-gray-900 dark:text-white w-12 text-center select-none">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity(q => q + 1)}
                  aria-label="Increase quantity"
                  className="p-2.5 text-gray-700 dark:text-gray-300 hover:text-gray-950 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 active:bg-gray-200 dark:active:bg-white/15 disabled:opacity-30 cursor-pointer transition-colors"
                  disabled={!isExempt && (quantity >= remainingStock || stockAvailable <= 0)}
                  title={!isExempt && quantity >= remainingStock ? `Only ${stockAvailable} available in stock` : undefined}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Add to Cart & Wishlist buttons */}
            <div className="flex gap-3">
              <div className="flex-1 min-w-0">
                {Boolean(product.has_variants && product.variants?.length && !selectedVariant) ? (
                  <button
                    type="button"
                    onClick={handlePromptMissingVariant}
                    style={{
                      backgroundColor: 'var(--btn-primary-bg, #e94560)',
                      color: 'var(--btn-primary-text, #ffffff)',
                      borderRadius: 'var(--border-radius-btn, 12px)',
                    }}
                    className="w-full py-3.5 px-5 font-bold text-sm flex items-center justify-center gap-2 opacity-85 hover:opacity-100 active:scale-[0.98] transition-all cursor-pointer shadow-sm"
                  >
                    <span>
                      {missingAxes.length > 0 ? `Select ${missingAxes.join(' & ')}` : 'Select an Option'}
                    </span>
                  </button>
                ) : (
                  <AddToCartButton
                    animation={settings.add_to_cart_animation || 'none'}
                    isOutOfStock={product.is_preorder ? false : stockAvailable <= 0}
                    disabled={!isExempt && (stockAvailable <= 0 || isMaxInCart)}
                    isFaded={false}
                    label={isMaxInCart
                      ? `Max in Cart (${stockAvailable})`
                      : (product.is_preorder ? 'Pre-Book Now' : 'Add to Cart')}
                    addedLabel={product.is_preorder ? 'Pre-Booked!' : 'Added to Cart'}
                    onAddToCart={onAddToCart}
                    className="py-3.5"
                  />
                )}
              </div>

          {mounted && (
            <button
              onClick={onToggleWishlist}
              style={{ borderRadius: 'var(--border-radius-btn, 12px)' }}
              className={`p-3.5 border transition-all duration-200 active:scale-95 cursor-pointer ${isWishlisted
                ? 'border-red-200 bg-red-50 text-red-500 dark:border-red-900/35 dark:bg-red-500/10'
                : 'border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-white/5 text-gray-500 dark:text-gray-400'
              }`}
              aria-label="Toggle Wishlist"
            >
              <Heart className={`h-5 w-5 ${isWishlisted ? 'fill-current text-red-500' : ''}`} />
            </button>
          )}
        </div>

        {/* Instant WhatsApp Order CTA - Smart, compact & beautifully aligned */}
        {settings.enable_product_quick_whatsapp !== false && settings.whatsapp_number && (
          <div className="flex justify-center pt-0.5">
            {stockAvailable <= 0 && !product.is_preorder ? (
              <div className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-full border border-gray-200 bg-gray-100 text-gray-400 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-500 text-xs font-bold select-none cursor-not-allowed">
                <span>Out of Stock</span>
              </div>
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-full border border-emerald-500/30 bg-emerald-50/70 hover:bg-[#25D366] text-[#0f6b32] hover:text-white dark:bg-emerald-950/30 dark:border-emerald-700/40 dark:text-emerald-300 dark:hover:bg-[#25D366] dark:hover:text-white text-xs font-bold transition-all duration-200 shadow-2xs hover:shadow-sm active:scale-95 group cursor-pointer"
              >
                <WhatsAppIcon className="h-4 w-4 fill-[#25D366] group-hover:fill-white transition-colors" />
                <span>{product.is_preorder ? 'Pre-Book via WhatsApp' : 'Order via WhatsApp'}</span>
              </a>
            )}
          </div>
        )}
      </div>
    );
  })()}

      {/* Trust Badges Panel & Safe Checkout */}
      <ProductDetailTrustBadges settings={settings} mounted={mounted} />
    </div>
  );
}
