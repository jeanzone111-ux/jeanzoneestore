'use client';

import React, { useState, useEffect } from 'react';
import { getSharedAspectClass, getSharedTitleClampClass } from '@/lib/utils/styles';
import { Product, StoreSettings } from '@/lib/types';
import { useCartStore } from '@/lib/store/cartStore';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { flyToCart } from '@/lib/utils/flyAnimation';
import { useWishlist } from '@/components/store/product-card/hooks/useWishlist';
import { getPresetImageUrl } from '@/lib/utils/imageUrl';
import { normalizeCardStyle } from '@/lib/utils/cardStyles';
import { extractColorsFromName } from '@/lib/utils/swatch';

import { ProductCardSwatches, VariationGroup } from './product-card/ProductCardSwatches';
import { ProductCardShowcases } from './product-card/ProductCardShowcases';
import { StandardProductCard } from './product-card/StandardProductCard';
import { ProductCardStyleInjector } from './product-card/ProductCardStyles';
import { EllaProductCard, EllaProductGrid, getEllaCardVariant, toCardProduct, type CardVariant } from '@/components/product-cards';
import { saveScrollPosition } from '@/lib/navigation/navigationMemory';
import { QuickViewSkeleton } from './QuickViewSkeleton';

// Lazy load QuickViewModal with immediate shimmer skeleton fallback
const QuickViewModal = dynamic(() => import('./QuickViewModal'), {
  ssr: false,
  loading: () => <QuickViewSkeleton />,
});

interface ProductCardProps {
  product: Product;
  currencySymbol?: string;
  settings?: StoreSettings | null;
  priority?: boolean;
  ellaCardVariant?: CardVariant;
}

function ProductCardInner({ product, currencySymbol = 'Rs.', settings, priority = false, ellaCardVariant }: ProductCardProps) {
  const addItem = useCartStore(state => state.addItem);
  const fallbackPlaceholder = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' fill='%23f3f4f6'/%3E%3C/svg%3E";
  const primaryImage = getPresetImageUrl(product.images?.find(img => img.is_primary)?.url || product.images?.[0]?.url || fallbackPlaceholder, 'card');

  const [hoveredImage, setHoveredImage] = useState<string | null>(null);

  const { isInWishlist, toggleWishlist: handleToggleWishlist } = useWishlist(product.id, primaryImage);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const [userSelectedColor, setUserSelectedColor] = useState(false);

  // Settings properties
  const showStars = settings?.card_show_stars !== false;
  const showWishlist = settings?.card_show_wishlist !== false;
  const showQuickview = settings?.card_show_quickview !== false;
  const showQuickcart = settings?.card_show_quickcart !== false;
  const cardAlignment = settings?.card_alignment || 'left';
  const elementsOrder = settings?.card_elements_order || ['title', 'rating', 'price', 'swatches'];

  const handleCardClick = () => {
    saveScrollPosition(product.id);
  };

  const activeVariants = product.variants.filter(v => v.active);
  const defaultIndex = (settings?.default_variant_index || 1) - 1;
  const defaultVar = activeVariants[defaultIndex] || activeVariants[0];

  // Selected variation attribute states
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [selectedMaterial, setSelectedMaterial] = useState<string | null>(null);
  const [selectedCustom, setSelectedCustom] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Sync state when defaultVar changes
  useEffect(() => {
    setSelectedColor(defaultVar?.color || null);
    setSelectedSize(defaultVar?.size || null);
    setSelectedMaterial(defaultVar?.material || null);
    setSelectedCustom(defaultVar?.custom_value || null);
    setUserSelectedColor(false);
    setSelectedImage(null);
  }, [defaultVar]);

  // Find currently matched variant based on selections
  const currentVariant = activeVariants.find(v => {
    const colorMatch = !selectedColor || v.color === selectedColor;
    const sizeMatch = !selectedSize || v.size === selectedSize;
    const materialMatch = !selectedMaterial || v.material === selectedMaterial;
    const customMatch = !selectedCustom || v.custom_value === selectedCustom;
    return colorMatch && sizeMatch && materialMatch && customMatch;
  }) || activeVariants.find(v => {
    const colorMatch = !selectedColor || v.color === selectedColor;
    const sizeMatch = !selectedSize || v.size === selectedSize;
    return colorMatch && sizeMatch;
  }) || activeVariants.find(v => v.color === selectedColor) || activeVariants.find(v => v.size === selectedSize) || defaultVar;

  const isVariantSelected = Boolean(selectedImage || userSelectedColor);
  const resolvedVariantImage = selectedImage || (userSelectedColor && currentVariant && currentVariant.image_url ? getPresetImageUrl(currentVariant.image_url, 'card') : null);
  const currentImage = resolvedVariantImage || primaryImage;
  const currentPrice = (currentVariant && currentVariant.price) ? currentVariant.price : product.price;
  const currentComparePrice = (currentVariant && currentVariant.compare_price) ? currentVariant.compare_price : product.compare_price;

  // Active price range logic
  const activePrices = activeVariants.map(v => v.price).filter((p): p is number => typeof p === 'number' && p > 0);
  const minPrice = activePrices.length > 0 ? Math.min(...activePrices) : product.price;
  const maxPrice = activePrices.length > 0 ? Math.max(...activePrices) : product.price;
  const hasPriceRange = minPrice !== maxPrice;

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceEl = (e.currentTarget as HTMLElement) || (e.target as HTMLElement) || null;
    if (product.has_variants) {
      if (activeVariants.length === 1) {
        flyToCart(sourceEl, currentImage || primaryImage, product.id, settings?.enable_fly_to_cart !== false, () => {
          addItem(product, activeVariants[0], [], 1);
          toast.success(`${product.name} added to cart!`);
        });
        return;
      }
      setQuickViewOpen(true);
      return;
    }
    flyToCart(sourceEl, currentImage || primaryImage, product.id, settings?.enable_fly_to_cart !== false, () => {
      addItem(product, undefined, [], 1);
      toast.success(`${product.name} added to cart!`);
    });
  };

  const handleOpenQuickView = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setQuickViewOpen(true);
  };

  const displayDescription = (settings?.card_show_description !== false)
    ? (product.short_description || '')
    : '';

  const swatchShape = settings?.swatch_shape ?? 'circle';
  const archiveSwatchSize = settings?.archive_swatch_size ?? settings?.swatch_size ?? 'md';

  const shapeMap: Record<string, string> = {
    circle: 'rounded-full',
    square: 'rounded-sm'
  };
  const shapeClass = shapeMap[swatchShape] || shapeMap.circle;

  // Group unique attribute values for display with richest variant data (hex, image, swatch toggle)
  const colorVariants = product.variants
    .filter(v => v.color && v.active)
    .reduce<typeof product.variants>((acc, v) => {
      const existing = acc.find(e => e.color === v.color);
      if (!existing) {
        acc.push({ ...v });
      } else {
        if (!existing.color_hex && v.color_hex) existing.color_hex = v.color_hex;
        if (!existing.image_url && v.image_url) existing.image_url = v.image_url;
        if (!existing.show_image_swatch && v.show_image_swatch) existing.show_image_swatch = v.show_image_swatch;
      }
      return acc;
    }, [])
    .map(v => ({
      ...v,
      color_hex: v.color_hex || (v.color ? extractColorsFromName(v.color) : undefined),
    }));

  const sizeVariants = product.variants
    .filter(v => v.size && v.active)
    .reduce<typeof product.variants>((acc, v) => {
      const exists = acc.find(e => e.size === v.size);
      if (!exists) acc.push({ ...v });
      else if (!exists.image_url && v.image_url) exists.image_url = v.image_url;
      return acc;
    }, []);

  const materialVariants = product.variants
    .filter(v => v.material && v.active)
    .reduce<typeof product.variants>((acc, v) => {
      const exists = acc.find(e => e.material === v.material);
      if (!exists) acc.push({ ...v });
      else if (!exists.image_url && v.image_url) exists.image_url = v.image_url;
      return acc;
    }, []);

  const customVariants = product.variants
    .filter(v => v.custom_value && v.active)
    .reduce<typeof product.variants>((acc, v) => {
      const exists = acc.find(e => e.custom_value === v.custom_value);
      if (!exists) acc.push({ ...v });
      else if (!exists.image_url && v.image_url) exists.image_url = v.image_url;
      return acc;
    }, []);

  const availableGroups: VariationGroup[] = [];
  if (colorVariants.length > 0 && settings?.card_show_type_color !== false) {
    availableGroups.push({ type: 'color', name: 'Color', variants: colorVariants });
  }
  if (sizeVariants.length > 0 && settings?.card_show_type_size !== false) {
    availableGroups.push({ type: 'size', name: 'Size', variants: sizeVariants });
  }
  if (materialVariants.length > 0 && settings?.card_show_type_material !== false) {
    availableGroups.push({ type: 'material', name: 'Material', variants: materialVariants });
  }
  if (customVariants.length > 0 && settings?.card_show_type_custom !== false) {
    const customName = product.variants?.find(v => v.custom_option)?.custom_option || 'Custom';
    availableGroups.push({ type: 'custom', name: customName, variants: customVariants });
  }

  const variationOrder = product.variation_order || ['color', 'size', 'material', 'custom'];
  availableGroups.sort((a, b) => {
    const aIdx = variationOrder.indexOf(a.type);
    const bIdx = variationOrder.indexOf(b.type);
    if (aIdx === -1 && bIdx === -1) return 0;
    if (aIdx === -1) return 1;
    if (bIdx === -1) return -1;
    return aIdx - bIdx;
  });

  const handleSelectAttribute = (
    attr: 'color' | 'size' | 'material' | 'customValue',
    val: string,
    explicitImageUrl?: string | null
  ) => {
    const newSelections = {
      color: attr === 'color' ? val : selectedColor,
      size: attr === 'size' ? val : selectedSize,
      material: attr === 'material' ? val : selectedMaterial,
      customValue: attr === 'customValue' ? val : selectedCustom,
    };

    let matched = activeVariants.find(v => {
      return (!newSelections.color || v.color === newSelections.color) &&
        (!newSelections.size || v.size === newSelections.size) &&
        (!newSelections.material || v.material === newSelections.material) &&
        (!newSelections.customValue || v.custom_value === newSelections.customValue);
    });

    const variantKey = attr === 'customValue' ? 'custom_value' : attr;

    if (!matched && attr !== 'color' && newSelections.color) {
      matched = activeVariants.find(v => v.color === newSelections.color && v[variantKey] === val);
    }

    if (!matched) {
      matched = activeVariants.find(v => v[variantKey] === val);
    }

    setUserSelectedColor(true);

    if (matched) {
      setSelectedColor(matched.color || null);
      setSelectedSize(matched.size || null);
      setSelectedMaterial(matched.material || null);
      setSelectedCustom(matched.custom_value || null);
    } else {
      if (attr === 'color') setSelectedColor(val);
      if (attr === 'size') setSelectedSize(val);
      if (attr === 'material') setSelectedMaterial(val);
      if (attr === 'customValue') setSelectedCustom(val);
    }

    const targetImageUrl =
      explicitImageUrl ||
      matched?.image_url ||
      activeVariants.find(v => (v.color === (attr === 'color' ? val : (newSelections.color || selectedColor))) && v.image_url)?.image_url;

    if (targetImageUrl) {
      setSelectedImage(getPresetImageUrl(targetImageUrl, 'card'));
    } else {
      setSelectedImage(null);
    }
  };

  const aspectClass = getSharedAspectClass(settings?.image_aspect_ratio);
  const rawTitleLimit = settings?.title_line_limit ?? '2';
  const titleClampClass = getSharedTitleClampClass(rawTitleLimit);

  const hasSecondImage = product.images?.length > 1;
  const secondImage = hasSecondImage ? getPresetImageUrl(product.images?.[1]?.url || product.images?.[0]?.url, 'card') : null;

  const alignClass = cardAlignment === 'center' ? 'items-center text-center' :
    cardAlignment === 'right' ? 'items-end text-right' :
      'items-start text-left';

  const alignMob = settings?.archive_swatch_align_mobile || settings?.archive_swatch_align || 'left';
  const alignTab = settings?.archive_swatch_align_tablet || settings?.archive_swatch_align || 'left';
  const alignDesk = settings?.archive_swatch_align_desktop || settings?.archive_swatch_align || 'left';

  const swatchAlign = `
    ${alignMob === 'center' ? 'justify-center' : alignMob === 'right' ? 'justify-end' : 'justify-start'}
    ${alignTab === 'center' ? 'md:justify-center' : alignTab === 'right' ? 'md:justify-end' : 'md:justify-start'}
    ${alignDesk === 'center' ? 'lg:justify-center' : alignDesk === 'right' ? 'lg:justify-end' : 'lg:justify-start'}
  `.trim();

  const activeImage = hoveredImage || currentImage;
  const safeStyle = normalizeCardStyle(settings?.card_style);

  const finalRenderedGroups = (
    <ProductCardSwatches
      availableGroups={availableGroups}
      currentVariant={currentVariant}
      settings={settings}
      swatchAlign={swatchAlign}
      shapeClass={shapeClass}
      archiveSwatchSize={archiveSwatchSize}
      onHoverImage={setHoveredImage}
      onSelectAttribute={handleSelectAttribute}
    />
  );

  const isShowcase = safeStyle !== 'card_11' && safeStyle !== 'style1';
  const ellaVariant = getEllaCardVariant(settings?.card_style);

  const handleEllaAddToCart = (e?: React.MouseEvent | HTMLElement) => {
    const sourceEl = e instanceof HTMLElement ? e : (e && 'currentTarget' in e && e.currentTarget instanceof HTMLElement ? e.currentTarget : (e && 'target' in e && e.target instanceof HTMLElement ? e.target : null));
    if (product.has_variants) {
      if (activeVariants.length === 1) {
        flyToCart(sourceEl, currentImage || primaryImage, product.id, settings?.enable_fly_to_cart !== false, () => {
          addItem(product, activeVariants[0], [], 1);
          toast.success(`${product.name} added to cart!`);
        });
        return;
      }
      setQuickViewOpen(true);
      return;
    }
    flyToCart(sourceEl, currentImage || primaryImage, product.id, settings?.enable_fly_to_cart !== false, () => {
      addItem(product, undefined, [], 1);
      toast.success(`${product.name} added to cart!`);
    });
  };

  const handleEllaQuickView = () => {
    setQuickViewOpen(true);
  };

  if (ellaCardVariant) {
    const baseElla = toCardProduct(product, settings);
    const salePct = currentComparePrice && currentComparePrice > currentPrice
      ? Math.round(((currentComparePrice - currentPrice) / currentComparePrice) * 100)
      : 0;
    const dynamicBadges = (baseElla.badges || []).map(b => (b.type === 'sale' && salePct > 0 ? { ...b, text: `-${salePct}%` } : b));
    if (salePct > 0 && !dynamicBadges.some(b => b.type === 'sale')) {
      dynamicBadges.unshift({ text: `-${salePct}%`, type: 'sale' });
    }
    const ellaProduct = {
      ...baseElla,
      price: currentPrice,
      compareAt: currentComparePrice,
      badges: dynamicBadges,
      image: activeImage,
      image2: (isVariantSelected || Boolean(hoveredImage)) ? null : secondImage,
      images: baseElla.images && baseElla.images.length > 0
        ? Array.from(new Set([activeImage, ...baseElla.images]))
        : ([activeImage, secondImage].filter(Boolean) as string[]),
      source: product,
      swatchNode: finalRenderedGroups,
    };
    return (
      <>
        <ProductCardStyleInjector />
        <EllaProductCard
          product={ellaProduct}
          variant={ellaCardVariant}
          limit={settings?.swatch_limit ?? 4}
          currencySymbol={currencySymbol}
          cardMobileActivation={settings?.card_mobile_activation ?? 'scroll'}
          settings={settings}
          originalSettings={settings}
          onWishlist={(e) => handleToggleWishlist(e)}
          onQuickView={handleEllaQuickView}
          onAddToCart={(e) => handleEllaAddToCart(e)}
        />
        {quickViewOpen && settings && (
          <QuickViewModal
            product={product}
            settings={settings}
            onClose={() => setQuickViewOpen(false)}
          />
        )}
      </>
    );
  }

  if (ellaVariant) {
    const baseElla = toCardProduct(product, settings);
    const salePct = currentComparePrice && currentComparePrice > currentPrice
      ? Math.round(((currentComparePrice - currentPrice) / currentComparePrice) * 100)
      : 0;
    const dynamicBadges = (baseElla.badges || []).map(b => (b.type === 'sale' && salePct > 0 ? { ...b, text: `-${salePct}%` } : b));
    if (salePct > 0 && !dynamicBadges.some(b => b.type === 'sale')) {
      dynamicBadges.unshift({ text: `-${salePct}%`, type: 'sale' });
    }
    const ellaProduct = {
      ...baseElla,
      price: currentPrice,
      compareAt: currentComparePrice,
      badges: dynamicBadges,
      image: activeImage,
      image2: (isVariantSelected || Boolean(hoveredImage)) ? null : secondImage,
      images: baseElla.images && baseElla.images.length > 0
        ? Array.from(new Set([activeImage, ...baseElla.images]))
        : ([activeImage, secondImage].filter(Boolean) as string[]),
      source: product,
      swatchNode: finalRenderedGroups,
    };
    return (
      <>
        <ProductCardStyleInjector />
        <EllaProductGrid
          variant={ellaVariant}
          products={[ellaProduct]}
          settings={settings}
          currencySymbol={currencySymbol}
          single
          onWishlist={(e) => handleToggleWishlist(e)}
          onQuickView={handleEllaQuickView}
          onAddToCart={(e) => handleEllaAddToCart(e)}
        />
        {quickViewOpen && settings && (
          <QuickViewModal
            product={product}
            settings={settings}
            onClose={() => setQuickViewOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <ProductCardStyleInjector />
      {isShowcase ? (
        <ProductCardShowcases
          activeStyle={safeStyle}
          product={product}
          settings={settings}
          currencySymbol={currencySymbol}
          activeImage={activeImage}
          secondImage={secondImage}
          hoveredImage={hoveredImage}
          isInWishlist={isInWishlist}
          showWishlist={showWishlist}
          showQuickview={showQuickview}
          showQuickcart={showQuickcart}
          showStars={showStars}
          aspectClass={aspectClass}
          titleClampClass={titleClampClass}
          alignClass={alignClass}
          elementsOrder={elementsOrder}
          currentPrice={currentPrice}
          currentComparePrice={currentComparePrice}
          hasPriceRange={hasPriceRange}
          minPrice={minPrice}
          maxPrice={maxPrice}
          displayDescription={displayDescription}
          finalRenderedGroups={finalRenderedGroups}
          onToggleWishlist={handleToggleWishlist}
          onOpenQuickView={handleOpenQuickView}
          onAddToCart={handleAddToCart}
          onCardClick={handleCardClick}
          isVariantSelected={isVariantSelected}
          onSelectAttribute={handleSelectAttribute}
          onHoverImage={setHoveredImage}
        />
      ) : (
        <StandardProductCard
          product={product}
          currencySymbol={currencySymbol}
          settings={settings}
          activeImage={activeImage}
          secondImage={secondImage}
          hoveredImage={hoveredImage}
          isInWishlist={isInWishlist}
          showWishlist={showWishlist}
          showQuickview={showQuickview}
          showQuickcart={showQuickcart}
          showStars={showStars}
          aspectClass={aspectClass}
          titleClampClass={titleClampClass}
          alignClass={alignClass}
          elementsOrder={elementsOrder}
          currentPrice={currentPrice}
          currentComparePrice={currentComparePrice}
          hasPriceRange={hasPriceRange}
          minPrice={minPrice}
          maxPrice={maxPrice}
          displayDescription={displayDescription}
          swatchAlign={swatchAlign}
          finalRenderedGroups={finalRenderedGroups}
          onToggleWishlist={handleToggleWishlist}
          onOpenQuickView={handleOpenQuickView}
          onAddToCart={handleAddToCart}
          onCardClick={handleCardClick}
          isVariantSelected={isVariantSelected}
        />
      )}

      {/* Quick View Modal */}
      {quickViewOpen && settings && (
        <QuickViewModal
          product={product}
          settings={settings}
          onClose={() => setQuickViewOpen(false)}
        />
      )}
    </>
  );
}

const ProductCard = React.memo(ProductCardInner);
export default ProductCard;
