import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from '@/components/common/Icons';
import ProductForm from '@/components/admin/ProductForm';
import { getProductById } from '@/lib/services/products';
import { getAllCategories } from '@/lib/services/categories';

import { slugify } from '@/lib/utils/slugify';

import { getSettings } from '@/lib/services/settings';
import type { Product } from '@/lib/types';

export const revalidate = 0; // Dynamic server rendering

interface PageProps {
  searchParams: Promise<{ duplicate?: string }>;
}

function buildDuplicatedProduct(original: Product): Product {
  const cleanSlug = (original.slug || original.name)
    .replace(/(-copy(-\d+)?)+$/gi, '')
    .trim();
  const baseSlug = slugify(cleanSlug);
  const cleanName = original.name
    .replace(/(\s*\(Copy\))+$/gi, '')
    .trim();
  const shortSuffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(-6);

  // Copy product SKU: strip any old copy suffix, then assign a guaranteed-unique suffix.
  const cleanSkuBase = (original.sku || '').replace(/(-copy(-\w+)?)+$/gi, '').trim();
  const productSku = cleanSkuBase ? `${cleanSkuBase}-copy-${shortSuffix}` : `copy-${shortSuffix}`;

  // Every variant is an independent row: new ID (server-generated), no parent id,
  // NO inherited image/thumbnail (the duplicate starts with a clean gallery), and a
  // guaranteed-unique SKU so the copy can never collide with the original.
  const usedSkus = new Set<string>([productSku]);
  const makeUniqueSku = (rawBase: string): string => {
    const base = rawBase.replace(/(-copy(-\w+)?)+$/gi, '').trim() || productSku;
    let candidate = `${base}-copy-${shortSuffix}`;
    let n = 1;
    while (usedSkus.has(candidate)) {
      candidate = `${base}-copy-${shortSuffix}-${n++}`;
    }
    usedSkus.add(candidate);
    return candidate;
  };

  return {
    ...original,
    id: '',
    slug: `${baseSlug}-copy-${shortSuffix}`,
    sku: productSku,
    name: `${cleanName} (Copy)`,
    // Duplicate starts with an empty gallery — never inherit the original product's
    // photos/thumbnails. Merchant selects fresh media for the copy.
    images: [],
    // Size chart image is part of images; strip the old chart so it never leaks either.
    size_guide: undefined,
    // Independent variants: strip row ids, parent ids, variant images/swatches and
    // reassign unique SKUs.
    variants: (original.variants || []).map((v) => {
      const skuSeed = v.sku?.trim()
        || [original.sku, v.color, v.size, v.material, v.custom_value].filter(Boolean).join('-');
      return {
        ...v,
        id: '',
        product_id: '',
        sku: makeUniqueSku(skuSeed),
        stock_pool_id: undefined,
        image_url: undefined,
        show_image_swatch: false,
      };
    }),
    created_at: '',
    updated_at: '',
    meta_sync_status: 'pending' as const,
    meta_sync_error: undefined,
    meta_last_synced_at: undefined,
  };
}

export default async function NewProductPage({ searchParams }: PageProps) {
  const { duplicate } = await searchParams;

  const [categories, settings] = await Promise.all([
    getAllCategories(),
    getSettings()
  ]);

  let initialProduct = null;
  let pageTitle = 'Add New Product';
  let pageDesc = 'Create a new product in the shop catalog';

  if (duplicate) {
    const original = await getProductById(duplicate);
    if (original) {
      const cleanName = original.name
        .replace(/(\s*\(Copy\))+$/gi, '')
        .trim();
      initialProduct = buildDuplicatedProduct(original);
      pageTitle = `Duplicate: ${cleanName}`;
      pageDesc = 'Review and save the duplicated product';
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">{pageTitle}</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">{pageDesc}</p>
        </div>
        <Link
          href="/admin/products"
          className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-[#16162a] text-gray-700 dark:text-gray-200 text-xs font-bold transition-all hover:bg-gray-50 dark:hover:bg-gray-800 shadow-sm cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Products</span>
        </Link>
      </div>
      <ProductForm categories={categories} initialProduct={initialProduct} aiEnabled={settings.ai_enabled} storeUrl={settings.store_url || undefined} />
    </div>
  );
}
