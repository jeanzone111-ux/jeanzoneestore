'use client';

import React, { useState, useEffect, useRef } from 'react';
import ResilientImage from '@/components/common/ResilientImage';
import { ChevronLeft, ChevronRight, ZoomIn, X } from '@/components/common/Icons';
import { StoreSettings, Product, ProductVariant } from '@/lib/types';
import { getSharedAspectClass } from '@/lib/utils/styles';
import { getPresetImageUrl } from '@/lib/utils/imageUrl';
import { useEmblaGallery } from '@/components/store/product-card/hooks/useEmblaGallery';
import { ProductCardBadges } from '@/components/store/product-card/ProductCardBadges';
import { ImageLoadingPlaceholder } from '@/components/common/ImageLoadingPlaceholder';

import { ProductLightboxModal } from './gallery/ProductLightboxModal';

interface ImageItem {
  id: string;
  product_id: string;
  url: string;
  alt?: string;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
}

interface ProductDetailGalleryProps {
  product: Product;
  settings: StoreSettings;
  images: ImageItem[];
  activeImage: string;
  activeImageIndex: number;
  setActiveImageIndex: React.Dispatch<React.SetStateAction<number>>;
  selectedVariant?: ProductVariant;
  stockAvailable: number;
}

export default function ProductDetailGallery({
  product,
  settings,
  images,
  activeImage,
  activeImageIndex,
  setActiveImageIndex,
  selectedVariant,
  stockAvailable,
}: ProductDetailGalleryProps) {
  const [mounted, setMounted] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [loadedSlides, setLoadedSlides] = useState<Record<number, boolean>>({});
  const imgContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    // Safety: mark slide 0 loaded immediately so priority / cached images are never blocked
    setLoadedSlides(prev => ({ ...prev, 0: true }));
  }, []);

  // Embla carousel (shared wiring: swipe ⇄ activeImageIndex, loop only when > 2 slides exist)
  const { emblaRef, emblaApi } = useEmblaGallery(activeImageIndex, setActiveImageIndex, {
    loop: images.length > 2,
  });

  return (
    <div className="space-y-3">
      {/* Main image with arrows + hover zoom */}
      <div
        ref={imgContainerRef}
        className={`relative w-full overflow-hidden rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-transparent group ${getSharedAspectClass(settings.image_aspect_ratio)}`}
      >
        {/* Embla Viewport — absolute inset-0 anchors to the aspect-ratio parent */}
        <div className="absolute inset-0 overflow-hidden w-full h-full md:cursor-zoom-in touch-pan-y" ref={emblaRef} onClick={() => setLightboxOpen(true)}>
          <div className="flex h-full w-full">
            {images.map((img, i) => (
              <div
                key={img.id || i}
                className="relative flex-[0_0_100%] min-w-0 w-full h-full select-none overflow-hidden"
                onMouseMove={(e) => {
                  if (typeof window !== 'undefined' && (window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches)) {
                    return;
                  }
                  if ((e.target as HTMLElement).closest('button')) return;
                  if (!imgContainerRef.current) return;
                  const rect = imgContainerRef.current.getBoundingClientRect();
                  const x = ((e.clientX - rect.left) / rect.width) * 100;
                  const y = ((e.clientY - rect.top) / rect.height) * 100;
                  setZoomPos({ x, y });
                  setIsZoomed(true);
                }}
                onMouseLeave={() => setIsZoomed(false)}
              >
                <ImageLoadingPlaceholder
                  style={settings?.image_loading_style}
                  logoUrl={settings?.logo_url}
                  storeName={settings?.store_name}
                  isLoaded={Boolean(loadedSlides[i])}
                />
                <ResilientImage
                  src={getPresetImageUrl(img.url, 'zoom')}
                  fallbackSrc={img.url}
                  alt={img.alt || product.name}
                  fill
                  unoptimized
                  sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 600px"
                  className={`z-[1] object-contain p-2 sm:p-4 transition-transform duration-200 ease-out ${isZoomed && i === activeImageIndex ? 'scale-[1.75]' : 'scale-100'}`}
                  style={isZoomed && i === activeImageIndex ? { transformOrigin: `${zoomPos.x}% ${zoomPos.y}%` } : {}}
                  priority={i === 0}
                  draggable={false}
                  onLoad={() => setLoadedSlides(prev => ({ ...prev, [i]: true }))}
                  onError={() => setLoadedSlides(prev => ({ ...prev, [i]: true }))}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Zoom icon hint */}
        <div className="absolute top-3 right-3 bg-white/80 dark:bg-black/50 rounded-lg p-1.5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
          <ZoomIn className="w-4 h-4 text-gray-700 dark:text-gray-300" />
        </div>

        {/* Badges — Single Source of Truth */}
        <ProductCardBadges
          product={product}
          currentPrice={selectedVariant?.price ?? product.price}
          currentComparePrice={selectedVariant?.compare_price ?? product.compare_price}
          stock={stockAvailable}
        />

        {/* Prev Arrow */}
        {images.length > 1 && (
          <button
            type="button"
            onMouseEnter={() => setIsZoomed(false)}
            onMouseMove={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); emblaApi?.scrollPrev(); }}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-white/90 dark:bg-black/60 shadow-md text-gray-800 dark:text-white opacity-100 md:opacity-0 md:group-hover:opacity-100 hover:bg-white dark:hover:bg-black transition-all cursor-pointer"
            aria-label="Previous image"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Next Arrow */}
        {images.length > 1 && (
          <button
            type="button"
            onMouseEnter={() => setIsZoomed(false)}
            onMouseMove={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); emblaApi?.scrollNext(); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-white/90 dark:bg-black/60 shadow-md text-gray-800 dark:text-white opacity-100 md:opacity-0 md:group-hover:opacity-100 hover:bg-white dark:hover:bg-black transition-all cursor-pointer"
            aria-label="Next image"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {/* Dot indicators */}
        {images.length > 1 && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
            {images.map((_, i) => (
              <button
                key={i}
                type="button"
                onMouseMove={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); emblaApi?.scrollTo(i); }}
                className={`w-1.5 h-1.5 rounded-full transition-all cursor-pointer ${i === activeImageIndex ? 'bg-white scale-125 shadow' : 'bg-white/50'}`}
              />
            ))}
          </div>
        )}

        {/* Mobile image counter pill */}
        {images.length > 1 && (
          <div className="absolute bottom-2.5 right-2.5 z-10 px-2 py-0.5 rounded-full bg-black/60 text-[10px] font-bold text-white tracking-widest pointer-events-none md:hidden select-none">
            {activeImageIndex + 1} / {images.length}
          </div>
        )}
      </div>

      {/* Thumbnails */}
      {images.length > 1 && (
        <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none">
          {images.map((img, i) => (
            <button
              key={i}
              onClick={() => emblaApi?.scrollTo(i)}
              style={i === activeImageIndex ? { borderColor: 'var(--color-primary, #C2185B)' } : undefined}
              className={`relative w-16 flex-shrink-0 overflow-hidden rounded-lg border transition-all cursor-pointer ${getSharedAspectClass(settings.image_aspect_ratio)} ${i === activeImageIndex
                ? 'ring-2 ring-[var(--color-primary,#C2185B)]/20'
                : 'border-gray-200 dark:border-gray-800 hover:border-gray-400'
              }`}
            >
              <ResilientImage
                src={getPresetImageUrl(img.url, 'admin_thumb')}
                fallbackSrc={img.url}
                alt={img.alt || `${product.name} thumbnail ${i + 1}`}
                fill
                unoptimized
                sizes="64px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      <ProductLightboxModal
        mounted={mounted}
        lightboxOpen={lightboxOpen}
        setLightboxOpen={setLightboxOpen}
        images={images}
        activeImageIndex={activeImageIndex}
        setActiveImageIndex={setActiveImageIndex}
        activeImage={activeImage}
        productName={product.name}
      />
    </div>
  );
}
