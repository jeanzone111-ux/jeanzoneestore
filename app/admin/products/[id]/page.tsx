import React from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ExternalLink } from '@/components/common/Icons';
import ProductForm from '@/components/admin/ProductForm';
import ProductNavButtons from '@/components/admin/ProductNavButtons';
import ProductEditBackButton from '@/components/admin/ProductEditBackButton';
import { getProductById } from '@/lib/services/products';
import { getAllCategories } from '@/lib/services/categories';

import { getSettings } from '@/lib/services/settings';
import TrashProductButton from '@/components/admin/TrashProductButton';
import DuplicateProductButton from '@/components/admin/DuplicateProductButton';

export const revalidate = 0;

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditProductPage({ params }: PageProps) {
  const { id } = await params;

  const [product, categories, settings] = await Promise.all([
    getProductById(id),
    getAllCategories(),
    getSettings(),
  ]);

  if (!product) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Edit Product</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">
            Update product details, variants and custom modifiers
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Back to source (Products / Inventory / Category) with memory preservation */}
          <ProductEditBackButton currentProductId={id} />

          {/* Prev / Next navigation — reads sessionStorage context set by source page */}
          <ProductNavButtons currentProductId={id} />

          <DuplicateProductButton productId={product.id} />

          <a
            href={`/product/${product.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 px-3.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-bold whitespace-nowrap transition-all hover:bg-blue-100 dark:hover:bg-blue-500/20 shadow-sm cursor-pointer"
          >
            <ExternalLink className="h-4 w-4" />
            <span>View Storefront</span>
          </a>

          <TrashProductButton productId={id} />
        </div>
      </div>

      <ProductForm
        categories={categories}

        initialProduct={product}
        aiEnabled={settings.ai_enabled}
        storeUrl={settings.store_url || undefined}
      />
    </div>
  );
}
