'use client';

import React from 'react';
import { Product, StoreSettings } from '@/lib/types';
import EmptyState from '@/components/common/EmptyState';
import TableThumbnail from '@/components/admin/TableThumbnail';
import { Package, Edit, Trash2, RefreshCw, Loader2, Layers } from '@/components/common/Icons';
import { formatPrice } from '@/lib/utils/whatsapp';
import { getEffectiveProductPrice } from '@/lib/utils/productPrice';
import { getProductOptionSummary } from '@/lib/utils/formatVariant';
import ToggleSwitch from '@/components/common/ToggleSwitch';

interface ProductListTableProps {
  filteredProducts: Product[];
  paginatedProducts: Product[];
  selectedProductIds: string[];
  setSelectedProductIds: React.Dispatch<React.SetStateAction<string[]>>;
  settings: StoreSettings;
  pendingKey: string | null;
  isBusy: boolean;
  setPreviewImageUrl: (url: string | null) => void;
  handleToggleActive: (product: Product) => void;
  handleToggleFeatured: (product: Product) => void;
  handleSingleSync: (productId: string) => void;
  handleEditProduct: (productId: string, allFiltered: Product[]) => void;
  handleDelete: (id: string) => void;
}

export default function ProductListTable({
  filteredProducts,
  paginatedProducts,
  selectedProductIds,
  setSelectedProductIds,
  settings,
  pendingKey,
  isBusy,
  setPreviewImageUrl,
  handleToggleActive,
  handleToggleFeatured,
  handleSingleSync,
  handleEditProduct,
  handleDelete,
}: ProductListTableProps) {
  if (filteredProducts.length === 0) {
    return (
      <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden transition-colors">
        <EmptyState 
          icon={<Package className="h-8 w-8 text-gray-400" />}
          title="No products found" 
          description="No products found matching your criteria." 
        />
      </div>
    );
  }

  const fallbackPlaceholder = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23f3f4f6'/%3E%3C/svg%3E";

  const displayPrice = (product: Product): string => {
    const { price, minPrice, maxPrice, hasPriceRange } = getEffectiveProductPrice(product, settings);
    const symbol = settings.currency_symbol;
    if (hasPriceRange && minPrice > 0 && maxPrice > 0) {
      return `${formatPrice(minPrice, symbol)} – ${formatPrice(maxPrice, symbol)}`;
    }
    return formatPrice(price > 0 ? price : minPrice, symbol);
  };

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden transition-colors">
      {/* Desktop Table */}
      <div className="hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] table-fixed text-left text-sm text-gray-700 dark:text-gray-300">
            <thead className="text-[11px] font-black text-gray-400 dark:text-gray-400 uppercase tracking-wider bg-gray-50/80 dark:bg-white/2 border-b border-gray-100 dark:border-gray-800 select-none">
              <tr>
                <th className="py-2.5 px-2 w-9 text-center shrink-0">
                  <input
                    type="checkbox"
                    checked={paginatedProducts.length > 0 && paginatedProducts.every(p => selectedProductIds.includes(p.id))}
                    disabled={isBusy}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedProductIds(paginatedProducts.map(p => p.id));
                      } else {
                        setSelectedProductIds([]);
                      }
                    }}
                    className="rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] h-3.5 w-3.5 cursor-pointer accent-[#e94560] disabled:opacity-50"
                  />
                </th>
                <th className="py-2.5 px-3 min-w-[200px]">Product</th>
                <th className="py-2.5 px-2 hidden 2xl:table-cell w-24 shrink-0 whitespace-nowrap">SKU</th>
                <th className="py-2.5 px-2 w-32 shrink-0 whitespace-nowrap">Price</th>
                <th className="py-2.5 px-2 hidden lg:table-cell w-32 shrink-0 whitespace-nowrap">Option / Stock</th>
                <th className="py-2.5 px-2 hidden md:table-cell text-center w-16 shrink-0 whitespace-nowrap">Visible</th>
                <th className="py-2.5 px-2 hidden xl:table-cell text-center w-20 shrink-0 whitespace-nowrap">Featured</th>
                {settings.meta_sync_enabled && <th className="py-2.5 px-2 text-center w-28 shrink-0 whitespace-nowrap hidden lg:table-cell">Meta Sync</th>}
                <th className="py-2.5 px-2 text-center w-24 shrink-0 whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 font-medium">
              {paginatedProducts.map(product => {
                const primaryImage = product.images?.find(img => img.is_primary)?.url || product.images?.[0]?.url || fallbackPlaceholder;
                const isSyncing = pendingKey === `sync:${product.id}`;
                const isActivePending = pendingKey === `active:${product.id}`;
                const isFeaturedPending = pendingKey === `featured:${product.id}`;
                const isDeletePending = pendingKey === `delete:${product.id}`;
                const optionSummary = getProductOptionSummary(product);
                return (
                  <tr 
                    key={product.id} 
                    id={`product-row-${product.id}`}
                    className={`hover:bg-gray-50/50 dark:hover:bg-white/5 transition-colors ${selectedProductIds.includes(product.id) ? 'bg-indigo-50/30 dark:bg-indigo-950/20' : ''}`}
                  >
                    <td className="py-2.5 px-2 w-9 text-center shrink-0">
                      <input
                        type="checkbox"
                        checked={selectedProductIds.includes(product.id)}
                        disabled={isBusy}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedProductIds(prev => [...prev, product.id]);
                          } else {
                            setSelectedProductIds(prev => prev.filter(id => id !== product.id));
                          }
                        }}
                        className="rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] h-3.5 w-3.5 cursor-pointer accent-[#e94560] disabled:opacity-50"
                      />
                    </td>
                    <td className="py-2.5 px-3 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <TableThumbnail 
                          url={primaryImage} 
                          alt={product.name} 
                          onPreview={setPreviewImageUrl} 
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p 
                              className="font-bold text-gray-900 dark:text-white text-xs md:text-sm truncate cursor-pointer hover:text-[#e94560] transition-colors min-w-0" 
                              title={product.name}
                              onClick={() => { if (!isBusy) handleEditProduct(product.id, filteredProducts); }}
                            >
                              {(product.name || '').replace(/^[\s*#-]+/, '').replace(/[*_~`]/g, '').trim()}
                            </p>
                            {!optionSummary.isSingle ? (
                              <span 
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/80 text-[9.5px] font-black tracking-tight shrink-0 select-none shadow-2xs font-mono" 
                                title={optionSummary.tooltip}
                              >
                                <Layers className="w-2.5 h-2.5 text-purple-600 dark:text-purple-400" />
                                <span>{optionSummary.label}</span>
                              </span>
                            ) : (
                              <span 
                                className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[9px] font-bold tracking-tight shrink-0 select-none"
                                title={optionSummary.tooltip}
                              >
                                Single
                              </span>
                            )}
                          </div>
                          {product.product_categories && product.product_categories.length > 0 ? (
                            <div className="flex flex-nowrap overflow-hidden items-center gap-1 mt-0.5">
                              {product.product_categories.slice(0, 2).map((pc) => pc.category ? (
                                <span key={pc.category_id} className="inline-flex items-center px-1.5 py-0.2 rounded-full bg-indigo-50/70 dark:bg-indigo-950/30 text-[9px] font-bold text-indigo-600 dark:text-indigo-400 leading-tight truncate">
                                  {pc.category.name}
                                </span>
                              ) : null)}
                              {product.product_categories.length > 2 && (
                                <span className="text-[9px] font-bold text-gray-400 shrink-0">+{product.product_categories.length - 2}</span>
                              )}
                            </div>
                          ) : product.category ? (
                            <span className="text-[10px] font-bold text-gray-400 ml-0.5 truncate block">{product.category.name}</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-semibold text-xs text-gray-500 dark:text-gray-400 hidden 2xl:table-cell w-24 shrink-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-mono text-[10px] truncate block">
                        {product.sku || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-black text-gray-900 dark:text-white text-xs md:text-sm whitespace-normal leading-tight tabular-nums w-32 shrink-0">
                      {displayPrice(product)}
                    </td>
                    <td className="py-2.5 px-2 font-semibold text-xs hidden lg:table-cell w-32 shrink-0">
                      <div className="flex flex-col items-start gap-0.5">
                        {optionSummary.isSingle ? (
                          <span 
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-300/80 dark:border-slate-700 whitespace-nowrap cursor-help select-none"
                            title={optionSummary.tooltip}
                          >
                            Single
                          </span>
                        ) : (
                          <span 
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[9.5px] font-black bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/25 whitespace-nowrap cursor-help select-none font-mono tracking-tight"
                            title={optionSummary.tooltip}
                          >
                            {optionSummary.label}
                          </span>
                        )}
                        <span className={`text-[9.5px] font-bold leading-tight ${
                          optionSummary.totalStock === 0 
                            ? 'text-red-600 dark:text-red-400' 
                            : optionSummary.totalStock < 5 
                            ? 'text-amber-600 dark:text-amber-400' 
                            : 'text-gray-500 dark:text-gray-400'
                        }`}>
                          {optionSummary.totalStock === 0 ? 'Out' : optionSummary.totalStock < 5 ? `Low: ${optionSummary.totalStock}` : `${optionSummary.totalStock.toLocaleString()} in stock`}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 hidden md:table-cell text-center w-16 shrink-0">
                      <div className="flex items-center justify-center">
                        <ToggleSwitch
                          size="sm"
                          checked={product.is_active}
                          onChange={() => handleToggleActive(product)}
                          isLoading={isActivePending}
                          disabled={isBusy}
                          title={product.is_active ? 'Visible on store' : 'Hidden from store'}
                          ariaLabel={product.is_active ? 'Hide product' : 'Show product'}
                          activeClassName="bg-emerald-500"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2 hidden xl:table-cell text-center w-20 shrink-0">
                      <div className="flex items-center justify-center">
                        <ToggleSwitch
                          size="sm"
                          checked={product.is_featured}
                          onChange={() => handleToggleFeatured(product)}
                          isLoading={isFeaturedPending}
                          disabled={isBusy}
                          title={product.is_featured ? 'Remove from Featured' : 'Mark as Featured'}
                          ariaLabel={product.is_featured ? 'Remove from featured' : 'Mark as featured'}
                          activeClassName="bg-amber-500"
                        />
                      </div>
                    </td>
                    {settings.meta_sync_enabled && (
                      <td className="py-2.5 px-2 text-center w-28 whitespace-nowrap hidden lg:table-cell shrink-0">
                        {product.meta_sync_status === 'synced' ? (
                          <span suppressHydrationWarning={true} className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-300 dark:border-emerald-800 shadow-2xs" title={product.meta_last_synced_at ? `Synced at: ${new Date(product.meta_last_synced_at).toLocaleString()}` : 'Synced with Meta Catalog'}>
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
                            Synced
                          </span>
                        ) : product.meta_sync_status === 'error' ? (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 rounded-full border border-rose-300 dark:border-rose-800 shadow-2xs cursor-help" title={product.meta_sync_error || 'Meta Sync failed'}>
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
                            Failed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-full border border-amber-300 dark:border-amber-800 shadow-2xs" title="Not synced to Meta catalog yet (Pending)">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
                            Pending
                          </span>
                        )}
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-center w-24 shrink-0">
                      <div className="flex items-center justify-center gap-1">
                        {settings.meta_sync_enabled && (
                          <button 
                            type="button"
                            onClick={() => handleSingleSync(product.id)} 
                            disabled={isBusy}
                            aria-busy={isSyncing || undefined}
                            className={`p-1 rounded-md border transition-all cursor-pointer active:scale-90 disabled:cursor-not-allowed disabled:opacity-50 ${
                              product.meta_sync_status === 'synced'
                                ? 'border-emerald-200 dark:border-emerald-800/80 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                : product.meta_sync_status === 'error'
                                ? 'border-rose-200 dark:border-rose-800/80 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                                : 'border-gray-200/80 dark:border-gray-800/80 text-gray-600 dark:text-gray-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 hover:text-indigo-600 dark:hover:text-indigo-400'
                            }`}
                            title={
                              product.meta_sync_status === 'synced'
                                ? 'Meta Synced (Click to re-sync)'
                                : product.meta_sync_status === 'error'
                                ? `Meta Sync Failed: ${product.meta_sync_error || 'Error'} (Click to retry)`
                                : 'Meta Sync Pending (Click to sync)'
                            }
                          >
                            {isSyncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          </button>
                        )}
                        <button 
                          type="button"
                          onClick={() => handleEditProduct(product.id, filteredProducts)}
                          disabled={isBusy}
                          className="p-1 rounded-md border border-gray-200/80 dark:border-gray-800/80 text-gray-600 dark:text-gray-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:text-blue-600 dark:hover:text-blue-400 transition-all cursor-pointer active:scale-90 disabled:cursor-not-allowed disabled:opacity-50" 
                          title="Edit Product"
                        >
                          <Edit className="h-3 w-3" />
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleDelete(product.id)}
                          disabled={isBusy}
                          aria-busy={isDeletePending || undefined}
                          className="p-1 rounded-md border border-gray-200/80 dark:border-gray-800/80 text-red-500 hover:bg-red-50/50 dark:hover:bg-red-950/30 transition-all cursor-pointer active:scale-90 disabled:cursor-not-allowed disabled:opacity-50" 
                          title="Move to Trash"
                        >
                          {isDeletePending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Select-all Subheader */}
      <div className="md:hidden flex items-center justify-between px-3.5 py-2.5 bg-gray-50/80 dark:bg-white/2 border-b border-gray-100 dark:border-gray-800 text-xs">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={paginatedProducts.length > 0 && paginatedProducts.every(p => selectedProductIds.includes(p.id))}
            disabled={isBusy}
            onChange={(e) => {
              if (e.target.checked) {
                setSelectedProductIds(paginatedProducts.map(p => p.id));
              } else {
                setSelectedProductIds([]);
              }
            }}
            className="rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] h-3.5 w-3.5 cursor-pointer accent-[#e94560] disabled:opacity-50"
          />
          <span className="font-bold text-gray-700 dark:text-gray-300 text-xs">Select Page</span>
        </label>
        <span className="text-[11px] font-semibold text-gray-400">
          {paginatedProducts.length} of {filteredProducts.length} products
        </span>
      </div>

      {/* Mobile Products Cards (Native App Smart Compact Card Style) */}
      <div className="md:hidden divide-y divide-gray-100 dark:divide-gray-800/70">
        {paginatedProducts.map(product => {
          const primaryImage = product.images?.find(img => img.is_primary)?.url || product.images?.[0]?.url || fallbackPlaceholder;
          const isSyncing = pendingKey === `sync:${product.id}`;
          const isActivePending = pendingKey === `active:${product.id}`;
          const isFeaturedPending = pendingKey === `featured:${product.id}`;
          const isDeletePending = pendingKey === `delete:${product.id}`;
          const optionSummary = getProductOptionSummary(product);
          const isSelected = selectedProductIds.includes(product.id);
          const primaryCategory = product.product_categories?.[0]?.category?.name || product.category?.name;

          return (
            <div 
              key={product.id} 
              id={`product-card-${product.id}`}
              onClick={() => { if (!isBusy) handleEditProduct(product.id, filteredProducts); }}
              className={`p-3 space-y-2 bg-white dark:bg-[#16162a] active:bg-gray-50/80 dark:active:bg-white/5 transition-colors cursor-pointer select-none ${
                isSelected ? 'bg-indigo-50/30 dark:bg-indigo-950/20' : ''
              }`}
            >
              {/* Line 1: Left Thumbnail + Title + Option Pill; Right Checkbox */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div 
                    onClick={(e) => { 
                      e.stopPropagation(); 
                      setPreviewImageUrl(primaryImage); 
                    }} 
                    className="shrink-0"
                    title="Preview image"
                  >
                    <TableThumbnail 
                      url={primaryImage} 
                      alt={product.name} 
                      onPreview={setPreviewImageUrl}
                      className="h-10 w-10 rounded-lg shrink-0 object-cover border border-gray-100 dark:border-gray-800"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="font-bold text-gray-900 dark:text-white text-xs truncate leading-tight">
                        {(product.name || '').replace(/^[\s*#-]+/, '').replace(/[*_~`]/g, '').trim()}
                      </h3>
                      {!optionSummary.isSingle ? (
                        <span 
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/80 text-[9.5px] font-black shrink-0 font-mono tracking-tight"
                          title={optionSummary.tooltip}
                        >
                          <Layers className="w-2.5 h-2.5 text-purple-600 dark:text-purple-400" />
                          <span>{optionSummary.label}</span>
                        </span>
                      ) : (
                        <span 
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[9px] font-bold shrink-0"
                          title={optionSummary.tooltip}
                        >
                          Single
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                      {primaryCategory && (
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400 truncate max-w-[120px]">
                          {primaryCategory}
                        </span>
                      )}
                      {product.sku && (
                        <>
                          <span className="text-gray-300 dark:text-gray-600">•</span>
                          <span className="font-mono text-[10px] text-gray-400">{product.sku}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div onClick={(e) => e.stopPropagation()} className="shrink-0 pt-0.5">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={isBusy}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedProductIds(prev => [...prev, product.id]);
                      } else {
                        setSelectedProductIds(prev => prev.filter(id => id !== product.id));
                      }
                    }}
                    className="rounded border-gray-300 text-[#e94560] focus:ring-[#e94560] h-4 w-4 cursor-pointer accent-[#e94560] disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Line 2: Stock on Left, Price on Right */}
              <div className="flex items-baseline justify-between gap-2">
                <span className={`text-[11px] font-bold ${
                  optionSummary.totalStock === 0 
                    ? 'text-red-600 dark:text-red-400' 
                    : optionSummary.totalStock < 5 
                    ? 'text-amber-600 dark:text-amber-400' 
                    : 'text-gray-500 dark:text-gray-400'
                }`}>
                  {optionSummary.totalStock === 0 
                    ? 'Out of stock' 
                    : optionSummary.totalStock < 5 
                    ? `Low: ${optionSummary.totalStock} in stock` 
                    : `${optionSummary.totalStock.toLocaleString()} in stock`}
                </span>
                <span className="font-black text-sm text-gray-900 dark:text-white whitespace-nowrap">
                  {displayPrice(product)}
                </span>
              </div>

              {/* Line 3: Status Micro-Pills on Left + Quick Action Icons on Right */}
              <div className="flex items-center justify-between pt-1.5 border-t border-gray-100 dark:border-gray-800/80">
                <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                  {/* Visible toggle pill */}
                  <button
                    type="button"
                    onClick={() => handleToggleActive(product)}
                    disabled={isBusy}
                    aria-busy={isActivePending || undefined}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${
                      product.is_active 
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/40' 
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-700'
                    }`}
                    title={product.is_active ? 'Click to hide' : 'Click to show'}
                  >
                    {isActivePending ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : (
                      <span className={`w-1.5 h-1.5 rounded-full ${product.is_active ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                    )}
                    <span>{product.is_active ? 'Visible' : 'Hidden'}</span>
                  </button>

                  {/* Featured toggle pill */}
                  <button
                    type="button"
                    onClick={() => handleToggleFeatured(product)}
                    disabled={isBusy}
                    aria-busy={isFeaturedPending || undefined}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${
                      product.is_featured 
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800/40' 
                        : 'bg-transparent text-gray-400 hover:text-gray-600 border-dashed border-gray-300 dark:border-gray-700'
                    }`}
                    title={product.is_featured ? 'Click to unfeature' : 'Click to feature'}
                  >
                    {isFeaturedPending ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : null}
                    <span>{product.is_featured ? '★ Featured' : '☆ Feature'}</span>
                  </button>

                  {/* Meta Sync pill */}
                  {settings.meta_sync_enabled && (
                    product.meta_sync_status === 'synced' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-300 border border-blue-200/60">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                        Synced
                      </span>
                    ) : product.meta_sync_status === 'error' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-300 dark:border-rose-800 cursor-help" title={product.meta_sync_error || 'Sync failed'}>
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                        Failed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-300 dark:border-amber-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        Pending
                      </span>
                    )
                  )}
                </div>

                {/* Quick action buttons on right */}
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {settings.meta_sync_enabled && (
                    <button
                      type="button"
                      onClick={() => handleSingleSync(product.id)}
                      disabled={isBusy}
                      aria-busy={isSyncing || undefined}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors active:scale-90 disabled:cursor-not-allowed disabled:opacity-50"
                      title="Sync Meta"
                    >
                      {isSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 text-indigo-500" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleEditProduct(product.id, filteredProducts)}
                    disabled={isBusy}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors active:scale-90 disabled:cursor-not-allowed disabled:opacity-50"
                    title="Edit product"
                  >
                    <Edit className="w-3.5 h-3.5 text-blue-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(product.id)}
                    disabled={isBusy}
                    aria-busy={isDeletePending || undefined}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors active:scale-90 disabled:cursor-not-allowed disabled:opacity-50"
                    title="Move to trash"
                  >
                    {isDeletePending ? <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" /> : <Trash2 className="w-3.5 h-3.5 text-red-500" />}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
