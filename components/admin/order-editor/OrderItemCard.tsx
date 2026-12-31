import React from 'react';
import { CartItem, StoreSettings } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { getItemVariant, getItemImageUrl } from '@/lib/utils/formatVariant';
import { sortBySizeLabel } from '@/lib/utils/sortVariantSizes';
import { Trash2 } from '@/components/common/Icons';
import ColorSwatchDot from '@/components/common/ColorSwatchDot';

import TableThumbnail from '@/components/admin/TableThumbnail';

interface OrderItemCardProps {
  item: CartItem & { _isNew?: boolean; _isCustom?: boolean; _adjustMode?: 'discount' | 'extra' };
  idx: number;
  settings: StoreSettings;
  onItemDiscountChange: (idx: number, type: 'fixed' | 'percent', value: number, mode?: 'discount' | 'extra') => void;
  onQuantityChange: (idx: number, qty: number) => void;
  onRemoveItem: (idx: number) => void;
  onSelectOption: (idx: number, type: 'color' | 'size' | 'material' | 'customValue', value: string) => void;
  onPreviewImage?: (url: string) => void;
}

export default function OrderItemCard({
  item,
  idx,
  settings,
  onItemDiscountChange,
  onQuantityChange,
  onRemoveItem,
  onSelectOption,
  onPreviewImage,
}: OrderItemCardProps) {
  const variantDetails = getItemVariant(item);
  const variantStr = variantDetails.summary;

  const displayImage = getItemImageUrl(item);

  return (
    <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-[#16162a] shadow-xs">
      {/* Top: image + name + variants */}
      <div className="flex items-start gap-3">
        <TableThumbnail
          url={displayImage || null}
          alt={item.product?.name || 'Product'}
          onPreview={(url) => onPreviewImage?.(url)}
          className="h-14 w-14 rounded-xl flex-shrink-0"
          quantity={item.quantity}
        />
        
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2">
            <h4 className="text-sm font-bold text-gray-900 dark:text-white line-clamp-2">
              {item.product.name}
            </h4>
            {item._isNew && (
              <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400">
                NEW
              </span>
            )}
            {(item._isCustom || item.product?.id?.startsWith('custom-')) && (
              <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                CUSTOM
              </span>
            )}
          </div>
          {item.product.has_variants && item.product.variants && item.product.variants.length > 0 ? (
            <div className="mt-2.5 space-y-2.5">
              {/* Color Group (Real visual color swatch dot/thumbnail + stock state) */}
              {(() => {
                const activeVariants = item.product.variants || [];
                const colors = Array.from(new Set(activeVariants.map(v => v.color).filter(Boolean))) as string[];
                if (colors.length === 0) return null;
                return (
                  <div>
                    <div className="text-[10.5px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-1">
                      Color{item.selected_variant?.color ? `: ${item.selected_variant.color}` : ''}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {colors.map(color => {
                        const isSelected = item.selected_variant?.color === color;
                        const matchingVars = activeVariants.filter(v => v.color === color);
                        const hasStock = matchingVars.some(v => (v.stock ?? 0) > 0);
                        const sampleVar = matchingVars.find(v => v.image_url) || matchingVars[0];
                        return (
                          <button
                            key={color}
                            type="button"
                            onClick={() => onSelectOption(idx, 'color', color)}
                            title={hasStock ? color : `${color} (Out of stock)`}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border font-semibold transition-all cursor-pointer touch-manipulation active:scale-95 ${
                              isSelected
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs ring-2 ring-indigo-600/20'
                                : hasStock
                                ? 'bg-white dark:bg-[#16162a] border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-indigo-400'
                                : 'bg-gray-50 dark:bg-white/5 border-dashed border-gray-300 dark:border-gray-700 text-gray-400 line-through'
                            }`}
                          >
                            <ColorSwatchDot
                              colorName={color}
                              colorHex={sampleVar?.color_hex}
                              imageUrl={sampleVar?.image_url}
                              size="sm"
                              outOfStock={!hasStock}
                            />
                            <span>{color}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Size Group (Naturally sorted + live stock count & OOS indicator) */}
              {(() => {
                const activeVariants = item.product.variants || [];
                const rawSizes = Array.from(new Set(activeVariants.map(v => v.size).filter(Boolean))) as string[];
                if (rawSizes.length === 0) return null;
                const sizes = sortBySizeLabel(rawSizes, (s) => s);
                const selColor = item.selected_variant?.color;
                return (
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10.5px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                        Size{item.selected_variant?.size ? `: ${item.selected_variant.size}` : ''}
                      </span>
                      {typeof item.selected_variant?.stock === 'number' && (
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                            item.selected_variant.stock <= 0
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                              : item.selected_variant.stock <= 5
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          }`}
                        >
                          {item.selected_variant.stock <= 0 ? 'Out of stock' : `Stock: ${item.selected_variant.stock}`}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {sizes.map(size => {
                        const isSelected = item.selected_variant?.size === size;
                        const matchingVar =
                          activeVariants.find(v => v.size === size && (!selColor || v.color === selColor)) ||
                          activeVariants.find(v => v.size === size);
                        const hasStock = (matchingVar?.stock ?? 0) > 0;
                        return (
                          <button
                            key={size}
                            type="button"
                            onClick={() => onSelectOption(idx, 'size', size)}
                            title={hasStock ? `${size} (Stock: ${matchingVar?.stock ?? 0})` : `${size} (Out of stock)`}
                            className={`px-2.5 py-1 text-xs rounded-lg border font-semibold transition-all cursor-pointer touch-manipulation active:scale-95 ${
                              isSelected
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs ring-2 ring-indigo-600/20'
                                : hasStock
                                ? 'bg-white dark:bg-[#16162a] border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-indigo-400'
                                : 'bg-gray-50 dark:bg-white/5 border-dashed border-gray-300 dark:border-gray-700 text-gray-400 line-through'
                            }`}
                          >
                            {size}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Material Group */}
              {(() => {
                const activeVariants = item.product.variants || [];
                const materials = Array.from(new Set(activeVariants.map(v => v.material).filter(Boolean))) as string[];
                if (materials.length === 0) return null;
                return (
                  <div>
                    <div className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-1">Material</div>
                    <div className="flex flex-wrap gap-1.5">
                      {materials.map(mat => {
                        const isSelected = item.selected_variant?.material === mat;
                        return (
                          <button
                            key={mat}
                            type="button"
                            onClick={() => onSelectOption(idx, 'material', mat)}
                            className={`px-2.5 py-1 text-xs rounded-md border font-medium transition-colors cursor-pointer ${
                              isSelected 
                                ? 'bg-indigo-600 border-indigo-600 text-white font-bold' 
                                : 'bg-white dark:bg-[#16162a] border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-indigo-400'
                            }`}
                          >
                            {mat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Custom Option Group */}
              {(() => {
                const activeVariants = item.product.variants || [];
                const customOptionName = activeVariants[0]?.custom_option;
                const customValues = Array.from(new Set(activeVariants.map(v => v.custom_value).filter(Boolean))) as string[];
                if (customValues.length === 0) return null;
                return (
                  <div>
                    <div className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-1">{customOptionName || 'Custom Option'}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {customValues.map(val => {
                        const isSelected = item.selected_variant?.custom_value === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onSelectOption(idx, 'customValue', val)}
                            className={`px-2.5 py-1 text-xs rounded-md border font-medium transition-colors cursor-pointer ${
                              isSelected 
                                ? 'bg-indigo-600 border-indigo-600 text-white font-bold' 
                                : 'bg-white dark:bg-[#16162a] border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-indigo-400'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : variantStr && (
            <p className="text-xs text-gray-500 font-medium mt-0.5">
              {variantStr}
            </p>
          )}
          {!item.product.has_variants && (
            <p className="text-xs text-gray-500 mt-1 font-semibold">
              {formatPrice(item.unit_price, settings.currency_symbol)}
            </p>
          )}
        </div>
      </div>

      {/* Bottom: Item Discount / + Extra Amount + qty + price + delete */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between w-full mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 gap-3">
        {(() => {
          const adjustMode: 'discount' | 'extra' =
            item._adjustMode || ((item.discount_amount || 0) < 0 ? 'extra' : 'discount');
          const absVal = Math.abs(item.discount_value || (item.discount_amount ? Math.abs(item.discount_amount) : 0));
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-gray-50 dark:bg-gray-800">
                <button
                  type="button"
                  onClick={() => onItemDiscountChange(idx, item.discount_type || 'fixed', absVal, 'discount')}
                  className={`px-2 py-1 text-[10px] font-extrabold uppercase cursor-pointer transition-colors ${
                    adjustMode === 'discount'
                      ? 'bg-rose-600 text-white'
                      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400'
                  }`}
                >
                  − Disc
                </button>
                <button
                  type="button"
                  onClick={() => onItemDiscountChange(idx, item.discount_type || 'fixed', absVal, 'extra')}
                  className={`px-2 py-1 text-[10px] font-extrabold uppercase cursor-pointer transition-colors ${
                    adjustMode === 'extra'
                      ? 'bg-emerald-600 text-white'
                      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400'
                  }`}
                >
                  + Extra
                </button>
              </div>
              <select
                value={item.discount_type || 'fixed'}
                onChange={e => onItemDiscountChange(idx, e.target.value as 'fixed' | 'percent', absVal, adjustMode)}
                className="text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded p-1 cursor-pointer"
              >
                <option value="fixed">{settings.currency_symbol}</option>
                <option value="percent">%</option>
              </select>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={absVal || ''}
                onChange={e => onItemDiscountChange(idx, item.discount_type || 'fixed', Math.max(0, parseFloat(e.target.value) || 0), adjustMode)}
                className="w-16 text-right px-2 py-1 text-xs bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-700 rounded font-semibold focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          );
        })()}

        <div className="flex items-center gap-4 self-end sm:self-auto">
          <div className="flex items-center border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
            <button 
              type="button"
              onClick={() => onQuantityChange(idx, item.quantity - 1)}
              className="h-8 w-8 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-white/5 text-gray-500 font-medium text-base cursor-pointer"
            >−</button>
            <div className="h-8 flex items-center justify-center text-sm font-bold border-x border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-white/5 w-10">
              {item.quantity}
            </div>
            <button 
              type="button"
              onClick={() => onQuantityChange(idx, item.quantity + 1)}
              className="h-8 w-8 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-white/5 text-gray-500 font-medium text-base cursor-pointer"
            >+</button>
          </div>
        
          <div className="flex items-center gap-3">
            <div className="text-right">
              {item.discount_amount && item.discount_amount > 0 ? (
                <>
                  <div className="text-[10px] text-gray-400 line-through">
                    {formatPrice(item.unit_price * item.quantity, settings.currency_symbol)}
                  </div>
                  <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
                    {formatPrice(item.total, settings.currency_symbol)}
                  </div>
                </>
              ) : item.discount_amount && item.discount_amount < 0 ? (
                <>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                    +{formatPrice(Math.abs(item.discount_amount), settings.currency_symbol)} extra
                  </div>
                  <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    {formatPrice(item.total, settings.currency_symbol)}
                  </div>
                </>
              ) : (
                <div className="text-sm font-bold text-gray-900 dark:text-white">
                  {formatPrice(item.total, settings.currency_symbol)}
                </div>
              )}
            </div>
            <button 
              type="button"
              onClick={() => onRemoveItem(idx)}
              className="min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:p-2 flex items-center justify-center text-gray-400 hover:text-red-500 transition-colors rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 cursor-pointer"
              title="Remove Item"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
