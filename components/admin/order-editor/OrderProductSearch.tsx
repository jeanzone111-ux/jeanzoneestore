import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Product, ProductVariant, StoreSettings, VariantPreset } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { getVariantPresets } from '@/lib/services/variantPresets';
import { Plus, X, Package, Loader2 } from '@/components/common/Icons';
import ColorSwatchDot from '@/components/common/ColorSwatchDot';
import { UnifiedSearchInput, highlightSearchMatch } from '@/components/common/UnifiedSearchInput';
import { rankProducts } from '@/lib/services/product-search/useInMemoryProductSearch';
import { toast } from 'sonner';

export interface CustomProductDraft {
  name: string;
  price: number;
  quantity: number;
  size?: string;
  color?: string;
  color_hex?: string;
  material?: string;
  custom_option?: string;
  custom_value?: string;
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

const ATTR_ORDER: VariantPreset['attribute'][] = ['size', 'color', 'material', 'custom'];
const ATTR_LABEL: Record<VariantPreset['attribute'], string> = {
  size: 'Size',
  color: 'Color',
  material: 'Material',
  custom: 'Custom',
};

let cachedPresets: VariantPreset[] | null = null;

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
  const [customSku, setCustomSku] = useState('');

  // Dynamic values mapped from store's real saved Variant Presets (/admin/variants)
  const [presets, setPresets] = useState<VariantPreset[]>(cachedPresets || []);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [activePresetByAttr, setActivePresetByAttr] = useState<Partial<Record<VariantPreset['attribute'], string>>>({});
  const [selectedValues, setSelectedValues] = useState<Record<VariantPreset['attribute'], string>>({
    size: '',
    color: '',
    material: '',
    custom: '',
  });
  const [selectedColorHex, setSelectedColorHex] = useState<string | undefined>(undefined);
  const [selectedCustomOption, setSelectedCustomOption] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!showCustomForm || cachedPresets) return;
    let cancelled = false;
    (async () => {
      setPresetsLoading(true);
      try {
        const data = await getVariantPresets();
        cachedPresets = data;
        if (!cancelled) setPresets(data);
      } catch (err) {
        console.error('[OrderProductSearch] failed to load variant presets:', err);
        if (!cancelled) toast.error('Could not load saved variation presets');
      } finally {
        if (!cancelled) setPresetsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showCustomForm]);

  const groupedPresets = useMemo(() => {
    const groups: Record<VariantPreset['attribute'], VariantPreset[]> = {
      size: [],
      color: [],
      material: [],
      custom: [],
    };
    for (const p of presets) {
      if (groups[p.attribute]) groups[p.attribute].push(p);
    }
    return groups;
  }, [presets]);

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return rankProducts(products, searchQuery).slice(0, 50);
  }, [searchQuery, products]);

  const handleToggleValue = (attr: VariantPreset['attribute'], label: string, hex?: string, presetName?: string) => {
    setSelectedValues((prev) => {
      const nextVal = prev[attr] === label ? '' : label;
      if (attr === 'color') {
        setSelectedColorHex(nextVal ? hex : undefined);
      }
      if (attr === 'custom') {
        setSelectedCustomOption(nextVal ? presetName : undefined);
      }
      return { ...prev, [attr]: nextVal };
    });
  };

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
    const activeCustomPreset = groupedPresets.custom.find(
      (p) => p.id === (activePresetByAttr.custom || groupedPresets.custom[0]?.id)
    );
    onAddCustomProduct?.({
      name,
      price,
      quantity,
      size: selectedValues.size.trim() || undefined,
      color: selectedValues.color.trim() || undefined,
      color_hex: selectedValues.color.trim() ? selectedColorHex : undefined,
      material: selectedValues.material.trim() || undefined,
      custom_option: selectedValues.custom.trim() ? (selectedCustomOption || activeCustomPreset?.name || 'Option') : undefined,
      custom_value: selectedValues.custom.trim() || undefined,
      sku: customSku.trim() || undefined,
    });
    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
    setCustomSku('');
    setSelectedValues({ size: '', color: '', material: '', custom: '' });
    setSelectedColorHex(undefined);
    setSelectedCustomOption(undefined);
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

      {/* Inline Custom Product Builder — Dynamic Saved Variant Presets */}
      {showCustomForm && onAddCustomProduct && (
        <form
          onSubmit={handleSubmitCustom}
          className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/15 space-y-3 animate-in fade-in zoom-in-95 duration-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-300">
              <Package className="w-4 h-4" />
              <span>Add Custom Product (Not Uploaded on Website)</span>
            </div>
            <Link
              href="/admin/variants"
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Manage Saved Variants
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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
          </div>

          {/* Universal Saved Variation Presets (Size / Color / Material / Custom) */}
          <div className="space-y-2.5 pt-1 border-t border-amber-200/70 dark:border-amber-800/40">
            {presetsLoading ? (
              <div className="flex items-center gap-2 text-xs text-gray-500 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Loading saved variation presets...</span>
              </div>
            ) : (
              ATTR_ORDER.map((attr) => {
                const attrPresets = groupedPresets[attr];
                // Always show saved attribute groups; also show Size & Color manual inputs even if store has 0 presets yet
                if (attrPresets.length === 0 && attr !== 'size' && attr !== 'color') return null;
                const activeId = activePresetByAttr[attr] || attrPresets[0]?.id;
                const activePreset = attrPresets.find((p) => p.id === activeId) || attrPresets[0];
                const currentVal = selectedValues[attr];

                return (
                  <div key={attr} className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                        {ATTR_LABEL[attr]} (Optional)
                      </span>
                      {attrPresets.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {attrPresets.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setActivePresetByAttr((prev) => ({ ...prev, [attr]: preset.id }))}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                                activePreset?.id === preset.id
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white dark:bg-[#0f0f1b] text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-amber-400'
                              }`}
                            >
                              {preset.name}
                            </button>
                          ))}
                        </div>
                      )}
                      {attrPresets.length === 1 && (
                        <span className="text-[10px] text-gray-400 font-medium">· {activePreset.name}</span>
                      )}
                    </div>

                    {activePreset && activePreset.values.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {activePreset.values.map((val) => {
                          const isSelected = currentVal === val.label;
                          return (
                            <button
                              key={`${activePreset.id}-${val.label}`}
                              type="button"
                              onClick={() => handleToggleValue(attr, val.label, val.hex, activePreset.name)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                  : 'bg-white dark:bg-[#0f0f1b] text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-indigo-400'
                              }`}
                            >
                              {attr === 'color' && (
                                <ColorSwatchDot
                                  colorName={val.label}
                                  colorHex={val.hex}
                                  size="sm"
                                />
                              )}
                              <span>{val.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <input
                      type="text"
                      value={currentVal}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSelectedValues((prev) => ({ ...prev, [attr]: v }));
                        if (attr === 'color') setSelectedColorHex(undefined);
                        if (attr === 'custom') setSelectedCustomOption(v.trim() ? activePreset?.name || 'Option' : undefined);
                      }}
                      placeholder={`Or type custom ${ATTR_LABEL[attr].toLowerCase()}...`}
                      className="w-full sm:w-64 h-8 px-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-xs font-medium text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                );
              })
            )}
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
