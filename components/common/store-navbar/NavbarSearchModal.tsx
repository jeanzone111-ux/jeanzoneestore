'use client';

import React from 'react';
import Link from 'next/link';
import { Search, X } from '@/components/common/Icons';
import { Product, StoreSettings, NavigationItem } from '@/lib/types';
import { Modal } from '@/components/common/Modal';
import { getEffectiveProductPrice } from '@/lib/utils/productPrice';
import { usePrefetchOnIntent } from '@/lib/hooks/useIntentPrefetch';
import { getIntentProps } from '@/components/store/product-card/hooks/useProductOpenIntent';
import type { useRouter } from 'next/navigation';

interface NavbarSearchModalProps {
  mounted: boolean;
  searchOpen: boolean;
  isAdmin: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  setSearchOpen: (open: boolean) => void;
  handleCloseSearch: () => void;
  products: Product[];
  loading: boolean;
  loadError?: boolean;
  retryLoadProducts?: () => void;
  suggestions: Product[];
  showSuggestions: boolean;
  setShowSuggestions: (show: boolean) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  settings?: StoreSettings;
  router: ReturnType<typeof useRouter>;
}

/** Flatten the navigation menu into a single list of collection/category entries. */
function flattenNav(items: NavigationItem[] = [], acc: NavigationItem[] = []): NavigationItem[] {
  for (const item of items) {
    if (item?.label && item?.url) acc.push(item);
    if (item.children && item.children.length > 0) flattenNav(item.children, acc);
  }
  return acc;
}

/** Highlight matched query characters in search suggestions for instant visual scanning. */
function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const words = q.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return text;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(re);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-[#e94560]/12 text-[#e94560] font-extrabold rounded-[3px] px-0.5">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/** Find the first variant field (color/size/material/sku) that matches the query — for an inline hint. */
function matchedVariantHint(product: Product, q: string): string | null {
  if (!q || !product.variants) return null;
  for (const v of product.variants) {
    if (!v.active) continue;
    if (v.color && v.color.toLowerCase().includes(q)) return v.color;
    if (v.size && v.size.toLowerCase().includes(q)) return `Size ${v.size}`;
    if (v.material && v.material.toLowerCase().includes(q)) return v.material;
    if (v.sku && v.sku.toLowerCase().includes(q)) return `SKU ${v.sku}`;
    if (v.custom_value && v.custom_value.toLowerCase().includes(q)) return v.custom_value;
  }
  return null;
}

export default function NavbarSearchModal({
  mounted,
  searchOpen,
  isAdmin,
  searchQuery,
  setSearchQuery,
  setSearchOpen,
  handleCloseSearch,
  products,
  loading,
  loadError = false,
  retryLoadProducts,
  suggestions,
  showSuggestions,
  setShowSuggestions,
  searchInputRef,
  settings,
  router,
}: NavbarSearchModalProps) {
  // Warm a product route as soon as the shopper shows intent on a result, so
  // tapping it opens instantly instead of waiting for a cold RSC roundtrip.
  const prefetchProduct = usePrefetchOnIntent();

  if (!mounted || isAdmin) return null;

  const q = searchQuery.toLowerCase().trim();
  const hasQuery = q.length > 0;

  // Collections & Categories come from the already-loaded navigation menu (no extra DB reads).
  const allNav = flattenNav(settings?.navigation_menu ?? []);
  const navMatches = hasQuery
    ? allNav.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 5)
    : [];

  const hasResults = navMatches.length > 0 || suggestions.length > 0;

  // Popular searches: admin-configured, else real top-level collections/categories (never hardcoded fashion terms).
  const popularTerms = settings?.popular_searches
    ? settings.popular_searches.split(',').map((s) => s.trim()).filter(Boolean)
    : (settings?.navigation_menu ?? []).map((i) => i.label).filter(Boolean).slice(0, 6);

  const goToShop = () => {
    setShowSuggestions(false);
    setSearchOpen(false);
    router.push(`/shop?search=${encodeURIComponent(searchQuery)}`, { scroll: true });
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
      window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }), 80);
    }
  };

  const sectionLabel = 'text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500';

  // Shared overlay system (RULE MODAL1) — smooth open/close + scroll-lock + ESC.
  // Top-aligned (self-start) to keep the familiar search-under-header position.
  return (
    <Modal
      open={searchOpen}
      onClose={handleCloseSearch}
      variant="center"
      size="md"
      showClose={false}
      ariaLabel="Search"
      className="!rounded-3xl self-start mt-16 sm:mt-24"
    >
      {/* Modern single-pill search header (fixed) */}
      <div className="p-4 sm:p-5 pb-3.5 border-b border-gray-100 dark:border-gray-800/70 shrink-0">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#e94560]/10 text-[#e94560]">
              <Search className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-sm font-black tracking-tight text-gray-900 dark:text-white">
              Search Store
            </h3>
          </div>
          <button
            type="button"
            onClick={handleCloseSearch}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 dark:bg-white/5 text-gray-500 hover:text-gray-800 dark:hover:text-white transition-colors cursor-pointer"
            title="Close"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sleek unified search pill — auto-focuses keyboard immediately */}
        <div
          onClick={() => searchInputRef.current?.focus()}
          className="flex items-center gap-2 rounded-2xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/90 dark:bg-[#0f0f1b] pl-3.5 pr-1.5 py-1.5 focus-within:border-[#e94560] focus-within:bg-white dark:focus-within:bg-[#16162a] focus-within:ring-4 focus-within:ring-[#e94560]/10 transition-all duration-200"
        >
          <Search className="h-4 w-4 text-gray-400 shrink-0 pointer-events-none" aria-hidden="true" />
          <input
            ref={searchInputRef}
            data-autofocus
            autoFocus
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                e.preventDefault();
                goToShop();
              }
            }}
            placeholder="Search products, sizes, colors..."
            className="w-full min-w-0 bg-transparent py-2 text-base sm:text-sm font-semibold text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSearchQuery('');
                searchInputRef.current?.focus();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full text-gray-400 hover:bg-gray-200/70 dark:hover:bg-white/10 hover:text-gray-700 dark:hover:text-gray-200 transition-colors cursor-pointer shrink-0"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (searchQuery.trim()) goToShop();
              else searchInputRef.current?.focus();
            }}
            className="rounded-xl bg-[#e94560] hover:bg-[#d8344f] h-9 px-3.5 flex items-center justify-center gap-1.5 text-white text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer shrink-0"
            title="Search"
            aria-label="Search"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
          </button>
        </div>
      </div>

      {/* Scrollable body — results are never cut off */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
        {/* Empty state: popular searches + recommended */}
        {!hasQuery && (
          <div className="space-y-6">
            {popularTerms.length > 0 && (
              <div className="space-y-3">
                <span className={sectionLabel}>Popular Searches</span>
                <div className="flex flex-wrap gap-2">
                  {popularTerms.map((term) => (
                    <button
                      key={term}
                      onClick={() => {
                        setSearchQuery(term);
                        setShowSuggestions(true);
                        searchInputRef.current?.focus();
                      }}
                      className="px-3.5 py-1.5 bg-gray-50 dark:bg-gray-800 hover:bg-[#e94560] hover:text-white dark:hover:bg-[#e94560] text-gray-600 dark:text-gray-300 text-xs font-semibold rounded-xl transition-all cursor-pointer"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {products.length > 0 && (
              <div className="space-y-3">
                <span className={sectionLabel}>Recommended For You</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {products
                    .filter((p) => p.is_featured)
                    .concat(products.filter((p) => !p.is_featured))
                    .slice(0, 4)
                    .map((product) => {
                      const primaryImage = product.images?.find((img) => img.is_primary) || product.images?.[0];
                      const { price, comparePrice, hasPriceRange } = getEffectiveProductPrice(product, settings);
                      const currencySymbol = settings?.currency_symbol || 'Rs.';
                      const onSale = Boolean(comparePrice && comparePrice > price);
                      return (
                        <Link
                          key={product.id}
                          href={`/product/${product.slug}`}
                          {...getIntentProps(() => prefetchProduct(`/product/${product.slug}`))}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-gray-50 dark:hover:bg-[#1d1d36] border border-transparent hover:border-gray-100 dark:hover:border-gray-800 transition-colors cursor-pointer group"
                        >
                          <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800">
                            {primaryImage ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={primaryImage.url} alt={product.name} className="h-full w-full object-cover" />
                            ) : (
                              <div className="h-full w-full flex items-center justify-center text-[10px] text-gray-400">No Img</div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h4 className="text-[13px] font-semibold tracking-[-0.01em] text-gray-900 dark:text-white truncate group-hover:text-[#e94560] transition-colors">
                              {highlightMatch(product.name, searchQuery)}
                            </h4>
                            <p className="text-[10px] font-black text-gray-900 dark:text-white mt-0.5 flex items-baseline gap-1.5 flex-wrap">
                              <span>
                                {hasPriceRange ? 'From ' : ''}{currencySymbol} {Math.round(price).toLocaleString()}
                              </span>
                              {onSale && (
                                <span className="text-[9px] font-semibold line-through text-gray-400">
                                  {currencySymbol} {Math.round(comparePrice!).toLocaleString()}
                                </span>
                              )}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Query results — grouped and labeled by type */}
        {hasQuery && showSuggestions && (
          <div className="space-y-5">
            {loading ? (
              <div className="px-4 py-8 text-xs text-gray-500 dark:text-gray-400 flex flex-col items-center justify-center gap-3">
                <div className="w-6 h-6 rounded-full border-2 border-[#e94560] border-t-transparent animate-spin" />
                <span className="font-semibold">Searching shop...</span>
              </div>
            ) : loadError && !hasResults ? (
              <div className="px-4 py-8 text-center space-y-2.5">
                <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">
                  Could not load live product suggestions
                </p>
                <div className="flex items-center justify-center gap-2">
                  {retryLoadProducts && (
                    <button
                      type="button"
                      onClick={retryLoadProducts}
                      className="px-3.5 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-xs font-bold text-gray-800 dark:text-gray-200 transition-colors cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={goToShop}
                    className="px-3.5 py-1.5 rounded-xl bg-[#e94560] hover:bg-[#d8344f] text-xs font-bold text-white transition-colors cursor-pointer"
                  >
                    Search in Shop
                  </button>
                </div>
              </div>
            ) : hasResults ? (
              <>
                {/* Collections & Categories */}
                {navMatches.length > 0 && (
                  <div className="space-y-1.5">
                    <div className={sectionLabel}>Collections &amp; Categories ({navMatches.length})</div>
                    {navMatches.map((item) => (
                      <Link
                        key={item.id}
                        href={item.url}
                        onClick={() => setSearchOpen(false)}
                        className="flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer group"
                      >
                        <div className="h-9 w-9 flex-shrink-0 rounded-xl bg-[#e94560]/10 text-[#e94560] flex items-center justify-center">
                          <Search className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-gray-900 dark:text-white truncate group-hover:text-[#e94560] transition-colors">
                            {highlightMatch(item.label, searchQuery)}
                          </h4>
                          <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">Collection / Category</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}

                {/* Products (with variation hints) */}
                {suggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className={sectionLabel}>Products ({suggestions.length})</div>
                    {suggestions.map((product) => {
                      const primaryImage = product.images.find((img) => img.is_primary) || product.images[0];
                      const variantHint = matchedVariantHint(product, q);
                      const { price, comparePrice, hasPriceRange } = getEffectiveProductPrice(product, settings);
                      const currencySymbol = settings?.currency_symbol || 'Rs.';
                      const onSale = Boolean(comparePrice && comparePrice > price);
                      return (
                        <Link
                          key={product.id}
                          href={`/product/${product.slug}`}
                          {...getIntentProps(() => prefetchProduct(`/product/${product.slug}`))}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer group"
                        >
                          <div className="relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-100 dark:border-gray-800">
                            {primaryImage ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={primaryImage.url} alt={product.name} className="h-full w-full object-cover" />
                            ) : (
                              <div className="h-full w-full flex items-center justify-center text-[10px] text-gray-400">No Img</div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h4 className="text-[13px] font-semibold tracking-[-0.01em] text-gray-900 dark:text-white truncate group-hover:text-[#e94560] transition-colors">
                              {highlightMatch(product.name, searchQuery)}
                            </h4>
                            <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span>{product.category?.name || 'Uncategorized'}</span>
                              {variantHint && (
                                <span className="uppercase font-mono bg-[#e94560]/10 text-[#e94560] px-1 rounded">{variantHint}</span>
                              )}
                            </p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <span className="text-xs font-black text-gray-900 dark:text-white block">
                              {hasPriceRange ? 'From ' : ''}{currencySymbol} {Math.round(price).toLocaleString()}
                            </span>
                            {onSale && (
                              <span className="text-[10px] font-medium line-through text-gray-400 block">
                                {currencySymbol} {Math.round(comparePrice!).toLocaleString()}
                              </span>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}

                <button
                  onClick={goToShop}
                  className="w-full text-center text-xs font-black text-[#e94560] hover:underline py-2 cursor-pointer"
                >
                  View all results for &ldquo;{searchQuery}&rdquo;
                </button>
              </>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">No results found</p>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1">
                  Try another product, collection, category, variant, or color
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
