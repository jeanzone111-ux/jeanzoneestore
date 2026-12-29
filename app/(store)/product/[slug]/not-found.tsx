import React from 'react';
import Link from 'next/link';
import { supabaseAdmin } from '@/lib/supabase/admin';

export default async function ProductNotFound() {
  let suggested: Array<{
    id: string;
    name: string;
    slug: string;
    price: number;
    imageUrl: string;
  }> = [];

  try {
    const { data } = await supabaseAdmin
      .from('products')
      .select('id, name, slug, price, product_images(url, is_primary, sort_order)')
      .eq('is_active', true)
      .is('deleted_at', null)
      .gt('stock', 0)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(4);

    suggested = (data || []).map((p: Record<string, unknown>) => {
      const imgs = Array.isArray(p.product_images)
        ? (p.product_images as Array<{ url?: string; is_primary?: boolean; sort_order?: number }>)
        : [];
      const sorted = [...imgs].sort(
        (a, b) => (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0) || (a.sort_order ?? 0) - (b.sort_order ?? 0)
      );
      return {
        id: String(p.id),
        name: String(p.name || ''),
        slug: String(p.slug || ''),
        price: Number(p.price ?? 0),
        imageUrl: sorted[0]?.url || '',
      };
    });
  } catch {
    suggested = [];
  }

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
              <Link
                key={prod.id}
                href={`/product/${prod.slug}`}
                className="group bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col"
              >
                <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden">
                  {prod.imageUrl ? (
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : null}
                </div>
                <div className="p-3 space-y-1">
                  <div className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white line-clamp-2 group-hover:text-[var(--color-primary,#e94560)]">
                    {prod.name}
                  </div>
                  <div className="text-sm font-black text-[var(--color-primary,#e94560)]">
                    Rs. {prod.price.toLocaleString()}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
