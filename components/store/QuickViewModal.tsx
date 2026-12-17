'use client';

import React, { useState, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useEmblaGallery } from '@/components/store/product-card/hooks/useEmblaGallery';
import { Modal } from '@/components/common/Modal';
import {
  Plus,
  Minus,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from '@/components/common/Icons';
import { Product, ProductVariant, StoreSettings } from '@/lib/types';
import { useCartStore } from '@/lib/store/cartStore';
import { getSharedAspectClass } from '@/lib/utils/styles';
import { formatPrice } from '@/lib/utils/whatsapp';
import { toast } from 'sonner';
import VariantSelector from './VariantSelector';
import { flyToCart } from '@/lib/utils/flyAnimation';
import { getOptimizedImageUrl, getPresetImageUrl } from '@/lib/utils/imageUrl';
import { ProductCardBadges } from './product-card/ProductCardBadges';
import { AddToCartButton } from '@/components/store/AddToCartButton';

interface QuickViewModalProps {
  product: Product;
  settings: StoreSettings;
  onClose: () => void;
}

export default function QuickViewModal({ product, settings, onClose }: QuickViewModalProps) {
  const addItem = useCartStore(state => state.addItem);

  // Internal open state so the shared Modal can play its exit animation BEFORE
  // the parent unmounts us. `requestClose` flips open→false, then calls the
  // parent's onClose after the exit finishes (keeps motion smooth everywhere).
  const [open, setOpen] = useState(true);
  const requestClose = useCallback(() => {
    setOpen(false);
    setTimeout(onClose, 180);
  }, [onClose]);

  const images = React.useMemo(() => {
    return product.images.length > 0
      ? [...product.images].sort((a, b) => a.sort_order - b.sort_order)
      : [{
          id: 'dummy', product_id: product.id,
          url: "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' fill='%23f3f4f6'/%3E%3C/svg%3E",
          alt: product.name, sort_order: 0, is_primary: true, created_at: ''
        }];
  }, [product.images, product.id, product.name]);

  const initialActiveIdx = React.useRef(
    Math.max(0, images.findIndex(img => img.is_primary))
  );

  const [activeIdx, setActiveIdx] = useState(initialActiveIdx.current);

  // Embla carousel (shared wiring: swipe ⇄ activeIdx)
  const { emblaRef, emblaApi } = useEmblaGallery(activeIdx, setActiveIdx, {
    loop: images.length > 2,
    startIndex: initialActiveIdx.current,
  });

  const activeVariants = product.variants.filter(v => v.active);

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);
  const fallbackPlaceholder = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' fill='%23f3f4f6'/%3E%3C/svg%3E";

  // ── Image sync on variant change ─────────────────────────────────────────
  const applyVariant = useCallback((v?: ProductVariant) => {
    if (!v) return;
    setSelectedVariant(v);
    if (v.image_url) {
      const idx = images.findIndex(img => img.url === v.image_url);
      if (idx !== -1) emblaApi?.scrollTo(idx);
    }
  }, [images, emblaApi]);

  // ── Derived values ────────────────────────────────────────────────────────
  const activePrices = activeVariants.map(v => v.price).filter((p): p is number => typeof p === 'number' && p > 0);
  const minPrice = activePrices.length > 0 ? Math.min(...activePrices) : product.price;
  const maxPrice = activePrices.length > 0 ? Math.max(...activePrices) : product.price;
  const hasPriceRange = minPrice !== maxPrice;

  const stockAvailable = product.is_service
    ? 999
    : (selectedVariant ? selectedVariant.stock : product.stock);

  const basePrice    = selectedVariant?.price        ?? product.price;
  const comparePrice = selectedVariant?.compare_price ?? product.compare_price;

  // ── Cart ──────────────────────────────────────────────────────────────────
  const handleAddToCart = (e: React.MouseEvent) => {
    if (product.has_variants && activeVariants.length > 0 && !selectedVariant) {
      toast.error('Please select an option first');
      return;
    }

    const isExempt = Boolean(product.is_service || product.is_preorder);
    const cartItemId = `${product.id}-${selectedVariant?.id ?? 'base'}`;
    const cartItems = useCartStore.getState().items;
    const inCartQty = cartItems.find(i => i.id.startsWith(cartItemId))?.quantity || 0;

    if (!isExempt) {
      if (stockAvailable <= 0) {
        toast.error('This item is currently out of stock');
        return;
      }
      if (inCartQty >= stockAvailable) {
        toast.error(`Already added maximum available stock (${stockAvailable}) to your cart`);
        return;
      }
      if (inCartQty + quantity > stockAvailable) {
        const canAdd = Math.max(0, stockAvailable - inCartQty);
        toast.error(`Only ${canAdd} more can be added (Stock: ${stockAvailable})`);
        return;
      }
    }

    // Trigger fly animation and defer addItem to bucket bounce
    const imageUrl = selectedVariant?.image_url || product.images?.find(img => img.is_primary)?.url || product.images?.[0]?.url;
    flyToCart(e.currentTarget as HTMLElement, imageUrl, product.id, settings?.enable_fly_to_cart !== false, () => {
      const added = addItem(product, selectedVariant, [], quantity);
      if (added !== false) {
        toast.success(`${product.name} added to cart!`);
      } else {
        toast.error(`Maximum available stock (${stockAvailable}) reached in cart`);
      }
    });

    // Close modal after animation completes its journey so the customer sees the item sail into the cart
    const anim = settings?.add_to_cart_animation || 'none';
    const isAnimated = anim !== 'none' && anim !== 'default';
    setTimeout(() => {
      requestClose();
    }, isAnimated ? 1200 : 700);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Modal
      open={open}
      onClose={requestClose}
      variant="sheet"
      size="lg"
      showClose
      ariaLabel={`Quick view: ${product.name}`}
      zIndexClassName="z-[1000]"
      fitHeight={false}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2">

            {/* ── Image Gallery ─────────────────────────────────────────── */}
            <div className="relative bg-gray-50 dark:bg-black/20">
              <ProductCardBadges
                product={product}
                currentPrice={basePrice}
                currentComparePrice={comparePrice}
              />
              <div className={`relative w-full overflow-hidden ${getSharedAspectClass(settings?.image_aspect_ratio)}`}>
                <div className="absolute inset-0 overflow-hidden touch-pan-y" ref={emblaRef}>
                  <div className="flex h-full w-full">
                    {images.map((img, i) => (
                      <div key={img.id || i} className="relative flex-[0_0_100%] min-w-0 w-full h-full select-none overflow-hidden">
                      <Image
                        src={getPresetImageUrl(img.url, 'card')}
                        alt={img.alt || product.name}
                        fill
                        unoptimized
                        sizes="(max-width: 640px) 100vw, 50vw"
                        className="z-[1] object-cover"
                        priority={i === 0}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.dataset.fbApplied !== '1' && img.url) {
                            target.dataset.fbApplied = '1';
                            target.src = img.url;
                          }
                        }}
                      />
                    </div>
                  ))}
                </div>
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => emblaApi?.scrollPrev()}
                      className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-white/90 dark:bg-black/60 shadow text-gray-700 dark:text-white hover:bg-white dark:hover:bg-black transition-all cursor-pointer"
                      aria-label="Previous image"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => emblaApi?.scrollNext()}
                      className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 flex items-center justify-center rounded-full bg-white/90 dark:bg-black/60 shadow text-gray-700 dark:text-white hover:bg-white dark:hover:bg-black transition-all cursor-pointer"
                      aria-label="Next image"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
                {images.length > 1 && (
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
                    {images.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => emblaApi?.scrollTo(i)}
                        className={`w-1.5 h-1.5 rounded-full transition-all cursor-pointer ${i === activeIdx ? 'bg-white scale-125 shadow' : 'bg-white/50'}`}
                      />
                    ))}
                  </div>
                )}
                </div>
              </div>

              {/* Thumbnails */}
              {images.length > 1 && (
                <div className="flex gap-2 p-3 overflow-x-auto scrollbar-none">
                  {images.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => emblaApi?.scrollTo(i)}
                      className={`relative w-12 flex-shrink-0 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${getSharedAspectClass(settings?.image_aspect_ratio)} ${
                        i === activeIdx ? 'border-[#e94560]' : 'border-transparent hover:border-gray-400'
                      }`}
                    >
                      <Image
                        src={getPresetImageUrl(img.url, 'admin_thumb')}
                        alt={img.alt || `${product.name} thumbnail ${i + 1}`}
                        fill
                        unoptimized
                        sizes="48px"
                        className="object-cover"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.dataset.fbApplied !== '1' && img.url) {
                            target.dataset.fbApplied = '1';
                            target.src = img.url;
                          }
                        }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* ── Product Info ───────────────────────────────────────────── */}
            <div className="p-5 flex flex-col gap-4">
              {/* Name */}
              <div className="space-y-1">
                {product.category && (
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-400 block">
                    {product.category.name}
                  </span>
                )}
                <Link
                  href={`/product/${product.slug}`}
                  onClick={requestClose}
                  className="block hover:text-[#e94560] transition-colors cursor-pointer"
                >
                  <h2 className="text-lg sm:text-xl md:text-2xl font-heading font-medium text-gray-900 dark:text-white leading-snug tracking-tight break-words [text-wrap:balance]">
                    {product.name}
                  </h2>
                </Link>
              </div>

              {/* Price */}
              <div className="flex flex-col gap-1">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="product-price text-xl font-extrabold text-[#1a1a2e] dark:text-white">
                    {hasPriceRange ? (
 `${formatPrice(minPrice, settings.currency_symbol)} – ${formatPrice(maxPrice, settings.currency_symbol)}`
                    ) : (
                      formatPrice(basePrice, settings.currency_symbol)
                    )}
                  </span>
                  {!hasPriceRange && comparePrice && comparePrice > basePrice && (
                    <div className="flex items-center gap-1.5">
                      <span
                        className="text-sm text-gray-400 line-through decoration-red-500 decoration-[1.5px] font-semibold font-body"
                        style={{
                          textDecoration: 'line-through',
                          textDecorationColor: '#ef4444',
                          WebkitTextDecorationColor: '#ef4444',
                          textDecorationThickness: '1.5px',
                          color: '#9ca3af',
                        }}
                      >
                        {formatPrice(comparePrice, settings.currency_symbol)}
                      </span>
                    </div>
                  )}
                </div>
                {hasPriceRange && selectedVariant && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--color-primary)]/5 dark:bg-white/5 border border-gray-200 dark:border-gray-800 text-xs font-semibold mt-1 w-fit">
                    <span className="text-gray-500 dark:text-gray-400">Selected option:</span>
                    <span className="product-price text-sm font-black text-gray-900 dark:text-white leading-none">
                      {formatPrice(basePrice, settings.currency_symbol)}
                    </span>
                    {comparePrice && comparePrice > basePrice && (
                      <span className="inline-flex items-center gap-1 ml-1">
                        <span
                          className="text-[10px] text-gray-400 line-through decoration-red-500 decoration-[1.5px] font-semibold font-body"
                          style={{
                            textDecoration: 'line-through',
                            textDecorationColor: '#ef4444',
                            WebkitTextDecorationColor: '#ef4444',
                            textDecorationThickness: '1.5px',
                            color: '#9ca3af',
                          }}
                        >
                          {formatPrice(comparePrice, settings.currency_symbol)}
                        </span>
                        <span className="rounded bg-[#10b981] px-1 py-0.5 text-[8px] font-black text-white leading-none">
                          -{Math.round(((comparePrice - basePrice) / comparePrice) * 100)}%
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Short description */}
              {settings?.product_detail_show_short_description !== false && product.short_description && (
                <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                  {product.short_description}
                </p>
              )}

              {/* ── Variant selectors ──────────────────────────────────── */}
              {product.has_variants && activeVariants.length > 0 && (
                <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
                  <VariantSelector
                    variants={product.variants}
                    selectedVariant={selectedVariant}
                    onChangeSelectedVariant={applyVariant}
                    enableSwatches={product.enable_swatches}
                    settings={settings}
                    variationOrder={product.variation_order}
                  />
                </div>
              )}

              {/* Stock */}
              {!product.is_service && settings.show_stock && (
                <div className="text-xs font-semibold">
                  {stockAvailable > 0
                    ? <span className="text-[#10b981]">In Stock ({stockAvailable} left)</span>
                    : <span className="text-red-500">Out of Stock</span>
                  }
                </div>
              )}

              {/* Qty + Add to Cart — sticky to bottom so it stays reachable while scrolling.
                  Solid bg (no) per RULE M10b. */}
              <div className="sticky bottom-0 -mx-5 px-5 py-3 mt-auto bg-white dark:bg-[#16162a] border-t border-gray-100 dark:border-gray-800 flex gap-3 items-center">
                <div className="flex items-center border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden bg-white dark:bg-[#16162a]">
                  <button
                    type="button"
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    aria-label="Decrease quantity"
                    className="p-2.5 text-gray-700 dark:text-gray-300 hover:text-gray-950 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 active:bg-gray-200 dark:active:bg-white/15 disabled:opacity-30 cursor-pointer transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-3 text-sm font-bold text-gray-900 dark:text-white w-8 text-center select-none">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(q => q + 1)}
                    disabled={quantity >= stockAvailable}
                    aria-label="Increase quantity"
                    className="p-2.5 text-gray-700 dark:text-gray-300 hover:text-gray-950 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 active:bg-gray-200 dark:active:bg-white/15 disabled:opacity-30 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-w-0">
                  <AddToCartButton
                    animation={settings?.add_to_cart_animation || 'none'}
                    isOutOfStock={stockAvailable <= 0}
                    disabled={stockAvailable <= 0 || Boolean(product.has_variants && activeVariants.length > 0 && !selectedVariant)}
                    isFaded={Boolean(product.has_variants && activeVariants.length > 0 && !selectedVariant)}
                    label={Boolean(product.has_variants && activeVariants.length > 0 && !selectedVariant) ? 'Select an Option' : 'Add to Cart'}
                    onAddToCart={handleAddToCart}
                    className="py-2.5 text-sm"
                  />
                </div>
              </div>

              {/* Full details link */}
              <Link
                href={`/product/${product.slug}`}
                onClick={requestClose}
                className="flex items-center justify-center gap-1.5 text-xs font-bold text-gray-400 hover:text-[#e94560] dark:hover:text-[#e94560] transition-colors py-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View Full Details
              </Link>
            </div>
          </div>
    </Modal>
  );
}
