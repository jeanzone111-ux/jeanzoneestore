'use client';

import React from 'react';
import { usePrefetchOnIntent } from '@/lib/hooks/useIntentPrefetch';
import Link from 'next/link';
import { Product, Category, StoreSettings, HomepageSection } from '@/lib/types';
import ProductGrid from '../ProductGrid';
import ProductCard from '../ProductCard';
import { SectionWrapper } from './SectionWrapper';
import { useCatalogColumns } from '@/lib/hooks/useCatalogColumns';
import { applySort } from '@/lib/sorting/sortOptions';

interface StoreFrontProductGridSectionProps {
  section: HomepageSection;
  filteredProducts: Product[];
  categories: Category[];
  selectedCategoryId?: string;
  loadMoreLimits: Record<string, number>;
  onLoadMore: (sectionId: string, baseLimit: number) => void;
  activeSettings: StoreSettings;
  getValidCategoryIds: (catIdOrSlug: string) => string[];
  isPreview?: boolean;
}

export function StoreFrontProductGridSection({
  section,
  filteredProducts,
  categories,
  selectedCategoryId,
  loadMoreLimits,
  onLoadMore,
  activeSettings,
  getValidCategoryIds,
  isPreview = false,
}: StoreFrontProductGridSectionProps) {
  const prefetchOnIntent = usePrefetchOnIntent();
  const source = section.settings?.source ?? 'all';
  const sortMethod = section.settings?.sortMethod || (source === 'featured' ? 'featured' : 'all');
  const manualProductIds: string[] = section.settings?.manualProductIds || [];
  const bottomEnableViewAll = section.settings?.bottomEnableViewAll === true;
  const bottomEnableLoadMore = section.settings?.bottomEnableLoadMore === true;
  const bottomEnableInfiniteScroll = section.settings?.bottomEnableInfiniteScroll === true;
  const displayMode = section.settings?.display_mode || 'grid';

  // Fill-rows: in 'auto' mode, fills full rows (cols * rows). In 'manual' mode,
  // strictly respects the user-defined products per page limit unless fill_rows is explicitly true.
  const fillRowsEnabled = section.settings?.limit_mode === 'auto'
    ? section.settings?.fill_rows !== false
    : section.settings?.fill_rows === true;
  const { columns, width, fill } = useCatalogColumns({
    mode: section.settings?.columns_mode || 'manual',
    mobile: Number(section.settings?.columns_mobile) || 2,
    tablet: Number(section.settings?.columns_tablet) || 3,
    desktop: Number(section.settings?.columns_desktop) || 4,
    wide: section.settings?.columns_wide,
    minDesktop: section.settings?.min_card_desktop,
  });

  // Responsive per-device batch limit
  const deviceBatchLimit = React.useMemo(() => {
    const s = section.settings || {};
    const fallback = Number(s.limit) || 8;
    if (width < 640 && s.products_per_page_mobile) {
      return Number(s.products_per_page_mobile);
    }
    if (width >= 640 && width < 1024 && s.products_per_page_tablet) {
      return Number(s.products_per_page_tablet);
    }
    if (width >= 1024 && s.products_per_page_desktop) {
      return Number(s.products_per_page_desktop);
    }
    return fallback;
  }, [width, section.settings]);

  // Unified batch increment:
  // If limit_mode === 'auto', batch target is columns * rows.
  // Otherwise, batch target is deviceBatchLimit.
  // When fill-rows is enabled, round to a multiple of columns so each batch adds full rows consistently.
  const batchStep = React.useMemo(() => {
    const s = section.settings || {};
    let target = deviceBatchLimit;
    if (s.limit_mode === 'auto') {
      const rows = Math.min(6, Math.max(1, Math.floor(Number(s.limit_rows) || 2)));
      target = Math.max(1, columns * rows);
    }
    if (fillRowsEnabled && columns > 1) {
      return Math.ceil(target / columns) * columns;
    }
    return Math.max(1, target);
  }, [columns, deviceBatchLimit, section.settings, fillRowsEnabled]);

  // If user clicked "Load More", loadMoreLimits takes precedence. Otherwise use batchStep.
  const effectiveLimit = loadMoreLimits[section.id] || batchStep;


  const sectionProducts = React.useMemo(() => {
    let prodList = filteredProducts;

    if (sortMethod === 'manual' && manualProductIds.length > 0) {
      return manualProductIds
        .map((id) => filteredProducts.find((p) => p.id === id))
        .filter((p): p is Product => !!p);
    }

    if (sortMethod === 'featured' || source === 'featured') {
      prodList = prodList.filter((p) => p.is_featured);
    } else if (sortMethod === 'category' && source !== 'all' && source !== 'featured') {
      const validSourceIds = getValidCategoryIds(source);
      prodList = prodList.filter(
        (p) =>
          validSourceIds.includes(p.category_id || '') ||
          p.category?.slug === source ||
          p.product_categories?.some((pc) => validSourceIds.includes(pc.category_id))
      );
    } else if (selectedCategoryId) {
      const validCategoryIds = getValidCategoryIds(selectedCategoryId);
      prodList = prodList.filter(
        (p) =>
          validCategoryIds.includes(p.category_id || '') ||
          p.product_categories?.some((pc) => validCategoryIds.includes(pc.category_id))
      );
    } else if (source !== 'all' && source !== 'featured') {
      const validSourceIds = getValidCategoryIds(source);
      prodList = prodList.filter(
        (p) =>
          validSourceIds.includes(p.category_id || '') ||
          p.category?.slug === source ||
          p.product_categories?.some((pc) => validSourceIds.includes(pc.category_id))
      );
    }

    if (sortMethod === 'best_selling') {
      prodList = applySort(prodList, 'best_selling');
    } else if (sortMethod === 'recent') {
      prodList = [...prodList].sort(
        (a, b) => new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime()
      );
    } else if (sortMethod === 'oldest') {
      prodList = [...prodList].sort(
        (a, b) => new Date(a.created_at || '').getTime() - new Date(b.created_at || '').getTime()
      );
    } else if (sortMethod === 'price_low') {
      prodList = [...prodList].sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
    } else if (sortMethod === 'price_high') {
      prodList = [...prodList].sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
    } else if (sortMethod === 'a_to_z') {
      prodList = [...prodList].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sortMethod === 'z_to_a') {
      prodList = [...prodList].sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    }

    return prodList;
  }, [filteredProducts, sortMethod, manualProductIds, source, selectedCategoryId, getValidCategoryIds]);

  const displayProducts = React.useMemo(() => {
    const visible = fillRowsEnabled
      ? fill(effectiveLimit, sectionProducts.length, true)
      : Math.min(effectiveLimit, sectionProducts.length);
    return sectionProducts.slice(0, visible);
  }, [sectionProducts, effectiveLimit, fill, fillRowsEnabled]);

  const viewAllLink = (() => {
    if (section.settings?.viewAllUrl) {
      return section.settings.viewAllUrl;
    }
    const linkSource = sortMethod === 'manual' ? null : source;
    if (linkSource && linkSource !== 'all' && linkSource !== 'featured') {
      const cat = categories.find((c) => c.id === linkSource || c.slug === linkSource);
      if (cat) {
        return `/shop?category=${cat.slug}`;
      }
    }
    return '/shop';
  })();

  const hasMore = displayProducts.length < sectionProducts.length;

  const sentinelRef = React.useRef<HTMLDivElement | null>(null);
  const isTriggeringRef = React.useRef(false);
  const lastTriggerTimeRef = React.useRef(0);

  React.useEffect(() => {
    isTriggeringRef.current = false;
  }, [effectiveLimit]);

  React.useEffect(() => {
    // In preview mode: do NOT auto-trigger runaway infinite loading
    if (isPreview || !bottomEnableInfiniteScroll || !hasMore) return;
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const now = Date.now();
        // Cooldown of 800ms to prevent rapid cascading runaway triggers
        if (
          entries[0].isIntersecting &&
          !isTriggeringRef.current &&
          now - lastTriggerTimeRef.current > 800 &&
          typeof onLoadMore === 'function' &&
          section?.id
        ) {
          isTriggeringRef.current = true;
          lastTriggerTimeRef.current = now;
          onLoadMore(section.id, batchStep);
        }
      },
      { rootMargin: '100px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isPreview, bottomEnableInfiniteScroll, hasMore, onLoadMore, section?.id, batchStep]);

  return (
    <SectionWrapper section={section}>
      {((section.title && section.settings?.show_title !== false) || section.settings?.show_upper_view_all !== false) && !selectedCategoryId && (
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3 mb-5">
          {section.title && section.settings?.show_title !== false ? (
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-gray-900 dark:text-white font-heading">
              {section.title}
            </h2>
          ) : <div />}
          {section.settings?.show_upper_view_all !== false && (
            <Link
              href={viewAllLink}
              style={{ color: 'var(--color-primary, #C2185B)' }}
              className="text-xs font-bold hover:underline"
            >
              {section.settings?.viewAllText || 'View All'}
            </Link>
          )}
        </div>
      )}
      {displayMode === 'slider' ? (
        <div className="relative">
          <div
            className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 scrollbar-hide"
            style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
          >
            {displayProducts.map((product) => (
              <div
                key={product.id}
                className="flex-shrink-0 snap-start"
                style={{ width: `calc(${100 / (Number(section.settings?.columns_mobile) || 2)}% - 8px)` }}
              >
                <ProductCard
                  product={product}
                  currencySymbol={activeSettings.currency_symbol}
                  settings={activeSettings}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <ProductGrid
          products={displayProducts}
          currencySymbol={activeSettings.currency_symbol}
          settings={activeSettings}
          columnsMode={section.settings?.columns_mode || 'manual'}
          columnsDesktop={Number(section.settings?.columns_desktop) || 4}
          columnsTablet={Number(section.settings?.columns_tablet) || 3}
          columnsMobile={Number(section.settings?.columns_mobile) || 2}
          columnsWide={section.settings?.columns_wide ? Number(section.settings.columns_wide) : undefined}
          minCardDesktop={section.settings?.min_card_desktop ? Number(section.settings.min_card_desktop) : undefined}
          gridGap={section.settings?.grid_gap || 'normal'}
        />
      )}
      {bottomEnableInfiniteScroll && hasMore && (
        <div ref={sentinelRef} className="w-full flex items-center justify-center py-6">
          <div className="flex items-center gap-2.5 text-xs font-bold text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-white/5 px-4 py-2 rounded-full border border-gray-200 dark:border-gray-800 shadow-2xs">
            <span className="w-4 h-4 rounded-full border-2 border-[#e94560] border-t-transparent animate-spin" />
            <span>Loading more products...</span>
          </div>
        </div>
      )}

      {((!bottomEnableInfiniteScroll && bottomEnableLoadMore && hasMore) || bottomEnableViewAll) && (
        <div className="w-full flex items-center justify-center gap-3 mt-6 md:mt-8 px-4">
          {!bottomEnableInfiniteScroll && bottomEnableLoadMore && hasMore && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onLoadMore(section.id, batchStep);
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs md:text-sm font-semibold tracking-wide uppercase rounded-full transition-all duration-200 shadow-sm hover:-translate-y-0.5 hover:shadow-md active:scale-95 hover:brightness-95 cursor-pointer select-none touch-manipulation relative z-10"
              style={{
                backgroundColor: section.settings?.bottomLoadMoreBgColor || 'var(--color-surface, #f1f5f9)',
                color: section.settings?.bottomLoadMoreTextColor || 'var(--color-text-primary, #1e293b)',
                borderRadius: 'var(--border-radius-btn, 9999px)',
              }}
            >
              {section.settings?.bottomLoadMoreText || 'Load More'}
            </button>
          )}
          {bottomEnableViewAll && (
            <Link
              href={section.settings?.bottomViewAllUrl || viewAllLink}
              prefetch={false}
              onMouseEnter={() => prefetchOnIntent(section.settings?.bottomViewAllUrl || viewAllLink)}
              onFocus={() => prefetchOnIntent(section.settings?.bottomViewAllUrl || viewAllLink)}
              onTouchStart={() => prefetchOnIntent(section.settings?.bottomViewAllUrl || viewAllLink)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs md:text-sm font-semibold tracking-wide uppercase rounded-full transition-all duration-200 shadow-sm hover:-translate-y-0.5 hover:shadow-md active:scale-95 hover:brightness-95 select-none touch-manipulation relative z-10"
              style={{
                backgroundColor: section.settings?.bottomViewAllBgColor || 'var(--btn-primary-bg, var(--color-primary, #0F2A5E))',
                color: (section.settings?.bottomViewAllTextColor && section.settings.bottomViewAllTextColor.toLowerCase() !== (section.settings?.bottomViewAllBgColor || '#0f2a5e').toLowerCase())
                  ? section.settings.bottomViewAllTextColor
                  : '#ffffff',
                borderRadius: 'var(--border-radius-btn, 9999px)',
              }}
            >
              {section.settings?.bottomViewAllText || 'View All'}
            </Link>
          )}
        </div>
      )}
    </SectionWrapper>
  );
}
