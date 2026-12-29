'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getCategories } from '@/lib/services/categories';
import { getProductsPickerAdminAction } from '@/lib/services/products/actions';
import { UnifiedSearchInput, highlightSearchMatch } from '@/components/common/UnifiedSearchInput';
import { Sparkles, X, Check, Loader2 } from '@/components/common/Icons';

interface CategoryOption {
  id: string;
  name: string;
  slug?: string;
}

interface ProductOption {
  id: string;
  name: string;
  slug?: string;
  price?: number;
  stock?: number;
  image_url?: string | null;
}

interface AssistantSpotlightPickerProps {
  spotlightCategoryIds: string[];
  spotlightProductIds: string[];
  onChangeCategories: (ids: string[]) => void;
  onChangeProducts: (ids: string[]) => void;
}

export default function AssistantSpotlightPicker({
  spotlightCategoryIds,
  spotlightProductIds,
  onChangeCategories,
  onChangeProducts,
}: AssistantSpotlightPickerProps) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [catQuery, setCatQuery] = useState('');
  const [prodQuery, setProdQuery] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [cats, prods] = await Promise.all([
          getCategories().catch(() => []),
          getProductsPickerAdminAction().catch(() => []),
        ]);
        if (!active) return;
        setCategories(
          (cats || []).map((c: { id: string; name: string; slug?: string }) => ({
            id: String(c.id),
            name: String(c.name || ''),
            slug: c.slug,
          }))
        );
        setProducts(
          (prods || []).map((p) => ({
            id: String(p.id || ''),
            name: String(p.name || ''),
            slug: p.slug,
            price: typeof p.price === 'number' ? p.price : undefined,
            stock: typeof p.stock === 'number' ? p.stock : undefined,
            image_url: p.images?.[0]?.url || null,
          }))
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const catSet = useMemo(() => new Set(spotlightCategoryIds), [spotlightCategoryIds]);
  const prodSet = useMemo(() => new Set(spotlightProductIds), [spotlightProductIds]);

  const filteredCats = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    if (!q) return categories.slice(0, 12);
    return categories.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 16);
  }, [categories, catQuery]);

  const filteredProds = useMemo(() => {
    const q = prodQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 12);
    return products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 18);
  }, [products, prodQuery]);

  const toggleCat = (id: string) => {
    if (catSet.has(id)) onChangeCategories(spotlightCategoryIds.filter((x) => x !== id));
    else onChangeCategories([...spotlightCategoryIds, id]);
  };

  const toggleProd = (id: string) => {
    if (prodSet.has(id)) onChangeProducts(spotlightProductIds.filter((x) => x !== id));
    else onChangeProducts([...spotlightProductIds, id]);
  };

  const selectedCats = categories.filter((c) => catSet.has(c.id));
  const selectedProds = products.filter((p) => prodSet.has(p.id));

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-5 shadow-2xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold text-gray-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#e94560]" />
            <span>AI Priority Spotlight (Categories &amp; Products)</span>
          </h2>
          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
            Highlight categories or articles you want the AI to prioritize on broad/random queries (<strong>Best Sellers</strong>, <strong>Most Selling</strong>, <strong>New Arrivals</strong>, <strong>Recommend</strong>) — combined with high stock &amp; available variations. Specific customer searches always stay 100% universal across your entire store.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs font-bold text-gray-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading store categories &amp; products...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 1. Priority Categories Picker */}
          <div className="p-3.5 rounded-xl border border-gray-200/90 bg-gray-50/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-gray-800">
                Priority Categories ({spotlightCategoryIds.length})
              </span>
              {spotlightCategoryIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeCategories([])}
                  className="text-[11px] font-bold text-gray-400 hover:text-red-500 cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {selectedCats.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedCats.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-900 text-white text-[11px] font-bold"
                  >
                    <span>{c.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleCat(c.id)}
                      aria-label={`Remove ${c.name}`}
                      className="hover:text-red-300 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <UnifiedSearchInput
              value={catQuery}
              onChange={setCatQuery}
              placeholder="Search categories to highlight..."
              resultCount={catQuery ? filteredCats.length : undefined}
            />

            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              {filteredCats.map((c) => {
                const isSel = catSet.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCat(c.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold transition-all cursor-pointer active:scale-[0.99] ${
                      isSel
                        ? 'bg-[#e94560]/10 text-[#e94560] border border-[#e94560]/30 font-bold'
                        : 'bg-white hover:bg-gray-100 text-gray-700 border border-gray-200/70'
                    }`}
                  >
                    <span className="truncate">{highlightSearchMatch(c.name, catQuery)}</span>
                    {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
              {filteredCats.length === 0 && (
                <div className="text-[11px] text-gray-400 text-center py-3">No matching categories</div>
              )}
            </div>
          </div>

          {/* 2. Priority Products Picker */}
          <div className="p-3.5 rounded-xl border border-gray-200/90 bg-gray-50/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-gray-800">
                Priority Articles ({spotlightProductIds.length})
              </span>
              {spotlightProductIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeProducts([])}
                  className="text-[11px] font-bold text-gray-400 hover:text-red-500 cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {selectedProds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedProds.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#e94560] text-white text-[11px] font-bold max-w-full"
                  >
                    <span className="truncate max-w-[200px]">{p.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleProd(p.id)}
                      aria-label={`Remove ${p.name}`}
                      className="hover:text-black/60 cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <UnifiedSearchInput
              value={prodQuery}
              onChange={setProdQuery}
              placeholder="Search products/articles to highlight..."
              resultCount={prodQuery ? filteredProds.length : undefined}
            />

            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              {filteredProds.map((p) => {
                const isSel = prodSet.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProd(p.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold transition-all cursor-pointer active:scale-[0.99] ${
                      isSel
                        ? 'bg-[#e94560]/10 text-[#e94560] border border-[#e94560]/30 font-bold'
                        : 'bg-white hover:bg-gray-100 text-gray-700 border border-gray-200/70'
                    }`}
                  >
                    <span className="truncate flex-1">{highlightSearchMatch(p.name, prodQuery)}</span>
                    <span className="shrink-0 flex items-center gap-1.5 text-[10px] text-gray-500 font-bold">
                      {typeof p.price === 'number' && <span>Rs.{p.price.toLocaleString()}</span>}
                      {isSel && <Check className="w-3.5 h-3.5 text-[#e94560]" />}
                    </span>
                  </button>
                );
              })}
              {filteredProds.length === 0 && (
                <div className="text-[11px] text-gray-400 text-center py-3">No matching articles</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
