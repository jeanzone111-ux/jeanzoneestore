'use client';

import React, { useState } from 'react';
import { Trash2 } from '@/components/common/Icons';

interface VariantBulkBarProps {
  selectedVariantIndices: number[];
  setSelectedVariantIndices: React.Dispatch<React.SetStateAction<number[]>>;
  handleBulkDelete: () => void;
  handleBulkUpdatePrice: (price: number) => void;
  handleBulkUpdateComparePrice: (comparePrice: number) => void;
  handleBulkUpdateCost: (cost: number) => void;
  handleBulkUpdateStock: (stock: number) => void;
  handleBulkUpdateSku: (skuPrefix: string) => void;
  handleBulkUpdateThreshold: (threshold: number) => void;
  handleBulkUpdateActive: (active: boolean) => void;
}

export const VariantBulkBar: React.FC<VariantBulkBarProps> = ({
  selectedVariantIndices,
  setSelectedVariantIndices,
  handleBulkDelete,
  handleBulkUpdatePrice,
  handleBulkUpdateComparePrice,
  handleBulkUpdateCost,
  handleBulkUpdateStock,
  handleBulkUpdateSku,
  handleBulkUpdateThreshold,
  handleBulkUpdateActive,
}) => {
  const [priceVal, setPriceVal] = useState('');
  const [compareVal, setCompareVal] = useState('');
  const [costVal, setCostVal] = useState('');
  const [stockVal, setStockVal] = useState('');
  const [skuVal, setSkuVal] = useState('');
  const [thresholdVal, setThresholdVal] = useState('');

  if (selectedVariantIndices.length === 0) return null;

  const labelCls = 'block text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1';
  const groupCls = 'flex items-center h-9 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] overflow-hidden focus-within:border-[#e94560] focus-within:ring-1 focus-within:ring-[#e94560]/20 transition-all';
  const inputCls = 'flex-1 min-w-0 h-full bg-transparent text-xs text-gray-900 dark:text-white px-2.5 focus:outline-none placeholder:text-gray-400 font-medium';
  const applyCls = 'shrink-0 h-full px-3 bg-[#e94560] hover:bg-[#d33a53] text-white text-[11px] font-bold transition-colors cursor-pointer';

  const applyNum = (raw: string, fn: (n: number) => void, clear: () => void, isInt = false) => {
    const n = isInt ? parseInt(raw, 10) : parseFloat(raw);
    if (!isNaN(n)) {
      fn(n);
      clear();
    }
  };

  return (
    <div className="bg-white dark:bg-[#16162a] p-3.5 sm:p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
      <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-gray-100 dark:border-gray-800">
        <span className="text-xs font-bold bg-[#e94560]/10 text-[#e94560] px-2.5 py-1 rounded-md border border-[#e94560]/20">
          {selectedVariantIndices.length} Selected
        </span>
        <button
          type="button"
          onClick={() => setSelectedVariantIndices([])}
          className="text-xs text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white underline font-semibold cursor-pointer"
        >
          Clear Selection
        </button>
        <button
          type="button"
          onClick={handleBulkDelete}
          className="ml-auto bg-red-50 hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-900/50 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete Selected</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div>
          <label className={labelCls}>Price</label>
          <div className={groupCls}>
            <input type="number" value={priceVal} onChange={(e) => setPriceVal(e.target.value)} placeholder="Set price" className={inputCls}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyNum(priceVal, handleBulkUpdatePrice, () => setPriceVal('')); } }} />
            <button type="button" onClick={() => applyNum(priceVal, handleBulkUpdatePrice, () => setPriceVal(''))} className={applyCls}>Apply</button>
          </div>
        </div>

        <div>
          <label className={labelCls}>Compare Price</label>
          <div className={groupCls}>
            <input type="number" value={compareVal} onChange={(e) => setCompareVal(e.target.value)} placeholder="Compare" className={inputCls}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyNum(compareVal, handleBulkUpdateComparePrice, () => setCompareVal('')); } }} />
            <button type="button" onClick={() => applyNum(compareVal, handleBulkUpdateComparePrice, () => setCompareVal(''))} className={applyCls}>Apply</button>
          </div>
        </div>

        <div>
          <label className={labelCls}>Cost Price</label>
          <div className={groupCls}>
            <input type="number" value={costVal} onChange={(e) => setCostVal(e.target.value)} placeholder="Cost price" className={inputCls}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyNum(costVal, handleBulkUpdateCost, () => setCostVal('')); } }} />
            <button type="button" onClick={() => applyNum(costVal, handleBulkUpdateCost, () => setCostVal(''))} className={applyCls}>Apply</button>
          </div>
        </div>

        <div>
          <label className={labelCls}>Stock</label>
          <div className={groupCls}>
            <input type="number" value={stockVal} onChange={(e) => setStockVal(e.target.value)} placeholder="Qty" className={inputCls}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyNum(stockVal, handleBulkUpdateStock, () => setStockVal(''), true); } }} />
            <button type="button" onClick={() => applyNum(stockVal, handleBulkUpdateStock, () => setStockVal(''), true)} className={applyCls}>Apply</button>
          </div>
        </div>

        <div>
          <label className={labelCls}>Alert</label>
          <div className={groupCls}>
            <input type="number" value={thresholdVal} onChange={(e) => setThresholdVal(e.target.value)} placeholder="Min stock" className={inputCls}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyNum(thresholdVal, handleBulkUpdateThreshold, () => setThresholdVal(''), true); } }} />
            <button type="button" onClick={() => applyNum(thresholdVal, handleBulkUpdateThreshold, () => setThresholdVal(''), true)} className={applyCls}>Apply</button>
          </div>
        </div>

        <div>
          <label className={labelCls}>SKU Prefix</label>
          <div className={groupCls}>
            <input type="text" value={skuVal} onChange={(e) => setSkuVal(e.target.value)} placeholder="Prefix" className={inputCls}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleBulkUpdateSku(skuVal.trim()); setSkuVal(''); } }} />
            <button type="button" onClick={() => { handleBulkUpdateSku(skuVal.trim()); setSkuVal(''); }} className={applyCls}>Apply</button>
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>Status</label>
          <div className="grid grid-cols-2 gap-2 h-9">
            <button
              type="button"
              onClick={() => handleBulkUpdateActive(true)}
              className="h-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
            >
              Activate
            </button>
            <button
              type="button"
              onClick={() => handleBulkUpdateActive(false)}
              className="h-full bg-slate-600 hover:bg-slate-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
            >
              Deactivate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
