'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Product, Category, StoreSettings, Review, HomepageSection, Collection, SocialProof } from '@/lib/types';
import CategoryFilter from './CategoryFilter';
import ProductGrid from './ProductGrid';
import { getContentWidthClass, CATALOG_SECTION_PADDING } from '@/lib/utils/responsiveGrid';
import { useSearchStore } from '@/lib/store/searchStore';
import {
  saveNavigationSnapshot,
  getNavigationSnapshot,
  SCROLL_KEY,
  isSameStorePath,
  isPopNavigation,
  type NavigationSnapshot,
} from '@/lib/navigation/navigationMemory';
import { useSettings } from '@/lib/hooks/useSettings';
import {
  FlashSaleSection,
  HeroBannerSection,
  CategoryGridSection,
  SocialFeedSection,
  TickerSection,
  PromoBannerSection,
  BrandsLogosSection,
  TrustBadgesSection,
  RecentReviewsSection,
  ValuePropsSection,
  ImageWithTextSection,
  TabbedProductGridSection,
  CircularCategoriesSection,
  FaqAccordionSection,
  RichTextSection,
} from './store-front';
import { StoreFrontProductGridSection } from './store-front/StoreFrontProductGridSection';
import { hydrateListingProducts, type CompactListingProduct } from '@/lib/utils/listingProducts';

const LOAD_MORE_KEY = 'storefront_load_more_limits';

interface StoreFrontProps {
  initialProducts?: Product[];
  packedProducts?: CompactListingProduct[];
  categories: Category[];
  collections?: Collection[];
  settings: StoreSettings;
  reviews?: (Review & { productName?: string; productSlug?: string; productImage?: string })[];
  socialProofs?: SocialProof[];
  sections?: HomepageSection[];
  isPreview?: boolean;
  activeSectionId?: string | null;
  socialProofCount?: number;
  totalReviewsCount?: number;
  avgStoreRating?: number;
  viewportMode?: 'desktop' | 'tablet' | 'mobile';
}

export default function StoreFront({
  initialProducts,
  packedProducts,
  categories,
  collections = [],
  settings,
  reviews = [],
  socialProofs = [],
  sections = [],
  isPreview = false,
  activeSectionId = null,
  socialProofCount = 0,
  totalReviewsCount,
  avgStoreRating,
  viewportMode,
}: StoreFrontProps) {
  const searchQuery = useSearchStore((state) => state.searchQuery);

  // Restore active category on back navigation (RULE N1 / SSOT)
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    const snap = getNavigationSnapshot();
    return snap?.activeCategoryId;
  });

  const handleSelectCategory = useCallback((catId: string | undefined) => {
    setSelectedCategoryId(catId);
    saveNavigationSnapshot({ activeCategoryId: catId });
  }, []);

  const allProducts = useMemo(
    () => (packedProducts ? hydrateListingProducts(packedProducts, categories) : (initialProducts ?? [])),
    [packedProducts, initialProducts, categories]
  );
  const { settings: liveSettings } = useSettings(settings);
  const activeSettings = isPreview ? settings : (liveSettings ?? settings);

  const activeSections = useMemo(() => {
    if (sections && sections.length > 0) {
      return sections.filter((s) => s.active || (isPreview && s.id === activeSectionId));
    }
    return [
      { id: 'def-hero', section_type: 'hero_banner', title: 'Hero Slider', settings: {}, content_data: {}, sort_order: 1, active: true },
      { id: 'def-cats', section_type: 'category_list', title: 'Shop By Category', settings: {}, content_data: {}, sort_order: 2, active: true },
      { id: 'def-grid', section_type: 'product_grid', title: 'Featured Collection', settings: { limit: 8, columns_desktop: 4, columns_mobile: 2, source: 'all' }, content_data: {}, sort_order: 3, active: true },
      { id: 'def-trust', section_type: 'trust_badges', title: 'Our Guarantees', settings: {}, content_data: {}, sort_order: 4, active: true },
      { id: 'def-revs', section_type: 'recent_reviews', title: 'Customer Feedback', settings: { limit: 3 }, content_data: {}, sort_order: 5, active: true },
    ] as HomepageSection[];
  }, [sections, isPreview, activeSectionId]);

  // Per-section Load More limits.
  // CRITICAL (scroll restore fix): We MUST initialize synchronously from sessionStorage
  // during the useState initializer — NOT in a useEffect — so cards exist in the DOM on
  // the FIRST render. ScrollRestorer's useIsomorphicLayoutEffect fires before any useEffect,
  // so if limits start as {} and are restored asynchronously the clicked card won't be in
  // the DOM yet, causing the scroll restore to fall back to a clamped scrollY.
  // Initialize empty so SSR and initial client hydration match 100% (no hydration mismatch),
  // then restore saved Load More limits on mount when returning via Back navigation.
  const [loadMoreLimits, setLoadMoreLimits] = useState<Record<string, number>>({});

  useEffect(() => {
    if (isPreview) return;
    try {
      const navEntries = performance?.getEntriesByType?.('navigation') as PerformanceNavigationTiming[];
      const isBackForward =
        navEntries?.[0]?.type === 'back_forward' ||
        (window.performance?.navigation?.type === 2);

      const currentPath = window.location.pathname + (window.location.search || '');
      const snap = getNavigationSnapshot(currentPath);
      const hasPendingCard = Boolean(snap?.clickedCardId && isSameStorePath(snap?.path ?? '', currentPath));
      const isPopNav = isPopNavigation();
      const isNavBack = isBackForward || isPopNav || hasPendingCard;

      if (isNavBack) {
        if (snap?.loadMoreLimits && Object.keys(snap.loadMoreLimits).length > 0) {
          setLoadMoreLimits(snap.loadMoreLimits);
          return;
        }
        const rawLimits = sessionStorage.getItem(LOAD_MORE_KEY);
        if (rawLimits) {
          const parsed = JSON.parse(rawLimits);
          if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
            setLoadMoreLimits(parsed);
            return;
          }
        }
      } else {
        sessionStorage.removeItem(LOAD_MORE_KEY);
      }
    } catch {}
  }, [isPreview]);

  // When in customizer preview, reset loadMoreLimits whenever sections change so slider values reflect immediately
  useEffect(() => {
    if (isPreview) {
      setLoadMoreLimits({});
    }
  }, [isPreview, sections]);

  // Persist loadMoreLimits changes to sessionStorage and active navigation snapshot
  useEffect(() => {
    if (isPreview) return;
    try {
      if (Object.keys(loadMoreLimits).length > 0) {
        sessionStorage.setItem(LOAD_MORE_KEY, JSON.stringify(loadMoreLimits));
        saveNavigationSnapshot({ loadMoreLimits });
      }
    } catch {}
  }, [loadMoreLimits, isPreview]);

  const handleLoadMore = useCallback((sectionId: string, baseLimit: number) => {
    const step = baseLimit && baseLimit > 0 ? baseLimit : 8;
    setLoadMoreLimits((prev) => {
      const current = prev[sectionId] || step;
      const next = current + step;
      const updated = {
        ...prev,
        [sectionId]: next,
      };
      try {
        sessionStorage.setItem(LOAD_MORE_KEY, JSON.stringify(updated));
        saveNavigationSnapshot({ loadMoreLimits: updated });
      } catch {}
      return updated;
    });
  }, []);

  const getValidCategoryIds = (catIdOrSlug: string) => {
    const parent = categories.find((c) => c.id === catIdOrSlug || c.slug === catIdOrSlug);
    if (!parent) return [catIdOrSlug];
    return [parent.id];
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allProducts.filter((product) => {
      const validCategoryIds = selectedCategoryId ? getValidCategoryIds(selectedCategoryId) : [];
      const matchesCategory =
        !selectedCategoryId ||
        validCategoryIds.includes(product.category_id || '') ||
        product.product_categories?.some((pc) => validCategoryIds.includes(pc.category_id));

      if (!q) return matchesCategory;

      const matchesSearch =
        product.name.toLowerCase().includes(q) ||
        (product.description && product.description.toLowerCase().includes(q)) ||
        (product.short_description && product.short_description.toLowerCase().includes(q)) ||
        (product.sku && product.sku.toLowerCase().includes(q)) ||
        (product.tags && product.tags.some((tag) => tag.toLowerCase().includes(q))) ||
        (product.category?.name && product.category.name.toLowerCase().includes(q)) ||
        (product.variants &&
          product.variants.some(
            (v) =>
              v.active &&
              ((v.color && v.color.toLowerCase().includes(q)) ||
                (v.size && v.size.toLowerCase().includes(q)) ||
                (v.material && v.material.toLowerCase().includes(q)) ||
                (v.sku && v.sku.toLowerCase().includes(q)) ||
                (v.custom_value && v.custom_value.toLowerCase().includes(q)))
          ));

      return matchesCategory && matchesSearch;
    });
  }, [allProducts, selectedCategoryId, searchQuery, categories]);

  const renderHeroBanner = (section: HomepageSection) => {
    return <HeroBannerSection section={section} settings={activeSettings} viewportMode={viewportMode} />;
  };

  const renderCategoryList = (section: HomepageSection) => {
    return (
      <div key={section.id} className={`mx-auto ${getContentWidthClass(section.settings?.content_width ?? activeSettings?.shop_content_width)} ${CATALOG_SECTION_PADDING} pt-4`}>
        {section.title && section.settings?.show_title !== false && (
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500 mb-3 text-center md:text-left">
            {section.title}
          </h3>
        )}
        {activeSettings.enable_category_filter && (
          <CategoryFilter
            categories={categories}
            selectedCategoryId={selectedCategoryId}
            onSelectCategory={handleSelectCategory}
          />
        )}
      </div>
    );
  };

  const renderProductGrid = (section: HomepageSection) => {
    return (
      <StoreFrontProductGridSection
        key={section.id}
        section={section}
        filteredProducts={filteredProducts}
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        loadMoreLimits={loadMoreLimits}
        onLoadMore={handleLoadMore}
        activeSettings={activeSettings}
        getValidCategoryIds={getValidCategoryIds}
        isPreview={isPreview}
      />
    );
  };

  if (searchQuery) {
    return (
      <div className={`mx-auto ${getContentWidthClass(activeSettings?.shop_content_width)} ${CATALOG_SECTION_PADDING} py-8 space-y-6 min-h-screen`}>
        <h2 className="text-xl font-bold text-gray-900 dark:text-white">
          Search Results for: <span className="text-[#e94560]">&quot;{searchQuery}&quot;</span> ({filteredProducts.length} items)
        </h2>
        <ProductGrid
          products={filteredProducts}
          currencySymbol={activeSettings.currency_symbol}
          settings={activeSettings}
          columnsMode={activeSettings?.shop_columns_mode || 'manual'}
          columnsDesktop={activeSettings?.shop_columns_desktop}
          columnsTablet={activeSettings?.shop_columns_tablet}
          columnsMobile={activeSettings?.shop_columns_mobile}
          columnsWide={activeSettings?.shop_columns_wide}
          minCardDesktop={activeSettings?.shop_min_card_desktop}
          gridGap={activeSettings?.shop_grid_gap}
        />
      </div>
    );
  }

  return (
    <div className="pb-12 min-h-screen bg-gray-50 dark:bg-[#0f0f1b] text-gray-900 dark:text-gray-100 transition-colors duration-200 space-y-6">
      {activeSections.map((section) => {
        let content = null;
        switch (section.section_type) {
          case 'hero_banner':
            content = renderHeroBanner(section);
            break;
          case 'category_list':
            content = renderCategoryList(section);
            break;
          case 'product_grid':
            content = renderProductGrid(section);
            break;
          case 'category_grid':
          case 'collections_grid':
            content = <CategoryGridSection section={section} refEntities={[...categories, ...collections]} />;
            break;
          case 'trust_badges':
            content = <TrustBadgesSection section={section} settings={activeSettings} />;
            break;
          case 'recent_reviews':
            content = (
              <RecentReviewsSection
                section={section}
                reviews={reviews}
                socialProofs={socialProofs}
                socialProofCount={socialProofCount}
                totalReviewsCount={totalReviewsCount}
                avgStoreRating={avgStoreRating}
                googleReviewConfig={activeSettings.google_review_config ?? undefined}
              />
            );
            break;
          case 'promo_banner':
            content = <PromoBannerSection section={section} />;
            break;
          case 'brands_logos':
            content = <BrandsLogosSection section={section} />;
            break;
          case 'social_feed':
            content = <SocialFeedSection section={section} activeSettings={activeSettings} isPreview={isPreview} />;
            break;
          case 'ticker':
            content = <TickerSection section={section} activeSettings={activeSettings} />;
            break;
          case 'value_props':
            content = <ValuePropsSection section={section} />;
            break;
          case 'flash_sale':
            content = (
              <FlashSaleSection
                section={section}
                products={filteredProducts}
                currencySymbol={activeSettings.currency_symbol}
                settings={activeSettings}
                isPreview={isPreview}
                loadMoreLimit={loadMoreLimits[section.id]}
                onLoadMore={handleLoadMore}
              />
            );
            break;
          case 'image_with_text':
            content = <ImageWithTextSection section={section} />;
            break;
          case 'tabbed_product_grid':
            content = (
              <TabbedProductGridSection
                section={section}
                allProducts={allProducts}
                activeSettings={activeSettings}
              />
            );
            break;
          case 'circular_categories':
            content = <CircularCategoriesSection section={section} refEntities={[...categories, ...collections]} />;
            break;
          case 'faq_accordion':
            content = <FaqAccordionSection section={section} />;
            break;
          case 'rich_text':
            content = <RichTextSection section={section} />;
            break;
          default:
            content = null;
        }

        if (!content) return null;

        if (isPreview) {
          const isSectionInactive = !section.active;
          return (
            <div
              key={section.id}
              id={section.id}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.parent.postMessage({ type: 'select_section', sectionId: section.id }, '*');
              }}
              className={`relative cursor-pointer transition-all duration-200 hover:ring-2 hover:ring-[#e94560] hover:ring-offset-2 group/preview-section ${
                isSectionInactive ? 'opacity-60 border-2 border-dashed border-[#e94560]/45' : ''
              }`}
            >
              <div className="absolute top-2 left-2 z-[60] bg-[#e94560] text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-md uppercase opacity-0 group-hover/preview-section:opacity-100 transition-opacity duration-200 pointer-events-none">
                {section.title || section.section_type.replace('_', ' ')} {isSectionInactive && '(Hidden)'}
              </div>
              {isSectionInactive && (
                <div className="absolute top-2 right-2 z-[60] bg-gray-900/80 text-white text-[9px] font-extrabold px-2 py-0.5 rounded shadow-md uppercase tracking-wider pointer-events-none">
                  Hidden / Inactive Section
                </div>
              )}
              {content}
            </div>
          );
        }

        return (
          <div key={section.id} id={section.id}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
