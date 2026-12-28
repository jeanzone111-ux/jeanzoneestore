'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Product, StoreSettings, ProductVariant, ProductModifier } from '@/lib/types';
import { getProductsByIdsClient } from '@/lib/services/products-client';
import { trackEvent } from '@/lib/trackEvent';
import {
  getProductDetailSnapshot,
  saveProductDetailSnapshot,
} from '@/lib/navigation/navigationMemory';

interface UseProductDetailStateProps {
  product: Product;
  settings: StoreSettings;
}

export function useProductDetailState({ product, settings }: UseProductDetailStateProps) {
  const images = useMemo(() => {
    const list = Array.isArray(product.images) ? product.images : [];
    return list.length > 0
      ? [...list].sort((a, b) => a.sort_order - b.sort_order)
      : [{ id: 'dummy', product_id: product.id, url: "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' fill='%23f3f4f6'/%3E%3C/svg%3E", alt: product.name, sort_order: 0, is_primary: true, created_at: '' }];
  }, [product.images, product.id, product.name]);

  const initialSnapshot = useMemo(() => {
    return getProductDetailSnapshot(product.id);
  }, [product.id]);

  const initialVariant = useMemo(() => {
    if (!initialSnapshot?.variantId || !product.variants?.length) return undefined;
    return product.variants.find(v => v.id === initialSnapshot.variantId && v.active);
  }, [initialSnapshot, product.variants]);

  const [activeImageIndex, setActiveImageIndex] = useState(() => {
    if (typeof initialSnapshot?.activeImageIndex === 'number' && initialSnapshot.activeImageIndex >= 0 && initialSnapshot.activeImageIndex < images.length) {
      return initialSnapshot.activeImageIndex;
    }
    const primaryIdx = images.findIndex(img => img.url === (images.find(i => i.is_primary)?.url || images?.[0]?.url));
    return Math.max(0, primaryIdx);
  });

  const [activeImage, setActiveImage] = useState(() => {
    if (initialSnapshot?.activeImageUrl) return initialSnapshot.activeImageUrl;
    return images[activeImageIndex]?.url || images[0]?.url;
  });

  const [variants, setVariants] = useState<ProductVariant[]>(() => product.variants || []);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(initialVariant);
  const [selectedModifiers, setSelectedModifiers] = useState<ProductModifier[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [activeDetailTab, setActiveDetailTab] = useState<'description' | 'faq' | 'returns'>('description');
  const [isDescExpanded, setIsDescExpanded] = useState(false);

  useEffect(() => {
    setVariants(product.variants || []);
  }, [product.variants]);

  // Real-time stock sync on mount via server proxy (never calls supabase.co directly from browser)
  useEffect(() => {
    let cancelled = false;
    async function syncRealtimeStock() {
      if (!product.id || !product.has_variants) return;
      try {
        const res = await fetch(`/api/products/${encodeURIComponent(product.id)}/stock`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json() as { variants?: Array<{ id: string; stock: number }> };
        const liveVars = json.variants;
        if (!cancelled && liveVars && liveVars.length > 0) {
          const liveStockMap = new Map(liveVars.map(v => [v.id, v.stock]));
          setVariants(prev => prev.map(v => {
            const freshStock = liveStockMap.get(v.id);
            return freshStock !== undefined ? { ...v, stock: freshStock } : v;
          }));
          setSelectedVariant(prev => {
            if (!prev) return prev;
            const freshStock = liveStockMap.get(prev.id);
            return freshStock !== undefined && freshStock !== prev.stock
              ? { ...prev, stock: freshStock }
              : prev;
          });
        }
      } catch {}
    }
    syncRealtimeStock();
    return () => { cancelled = true; };
  }, [product.id, product.has_variants]);

  const handleVariantChange = useCallback((v?: ProductVariant) => {
    setSelectedVariant(v);
    if (v?.image_url) {
      const idx = images.findIndex(img => img.url === v.image_url);
      if (idx !== -1) {
        setActiveImageIndex(idx);
      } else {
        setActiveImage(v.image_url);
      }
    }
  }, [images]);

  const [mounted, setMounted] = useState(false);
  const [viewerCount, setViewerCount] = useState(23);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [productUrl, setProductUrl] = useState('');

  const [timeLeft, setTimeLeft] = useState({ hours: 0, minutes: 0, seconds: 0, expired: true, isIncoming: false, isInfinite: false });

  const [bundleProducts, setBundleProducts] = useState<Product[]>([]);
  const [selectedBundleIds, setSelectedBundleIds] = useState<string[]>([]);
  const [bundleVariantSelections, setBundleVariantSelections] = useState<Record<string, string>>({});

  const [showSizeGuide, setShowSizeGuide] = useState(false);

  useEffect(() => {
    setMounted(true);
    const min = settings.min_views ?? 10;
    const max = settings.max_views ?? 50;
    setViewerCount(Math.floor(Math.random() * (max - min + 1)) + min);
    setProductUrl(window.location.href);

    if (!product.has_variants || !product.variants || product.variants.filter(v => v.active).length === 0) {
      trackEvent('ViewContent', {
        content_ids: [product.id],
        content_name: product.name,
        content_type: 'product',
        value: product.price,
        currency: settings.currency || 'PKR'
      });
    }

    try {
      let storage: Storage;
      try {
        localStorage.setItem('_rv_test', '1');
        localStorage.removeItem('_rv_test');
        storage = localStorage;
      } catch {
        storage = sessionStorage;
      }
      const recentStr = storage.getItem('recently-viewed') || '[]';
      const recent: string[] = JSON.parse(recentStr);
      const filtered = recent.filter(id => id !== product.id);
      const updated = [product.id, ...filtered].slice(0, 10);
      storage.setItem('recently-viewed', JSON.stringify(updated));
      try { sessionStorage.setItem('recently-viewed', JSON.stringify(updated)); } catch { /* ignore */ }
      window.dispatchEvent(new Event('recently-viewed-updated'));
    } catch (err) {
      console.error('Failed to update recently viewed:', err);
    }

    const loadBundleData = async () => {
      try {
        if (product.frequently_bought_together_ids && product.frequently_bought_together_ids.length > 0) {
          const ids = product.frequently_bought_together_ids.slice(0, 5);
          const filtered = await getProductsByIdsClient(ids);
          const limited = filtered.slice(0, 5);
          setBundleProducts(limited);
          setSelectedBundleIds(limited.map((p: Product) => p.id));
          const defaultSelections: Record<string, string> = {};
          filtered.forEach((p: Product) => {
            if (p.has_variants && p.variants.length > 0) {
              const firstActive = p.variants.filter(v => v.active)[0];
              if (firstActive) defaultSelections[p.id] = firstActive.id;
            }
          });
          setBundleVariantSelections(defaultSelections);
        }
      } catch (err) {
        console.error('Failed to load bundle products:', err);
      }
    };
    loadBundleData();

    const updateTimeLeft = () => {
      let isFlashSaleActive = false;
      let targetDateStr: string | undefined = undefined;
      let isIncoming = false;
      let isInfinite = false;

      const now = new Date().getTime();

      // 1. Global Storewide Flash Sale takes precedence when active
      const globalOn = Boolean(settings.flash_sale_enabled);
      const globalStart = settings.flash_sale_start_date ? new Date(settings.flash_sale_start_date).getTime() : 0;
      const globalEnd = settings.flash_sale_end_date ? new Date(settings.flash_sale_end_date).getTime() : 0;
      const isGlobalStarted = !settings.flash_sale_start_date || globalStart <= now;
      const isGlobalEnded = globalEnd > 0 && globalEnd < now;

      if (globalOn && isGlobalStarted && !isGlobalEnded) {
        isFlashSaleActive = true;
        if (!settings.flash_sale_start_date && !settings.flash_sale_end_date) {
          isInfinite = true;
        } else if (globalStart > now) {
          isIncoming = true;
          targetDateStr = settings.flash_sale_start_date || undefined;
        } else if (globalEnd > now) {
          targetDateStr = settings.flash_sale_end_date || undefined;
        } else {
          isInfinite = true;
        }
      } else if (product.flash_sale_enabled) {
        // 2. Individual Product Flash Sale fallback when Global is OFF
        const prodStart = product.flash_sale_start_date ? new Date(product.flash_sale_start_date).getTime() : 0;
        const prodEnd = product.flash_sale_end_date ? new Date(product.flash_sale_end_date).getTime() : 0;
        const isProdStarted = !product.flash_sale_start_date || prodStart <= now;
        const isProdEnded = prodEnd > 0 && prodEnd < now;

        if (isProdStarted && !isProdEnded) {
          isFlashSaleActive = true;
          if (!product.flash_sale_start_date && !product.flash_sale_end_date) {
            isInfinite = true;
          } else if (prodStart > now) {
            isIncoming = true;
            targetDateStr = product.flash_sale_start_date!;
          } else if (prodEnd > now) {
            targetDateStr = product.flash_sale_end_date;
          } else {
            isInfinite = true;
          }
        }
      }

      if (!isFlashSaleActive) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0, expired: true, isIncoming: false, isInfinite: false });
        return;
      }

      if (isInfinite) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0, expired: false, isIncoming: false, isInfinite: true });
        return;
      }

      if (!targetDateStr) {
        const midnight = new Date();
        midnight.setHours(23, 59, 59, 999);
        targetDateStr = midnight.toISOString();
      }

      const targetTime = new Date(targetDateStr).getTime();
      const diff = targetTime - now;

      if (diff <= 0) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0, expired: true, isIncoming: false, isInfinite: false });
        return;
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft({ hours, minutes, seconds, expired: false, isIncoming, isInfinite: false });
    };

    updateTimeLeft();
    const countdownTimer = setInterval(updateTimeLeft, 1000);

    return () => clearInterval(countdownTimer);
  }, [product.id, settings.min_views, settings.max_views, product.category_id, product.flash_sale_enabled, product.flash_sale_start_date, product.flash_sale_end_date, product.frequently_bought_together_ids, settings.flash_sale_enabled, settings.flash_sale_start_date, settings.flash_sale_end_date]);

  useEffect(() => {
    if (!mounted || !selectedVariant) return;
    trackEvent('ViewContent', {
      content_ids: [selectedVariant.id],
      content_name: `${product.name} - ${[selectedVariant.color, selectedVariant.size].filter(Boolean).join(', ')}`,
      content_type: 'product',
      value: selectedVariant.price || product.price,
      currency: settings.currency || 'PKR'
    });
  }, [selectedVariant, mounted, product.name, product.price, settings.currency]);

  useEffect(() => {
    if (!mounted) return;
    saveProductDetailSnapshot(product.id, {
      variantId: selectedVariant?.id,
      color: selectedVariant?.color,
      size: selectedVariant?.size,
      material: selectedVariant?.material,
      customValue: selectedVariant?.custom_value,
      activeImageIndex,
      activeImageUrl: activeImage,
      quantity,
    });
  }, [selectedVariant, activeImageIndex, activeImage, quantity, mounted, product.id]);

  return {
    images,
    activeImage,
    setActiveImage,
    activeImageIndex,
    setActiveImageIndex,
    variants,
    selectedVariant,
    setSelectedVariant,
    selectedModifiers,
    setSelectedModifiers,
    quantity,
    setQuantity,
    activeDetailTab,
    setActiveDetailTab,
    isDescExpanded,
    setIsDescExpanded,
    handleVariantChange,
    mounted,
    viewerCount,
    isShareOpen,
    setIsShareOpen,
    copied,
    setCopied,
    productUrl,
    timeLeft,
    bundleProducts,
    selectedBundleIds,
    setSelectedBundleIds,
    bundleVariantSelections,
    setBundleVariantSelections,
    showSizeGuide,
    setShowSizeGuide,
  };
}
