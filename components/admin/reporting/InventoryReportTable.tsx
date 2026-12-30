'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Package,
  Download,
  ChevronDown,
  ChevronRight,
  ExternalLink,
} from '@/components/common/Icons';
import { formatPrice } from '@/lib/utils/whatsapp';
import { UnifiedSearchInput } from '@/components/common/UnifiedSearchInput';
import { compareSizeLabels } from '@/lib/utils/sortVariantSizes';
import { getOptimizedImageUrl } from '@/lib/utils/imageUrl';
import { Product } from '@/lib/types';
import { InventoryItem } from './types';

interface InventoryReportTableProps {
  inventoryData: InventoryItem[];
  products?: Product[];
  currencySymbol: string;
}

type StockFilter = 'all' | 'in' | 'low' | 'out';
type SortKey = 'sale' | 'cost' | 'profit' | 'stock' | 'name';

const PAGE = 25;

export default function InventoryReportTable({
  inventoryData,
  products = [],
  currencySymbol,
}: InventoryReportTableProps) {
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('sale');
  const [visible, setVisible] = useState(PAGE);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const enriched = useMemo(() => {
    return inventoryData.map((item) => {
      const prod = productMap.get(item.id);
      const firstImg = prod?.images?.[0];
      const thumbRaw = typeof firstImg === 'string' ? firstImg : firstImg?.url || '';
      const thumb = thumbRaw ? getOptimizedImageUrl(thumbRaw, 120, 80) : '';
      const categoryName = prod?.category?.name || '';

      // Group variant stocks by size (or label) & sort naturally (NB -> Months -> Years -> Alpha -> Numeric)
      const sizeStockMap = new Map<string, number>();
      const rawVariants = Array.isArray(prod?.variants) ? prod!.variants : [];
      for (const v of rawVariants) {
        const sizeLabel = (v.size || v.color || v.sku || 'Standard').trim();
        sizeStockMap.set(sizeLabel, (sizeStockMap.get(sizeLabel) || 0) + Number(v.stock || 0));
      }
      const sizePills = Array.from(sizeStockMap.entries())
        .sort(([a], [b]) => compareSizeLabels(a, b))
        .map(([label, qty]) => ({ label, qty }));

      const sortedVariants = [...rawVariants].sort((a, b) =>
        compareSizeLabels(a.size || a.color || '', b.size || b.color || '')
      );

      return {
        ...item,
        thumb,
        categoryName,
        sizePills,
        sortedVariants,
        slug: prod?.slug || '',
      };
    });
  }, [inventoryData, productMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = enriched.filter((i) => {
      if (q) {
        const hay = `${i.name} ${i.sku || ''} ${i.categoryName} ${i.sizePills.map((s) => s.label).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (stockFilter === 'in' && i.stockUnits <= 0) return false;
      if (stockFilter === 'out' && i.stockUnits > 0) return false;
      if (stockFilter === 'low' && !i.lowStock) return false;
      return true;
    });
    list = [...list].sort((a, b) => {
      if (sortKey === 'name') return a.name.localeCompare(b.name);
      if (sortKey === 'cost') return b.costValue - a.costValue;
      if (sortKey === 'profit') return b.potentialProfit - a.potentialProfit;
      if (sortKey === 'stock') return b.stockUnits - a.stockUnits;
      return b.saleValue - a.saleValue;
    });
    return list;
  }, [enriched, query, stockFilter, sortKey]);

  const shown = filtered.slice(0, visible);
  const hasMore = visible < filtered.length;

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, i) => ({
          stock: acc.stock + i.stockUnits,
          cost: acc.cost + i.costValue,
          sale: acc.sale + i.saleValue,
          profit: acc.profit + i.potentialProfit,
          lowCount: acc.lowCount + (i.lowStock ? 1 : 0),
          outCount: acc.outCount + (i.stockUnits <= 0 ? 1 : 0),
        }),
        { stock: 0, cost: 0, sale: 0, profit: 0, lowCount: 0, outCount: 0 }
      ),
    [filtered]
  );

  const handleExportCsv = () => {
    const headers = ['Product', 'Category', 'SKU', 'Variants', 'Stock Units', 'Size Breakdown', 'Cost Value', 'Sale Value', 'Potential Profit'];
    const rows = filtered.map((i) => [
      i.name,
      i.categoryName,
      i.sku || '',
      String(i.variants),
      String(i.stockUnits),
      i.sizePills.map((s) => `${s.label}:${s.qty}`).join(' | '),
      String(i.costValue),
      String(i.saleValue),
      String(i.potentialProfit),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-report-${stockFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (inventoryData.length === 0) return null;

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-4 sm:p-5 space-y-4">
      {/* Header + Filters */}
      <div className="flex flex-col gap-3 pb-3 border-b border-gray-100 dark:border-gray-800/80 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <Package className="h-5 w-5 text-[#e94560]" />
          <div>
            <h3 className="text-sm font-black text-gray-900 dark:text-white">
              Rich Inventory Report ({filtered.length} products)
            </h3>
            <p className="text-[11px] text-gray-500">
              Live product photos, naturally aligned size/variant stock pills &amp; valuation.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-56">
            <UnifiedSearchInput
              value={query}
              onChange={(val) => {
                setQuery(val);
                setVisible(PAGE);
              }}
              placeholder="Search product, SKU, category, size..."
              resultCount={query.trim() ? filtered.length : undefined}
            />
          </div>
          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value as StockFilter);
              setVisible(PAGE);
            }}
            className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-gray-900 dark:text-white focus:outline-none cursor-pointer"
          >
            <option value="all">All Stock</option>
            <option value="in">In Stock</option>
            <option value="low">Low Stock ({totals.lowCount})</option>
            <option value="out">Out of Stock ({totals.outCount})</option>
          </select>
          <select
            value={sortKey}
            onChange={(e) => {
              setSortKey(e.target.value as SortKey);
              setVisible(PAGE);
            }}
            className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-gray-900 dark:text-white focus:outline-none cursor-pointer"
          >
            <option value="sale">Sort: Sale Value</option>
            <option value="stock">Sort: Stock Units</option>
            <option value="cost">Sort: Cost Value</option>
            <option value="profit">Sort: Potential Profit</option>
            <option value="name">Sort: Name</option>
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] text-white text-xs font-bold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-gray-800">
          <div className="text-[10px] font-black uppercase text-gray-400">Total Stock Units</div>
          <div className="text-base font-black text-gray-900 dark:text-white mt-0.5">
            {totals.stock.toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-gray-800">
          <div className="text-[10px] font-black uppercase text-gray-400">Total Cost Value</div>
          <div className="text-base font-black text-gray-900 dark:text-white mt-0.5">
            {formatPrice(totals.cost, currencySymbol)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20">
          <div className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-300">Total Sale Value</div>
          <div className="text-base font-black text-indigo-900 dark:text-white mt-0.5">
            {formatPrice(totals.sale, currencySymbol)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20">
          <div className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-300">Potential Profit</div>
          <div className="text-base font-black text-emerald-900 dark:text-white mt-0.5">
            {formatPrice(totals.profit, currencySymbol)}
          </div>
        </div>
      </div>

      {/* Rich Product Rows (matching Product Sales card-row polish) */}
      <div className="divide-y divide-gray-100 dark:divide-gray-800/70 border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden">
        {shown.map((item) => {
          const isExpanded = Boolean(expandedIds[item.id]);
          const stockBadgeClass =
            item.stockUnits <= 0
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
              : item.lowStock
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300';

          return (
            <div key={item.id} className="bg-white dark:bg-[#16162a]">
              <div className="p-3.5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between hover:bg-gray-50/60 dark:hover:bg-white/[0.02] transition-colors">
                {/* Left: Photo + Title + Category + Aligned Size Stock Pills */}
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <Link
                    href={`/admin/products/editor?id=${item.id}`}
                    target="_blank"
                    className="w-11 h-11 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-white/5 overflow-hidden shrink-0 flex items-center justify-center"
                  >
                    {item.thumb ? (
                      <img
                        src={item.thumb}
                        alt={item.name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="h-4 w-4 text-gray-400" />
                    )}
                  </Link>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/admin/products/editor?id=${item.id}`}
                        target="_blank"
                        className="text-xs sm:text-[13px] font-extrabold text-gray-900 dark:text-white hover:text-[#e94560] inline-flex items-center gap-1 truncate max-w-full"
                      >
                        <span className="truncate">{item.name}</span>
                        <ExternalLink className="h-3 w-3 opacity-40 shrink-0" />
                      </Link>
                      {item.categoryName && (
                        <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-600 dark:text-gray-300">
                          {item.categoryName}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold ${stockBadgeClass}`}>
                        Stock: {item.stockUnits.toLocaleString()}
                      </span>
                    </div>

                    {/* Naturally Aligned Size/Variant Stock Pills */}
                    {item.sizePills.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.sizePills.map((sp) => (
                          <span
                            key={sp.label}
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                              sp.qty <= 0
                                ? 'bg-rose-50/60 border-rose-200 text-rose-400 line-through'
                                : sp.qty <= 5
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-indigo-50/60 border-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-200'
                            }`}
                          >
                            {sp.label}: <strong className="font-black">{sp.qty}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Valuation + Variants Toggle */}
                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0 pl-14 md:pl-0">
                  <div className="text-right">
                    <div className="text-xs font-black text-gray-900 dark:text-white">
                      {formatPrice(item.saleValue, currencySymbol)}
                    </div>
                    <div className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                      Profit: {formatPrice(item.potentialProfit, currencySymbol)}
                    </div>
                    <div className="text-[10px] text-gray-400">
                      Cost: {formatPrice(item.costValue, currencySymbol)}
                    </div>
                  </div>

                  {item.sortedVariants.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/5 hover:border-[#e94560] text-[11px] font-bold text-gray-700 dark:text-gray-200 cursor-pointer"
                    >
                      {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      <span>{item.variants} Var</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Expanded Variant Details */}
              {isExpanded && item.sortedVariants.length > 0 && (
                <div className="px-4 pb-3.5 pt-1 bg-gray-50/70 dark:bg-black/20 border-t border-gray-100 dark:border-gray-800">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {item.sortedVariants.map((v, idx) => (
                      <div
                        key={v.id || idx}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200/80 dark:border-gray-800 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-gray-900 dark:text-white truncate">
                            {[v.color, v.size].filter(Boolean).join(' · ') || v.sku || 'Default'}
                          </div>
                          {v.sku && <div className="text-[10px] font-mono text-gray-400">{v.sku}</div>}
                        </div>
                        <div className="text-right shrink-0 ml-2">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold ${
                              Number(v.stock || 0) <= 0
                                ? 'bg-rose-100 text-rose-700'
                                : Number(v.stock || 0) <= 5
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {Number(v.stock || 0)} pcs
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {shown.length === 0 && (
          <div className="py-10 text-center text-xs text-gray-400 font-semibold">
            No products match your filters.
          </div>
        )}
      </div>

      {hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE)}
            className="px-5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 text-xs font-bold text-gray-700 dark:text-gray-200 hover:border-[#e94560] hover:text-[#e94560] transition-all cursor-pointer"
          >
            Load More ({filtered.length - visible} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
