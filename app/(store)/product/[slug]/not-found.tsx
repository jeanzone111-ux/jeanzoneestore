import React from 'react';
import Link from 'next/link';
import ProductCard from '@/components/store/ProductCard';
import { getProducts } from '@/lib/services/products';
import { getSettings } from '@/lib/services/settings';

export default async function ProductNotFound() {
  const [products, settings] = await Promise.all([
    getProducts().catch(() => []),
    getSettings().catch(() => null),
  ]);

  const suggested = products
    .filter((p) => p.is_active !== false && (p.stock > 0 || p.is_preorder))
    .slice(0, 4);

  return (
    <div className="max-w-6xl mx-auto px-4 py-12 space-y-8">
      <div className="max-w-xl mx-auto text-center space-y-3 bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 rounded-2xl p-6 sm:p-8 shadow-2xs">
        <span className="inline-block px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
          Item Unavailable or Moved
        </span>
        <h1 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">
          This Product Link Has Moved or Sold Out
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No worries — explore our latest in-stock collection below or browse the full shop.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
          <Link
            href="/shop"
            className="px-5 py-2.5 rounded-xl text-sm font-extrabold text-white bg-[var(--btn-primary-bg,var(--color-primary,#e94560))] hover:brightness-95 transition-all"
          >
            Browse All Products
          </Link>
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl text-sm font-bold border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
          >
            Back to Home
          </Link>
        </div>
      </div>

      {suggested.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-extrabold text-gray-900 dark:text-white text-center">
            Popular In-Stock Picks
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {suggested.map((prod) => (
              <ProductCard
                key={prod.id}
                product={prod}
                currencySymbol={settings?.currency_symbol || 'Rs.'}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
