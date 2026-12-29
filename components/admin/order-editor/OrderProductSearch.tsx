import React, { useMemo } from 'react';
import { Product, ProductVariant, StoreSettings } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { Plus } from '@/components/common/Icons';
import { UnifiedSearchInput, highlightSearchMatch } from '@/components/common/UnifiedSearchInput';
import { rankProducts } from '@/lib/services/product-search/useInMemoryProductSearch';

interface OrderProductSearchProps {
  products: Product[];
  settings: StoreSettings;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onAddProduct: (product: Product, variant?: ProductVariant) => void;
}

export default function OrderProductSearch({
  products,
  settings,
  searchQuery,
  setSearchQuery,
  onAddProduct,
}: OrderProductSearchProps) {
  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return rankProducts(products, searchQuery).slice(0, 50);
  }, [searchQuery, products]);

  return (
    <div className="relative mt-2">
      <UnifiedSearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search products, SKU, or variants to add..."
        size="md"
        resultCount={filteredProducts.length}
      />

      {/* Search Dropdown Results */}
      {searchQuery && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg z-20 overflow-hidden max-h-80 overflow-y-auto">
          {filteredProducts.length === 0 ? (
            <div className="p-4 text-center text-sm text-gray-500">No products found</div>
          ) : (
            <div className="py-1">
              {filteredProducts.map(product => (
                <div key={product.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                  <button 
                    type="button"
                    onClick={() => onAddProduct(product)}
                    className="w-full text-left px-4 py-2.5 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 flex items-center justify-between group transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      {product.images && product.images[0] ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={product.images[0].url} className="w-8 h-8 rounded object-cover border border-gray-200 dark:border-gray-700" alt="" />
                      ) : <div className="w-8 h-8 rounded bg-gray-100 dark:bg-gray-800" />}
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300 group-hover:text-[#e94560] transition-colors">
                          {highlightSearchMatch(product.name, searchQuery)}
                        </span>
                        {product.has_variants && product.variants && product.variants.length > 0 && (
                          <span className="text-xs text-gray-400">
                            {product.variants.length} variations
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-gray-900 dark:text-white">
                        {formatPrice(product.price, settings.currency_symbol)}
                      </span>
                      <Plus className="w-4 h-4 text-gray-400 group-hover:text-indigo-600" />
                    </div>
                  </button>
                </div>
              ))}
              {filteredProducts.length > 5 && (
                <div className="px-3 py-1.5 text-[11px] text-gray-400 bg-gray-50/80 dark:bg-gray-800/80 border-t border-gray-100 dark:border-gray-800 text-center font-medium">
                  Showing {filteredProducts.length} matching products
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
