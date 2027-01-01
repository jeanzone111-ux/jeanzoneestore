'use client';

import React from 'react';
import { Trash2 } from '@/components/common/Icons';
import { ProductVariant } from '@/lib/types';
import { getSwatchStyle } from '@/lib/utils/swatch';

interface VariantTableRowProps {
  variant: Omit<ProductVariant, 'id' | 'product_id'>;
  idx: number;
  isSelected: boolean;
  price: string;
  comparePrice: string;
  cost?: string;
  allVariants: Omit<ProductVariant, 'id' | 'product_id'>[];
  onToggleSelect: (idx: number, checked: boolean) => void;
  handleUpdateVariant: (index: number, updates: Partial<Omit<ProductVariant, 'id' | 'product_id'>>) => void;
  handleRemoveVariant: (index: number) => void;
  handleLinkVariant: (index: number, targetIndex: number) => void;
  handleUnlinkVariant: (index: number) => void;
}

export const VariantTableRow: React.FC<VariantTableRowProps> = ({
  variant,
  idx,
  isSelected,
  price,
  comparePrice,
  cost,
  allVariants,
  onToggleSelect,
  handleUpdateVariant,
  handleRemoveVariant,
  handleLinkVariant,
  handleUnlinkVariant,
}) => {
  const label = [variant.color, variant.size, variant.material, variant.custom_value].filter(Boolean).join(' / ') || `Var ${idx + 1}`;

  return (
    <tr className={`transition-colors ${isSelected ? 'bg-[#e94560]/5 dark:bg-[#e94560]/10' : idx % 2 === 0 ? 'bg-white dark:bg-transparent' : 'bg-gray-50/40 dark:bg-white/[0.02]'} hover:bg-gray-100/60 dark:hover:bg-white/[0.04]`}>
      <td className="py-2.5 px-3">
        <div className="flex items-center justify-center min-h-[28px]">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={(e) => onToggleSelect(idx, e.target.checked)}
            className="rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] h-4 w-4 cursor-pointer"
          />
        </div>
      </td>
      <td className="py-2.5 px-3 font-semibold text-gray-900 dark:text-white">
        <div className="flex items-center gap-1.5 min-h-[28px]">
          {variant.show_image_swatch && variant.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={variant.image_url} alt="" className="h-3.5 w-3.5 rounded-full object-cover border border-gray-300 flex-shrink-0" />
          ) : variant.color_hex ? (
            <span className="h-3 w-3 rounded-full flex-shrink-0 border border-gray-300" style={getSwatchStyle(variant.color_hex)} />
          ) : null}
          <span className="truncate">{label}</span>
        </div>
      </td>
      <td className="py-2.5 px-3">
        <div className="flex items-center justify-center min-h-[28px]">
          {variant.color && (
            <div className="flex items-center gap-1 max-w-[100px] overflow-x-auto" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              {(variant.color_hex || '#888888').split(',').map((hexVal, hexIdx, hexArr) => (
                <div key={hexIdx} className="relative group h-7 w-7 rounded border border-gray-200 dark:border-gray-700 overflow-hidden shrink-0">
                  <input
                    type="color"
                    value={hexVal.trim() || '#888888'}
                    onChange={(e) => {
                      const newArr = [...hexArr];
                      newArr[hexIdx] = e.target.value;
                      handleUpdateVariant(idx, { color_hex: newArr.join(',') });
                    }}
                    className="absolute -top-[50%] -left-[50%] w-[200%] h-[200%] p-0 border-0 cursor-pointer scale-[2.5] transform-gpu outline-none bg-transparent"
                  />
                  {hexArr.length > 1 && (
                    <button type="button" onClick={() => {
                      const newArr = hexArr.filter((_, i) => i !== hexIdx);
                      handleUpdateVariant(idx, { color_hex: newArr.join(',') });
                    }} className="absolute -top-1 -right-1 hidden group-hover:flex h-3 w-3 items-center justify-center bg-red-500 text-white rounded-full text-[8px] z-10 cursor-pointer">×</button>
                  )}
                </div>
              ))}
              {(variant.color_hex || '#888888').split(',').length < 3 && (
                <button type="button" onClick={() => {
                  handleUpdateVariant(idx, { color_hex: (variant.color_hex || '#888888') + ',#ffffff' });
                }} className="h-4 w-4 rounded-full bg-gray-200 dark:bg-gray-700 text-gray-500 hover:text-gray-900 dark:hover:text-white flex items-center justify-center text-[10px] cursor-pointer" title="Add split color">+</button>
              )}
            </div>
          )}
        </div>
      </td>
      <td className="py-2 px-1.5">
        <input
          type="number"
          value={variant.price || ''}
          placeholder={price}
          onChange={(e) => handleUpdateVariant(idx, { price: parseFloat(e.target.value) || undefined })}
          className="w-full min-w-0 rounded-md border border-gray-200 dark:border-gray-700 dark:bg-[#0f0f1b]/80 px-1.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#e94560] focus:ring-1 focus:ring-[#e94560]/20 transition-all"
        />
      </td>
      <td className="py-2 px-1.5">
        <input
          type="number"
          value={variant.compare_price || ''}
          placeholder={comparePrice || '0'}
          onChange={(e) => handleUpdateVariant(idx, { compare_price: parseFloat(e.target.value) || undefined })}
          className="w-full min-w-0 rounded-md border border-gray-200 dark:border-gray-700 dark:bg-[#0f0f1b]/80 px-1.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#e94560] focus:ring-1 focus:ring-[#e94560]/20 transition-all"
        />
      </td>
      <td className="py-2 px-1.5">
        <input
          type="number"
          value={variant.cost ?? ''}
          placeholder={cost || '0'}
          onChange={(e) => handleUpdateVariant(idx, { cost: e.target.value === '' ? undefined : (parseFloat(e.target.value) || 0) })}
          className="w-full min-w-0 rounded-md border border-gray-200 dark:border-gray-700 dark:bg-[#0f0f1b]/80 px-1.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#e94560] focus:ring-1 focus:ring-[#e94560]/20 transition-all"
        />
      </td>
      <td className="py-2 px-1.5">
        <input
          type="number"
          required
          value={variant.stock}
          title={variant.stock_pool_id ? 'Shared stock: linked variants use the same number' : 'Stock'}
          onChange={(e) => handleUpdateVariant(idx, { stock: parseInt(e.target.value) || 0 })}
          className={`w-full min-w-0 rounded-md border px-1.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#e94560] focus:ring-1 focus:ring-[#e94560]/20 transition-all ${variant.stock_pool_id ? 'border-violet-300 bg-violet-50/60 dark:border-violet-700 dark:bg-violet-950/30' : 'border-gray-200 dark:border-gray-700 dark:bg-[#0f0f1b]/80'}`}
        />
        {variant.stock_pool_id ? (
          <div className="mt-1 flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-violet-600 dark:text-violet-300" title="Linked variants share this stock pool — selling either reduces both">
              Shared
            </span>
            <button
              type="button"
              onClick={() => handleUnlinkVariant(idx)}
              title="Unlink this variant so it has its own independent stock"
              className="text-[9px] font-bold text-gray-500 hover:text-red-600 dark:text-gray-400 cursor-pointer"
            >
              Unlink
            </button>
          </div>
        ) : (
          <select
            aria-label="Link stock with another variant"
            title="Link this variant to another variant's stock (same physical item in different sets share one stock pool)"
            value=""
            onChange={(e) => {
              const target = Number(e.target.value);
              if (e.target.value !== '' && Number.isInteger(target)) handleLinkVariant(idx, target);
            }}
            className="mt-1 w-full min-w-0 rounded-md border border-dashed border-gray-300 dark:border-gray-700 bg-transparent px-1 py-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400 cursor-pointer focus:outline-none focus:border-[#e94560]"
          >
            <option value="">Link stock…</option>
            {allVariants.map((ov, oi) => {
              if (oi === idx) return null;
              const label = [ov.color, ov.size, ov.material, ov.custom_value].filter(Boolean).join(' / ') || `Var ${oi + 1}`;
              return <option key={oi} value={oi}>{label}{ov.stock_pool_id ? ' (shared)' : ''}</option>;
            })}
          </select>
        )}
      </td>
      <td className="py-2 px-1.5">
        <input
          type="number"
          value={variant.inventory_threshold || 0}
          onChange={(e) => handleUpdateVariant(idx, { inventory_threshold: parseInt(e.target.value) || 0 })}
          className="w-full min-w-0 rounded-md border border-gray-200 dark:border-gray-700 dark:bg-[#0f0f1b]/80 px-1.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#e94560] focus:ring-1 focus:ring-[#e94560]/20 transition-all"
        />
      </td>
      <td className="py-2 px-1.5">
        <input
          type="text"
          value={variant.sku || ''}
          onChange={(e) => handleUpdateVariant(idx, { sku: e.target.value })}
          className="w-full min-w-0 rounded-md border border-gray-200 dark:border-gray-700 dark:bg-[#0f0f1b]/80 px-1.5 py-1.5 text-xs focus:outline-none focus:border-[#e94560] focus:ring-1 focus:ring-[#e94560]/20 transition-all"
        />
      </td>
      <td className="py-2 px-1 text-center">
        <input
          type="checkbox"
          checked={variant.active}
          onChange={(e) => handleUpdateVariant(idx, { active: e.target.checked })}
          className="rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] h-4 w-4 cursor-pointer"
        />
      </td>
      <td className="py-2 px-1 text-center">
        <button
          type="button"
          onClick={() => handleRemoveVariant(idx)}
          className="text-red-400 hover:text-red-600 p-1 cursor-pointer transition-colors"
          title="Remove variant"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </td>
    </tr>
  );
};
