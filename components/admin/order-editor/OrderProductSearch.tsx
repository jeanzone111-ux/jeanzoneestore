import React, { useMemo, useState } from 'react';
import { Product, ProductVariant, StoreSettings } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { Plus, X, Package } from '@/components/common/Icons';
import { UnifiedSearchInput, highlightSearchMatch } from '@/components/common/UnifiedSearchInput';
import { rankProducts } from '@/lib/services/product-search/useInMemoryProductSearch';
import { toast } from 'sonner';

export interface CustomProductDraft {
  name: string;
  price: number;
  quantity: number;
  size?: string;
  color?: string;
  sku?: string;
}

interface OrderProductSearchProps {
  products: Product[];
  settings: StoreSettings;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onAddProduct: (product: Product, variant?: ProductVariant) => void;
  onAddCustomProduct?: (draft: CustomProductDraft) => void;
}

export default function OrderProductSearch({
  products,
  settings,
  searchQuery,
  setSearchQuery,
  onAddProduct,
  onAddCustomProduct,
}: OrderProductSearchProps) {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customSize, setCustomSize] = useState('');
  const [customColor, setCustomColor] = useState('');
  const [customSku, setCustomSku] = useState('');

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return rankProducts(products, searchQuery).slice(0, 50);
  }, [searchQuery, products]);

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    const price = parseFloat(customPrice);
    const quantity = Math.max(1, parseInt(customQty, 10) || 1);
    if (!name) {
      toast.error('Please enter custom product name');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Please enter a valid price');
      return;
    }
    onAddCustomProduct?.({
      name,
      price,
      quantity,
      size: customSize.trim() || undefined,
      color: customColor.trim() || undefined,
      sku: customSku.trim() || undefined,
    });
    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
    setCustomSize('');
    setCustomColor('');
    setCustomSku('');
    setShowCustomForm(false);
    toast.success(`Added custom product "${name}"`);
  };

  return (
    <div className="space-y-3 mt-2">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1">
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
                <div className="p-4 text-center text-sm text-gray-500 space-y-2">
                  <div>No catalog products found</div>
                  {onAddCustomProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomName(searchQuery.trim());
                        setSearchQuery('');
                        setShowCustomForm(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add &ldquo;{searchQuery.trim()}&rdquo; as Custom Product</span>
                    </button>
                  )}
                </div>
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

        {onAddCustomProduct && (
          <button
            type="button"
            onClick={() => setShowCustomForm(v => !v)}
            className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 h-10 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
              showCustomForm
                ? 'bg-gray-100 dark:bg-white/10 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40'
            }`}
          >
            {showCustomForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showCustomForm ? 'Close' : 'Add Custom Product'}</span>
          </button>
        )}
      </div>

      {/* Inline Custom Product Builder */}
      {showCustomForm && onAddCustomProduct && (
        <form
          onSubmit={handleSubmitCustom}
          className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/15 space-y-3 animate-in fade-in zoom-in-95 duration-200"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-300">
            <Package className="w-4 h-4" />
            <span>Add Custom Product (Not Uploaded on Website)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={customName}
                onChange={e => setCustomName(e.target.value)}
                placeholder="e.g. Custom Gift Pack / Special Article"
                className="w-full h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Price ({settings.currency_symbol}) *</label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={customPrice}
                onChange={e => setCustomPrice(e.target.value)}
                placeholder="1500"
                className="w-full h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Qty</label>
              <input
                type="number"
                min="1"
                value={customQty}
                onChange={e => setCustomQty(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Size (Optional)</label>
              <input
                type="text"
                value={customSize}
                onChange={e => setCustomSize(e.target.value)}
                placeholder="e.g. 7-8y / Medium"
                className="w-full h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">Color (Optional)</label>
              <input
                type="text"
                value={customColor}
                onChange={e => setCustomColor(e.target.value)}
                placeholder="e.g. Black / Red"
                className="w-full h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <input
              type="text"
              value={customSku}
              onChange={e => setCustomSku(e.target.value)}
              placeholder="Optional SKU / Note (e.g. CUSTOM-01)"
              className="w-full sm:w-64 h-8 px-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add to Order</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
