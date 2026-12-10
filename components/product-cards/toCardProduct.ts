import type { Product, StoreSettings } from '@/lib/types';
import { getPresetImageUrl } from '@/lib/utils/imageUrl';
import { getEffectiveProductPrice } from '@/lib/utils/productPrice';
import { extractColorsFromName } from '@/lib/utils/swatch';
import type { CardProduct } from './types';

const fallbackPlaceholder = 'data:image/svg+xml;charset=utf-8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 400 400\'%3E%3Crect width=\'400\' height=\'400\' fill=\'%23f3f4f6\'/%3E%3C/svg%3E';

export function toCardProduct(product: Product, settings?: StoreSettings | null): CardProduct {
  const activeVariants = product.variants.filter((variant) => variant.active);
  const {
    price: effectivePrice,
    comparePrice: effectiveComparePrice,
    minPrice,
    maxPrice,
  } = getEffectiveProductPrice(product, settings);
  const uniqueColorVariants = activeVariants
    .filter((variant) => Boolean(variant.color))
    .reduce<typeof activeVariants>((acc, variant) => {
      const existing = acc.find((entry) => entry.color === variant.color);
      if (!existing) {
        acc.push({ ...variant });
      } else {
        if (!existing.color_hex && variant.color_hex) existing.color_hex = variant.color_hex;
        if (!existing.image_url && variant.image_url) existing.image_url = variant.image_url;
        if (!existing.show_image_swatch && variant.show_image_swatch) existing.show_image_swatch = variant.show_image_swatch;
      }
      return acc;
    }, []);
  const swatches = uniqueColorVariants.map((variant) => {
    const resolvedHex = variant.color_hex || (variant.color ? extractColorsFromName(variant.color) : undefined);
    const colors = resolvedHex?.split(',').map((color) => color.trim()).filter(Boolean) || [];
    return {
      color: colors[0] || (variant.image_url ? `url("${getPresetImageUrl(variant.image_url, 'card')}") center/cover` : '#888888'),
      color2: colors[1],
      image: variant.image_url ? getPresetImageUrl(variant.image_url, 'card') : undefined,
    };
  });
  const uniqueSizes = Array.from(new Set(activeVariants.map((variant) => variant.size).filter(Boolean))) as string[];
  const primaryImage = getPresetImageUrl(product.images?.find((image) => image.is_primary)?.url || product.images?.[0]?.url || fallbackPlaceholder, 'card');
  const secondaryImage = product.images.length > 1 ? getPresetImageUrl(product.images[1]?.url || product.images[0]?.url || fallbackPlaceholder, 'card') : null;

  const sortedImages = (product.images || [])
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const galleryUrls = sortedImages
    .map((img) => getPresetImageUrl(img.url, 'card'))
    .filter(Boolean);
  const variantUrls = activeVariants
    .map((v) => (v.image_url ? getPresetImageUrl(v.image_url, 'card') : ''))
    .filter(Boolean);
  const combinedImages = Array.from(new Set([primaryImage, secondaryImage, ...galleryUrls, ...variantUrls].filter(Boolean) as string[]));
  const allImages = combinedImages.length > 0 ? combinedImages : ([primaryImage, secondaryImage].filter(Boolean) as string[]);

  const badgesList: import('./types').CardBadgeItem[] = [];

  if (effectiveComparePrice && effectiveComparePrice > effectivePrice) {
    const pct = Math.round(((effectiveComparePrice - effectivePrice) / effectiveComparePrice) * 100);
    const saleCustom = product.custom_badge?.name?.toLowerCase() === 'sale' ? product.custom_badge : null;
    badgesList.push({
      text: `-${pct}%`,
      type: 'sale',
      ...(saleCustom ? { bg: saleCustom.bg_color, color: saleCustom.text_color } : {}),
    });
  }

  if (product.is_featured) {
    const featuredCustom = product.custom_badge?.name?.toLowerCase() === 'featured' ? product.custom_badge : null;
    badgesList.push({
      text: featuredCustom?.name || 'FEATURED',
      bg: featuredCustom?.bg_color || '#e94560',
      color: featuredCustom?.text_color || '#ffffff',
      type: 'featured',
    });
  }

  const customName = product.custom_badge?.name?.toLowerCase();
  const isDuplicate =
    (product.is_featured && customName === 'featured') ||
    (Boolean(effectiveComparePrice && effectiveComparePrice > effectivePrice) && customName === 'sale');

  if (product.custom_badge && product.badge_enabled !== false && !isDuplicate) {
    badgesList.push({
      text: product.custom_badge.name,
      bg: product.custom_badge.bg_color,
      color: product.custom_badge.text_color,
      type: 'custom',
    });
  }

  if (!product.is_service && product.stock > 0 && product.stock <= 8) {
    badgesList.push({ text: 'Limited', type: 'limited' });
  }

  return {
    id: product.id,
    href: `/product/${encodeURIComponent(product.slug || '')}`,
    title: product.name,
    vendor: product.category?.name,
    description: product.short_description || '',
    price: effectivePrice,
    compareAt: effectiveComparePrice,
    hasPriceRange: minPrice !== maxPrice,
    hasMoreSizes: uniqueSizes.length > 4,
    badge: badgesList[0]?.text || product.custom_badge?.name || undefined,
    badges: badgesList,
    image: primaryImage,
    image2: secondaryImage,
    images: allImages,
    rating: product.rating,
    reviewCount: product.reviews_count,
    swatches,
    source: product,
  };
}
