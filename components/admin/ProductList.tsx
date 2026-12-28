'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Product, StoreSettings } from '@/lib/types';
import { 
  deleteProductAction as deleteProduct, 
  updateProductFieldsAction as updateProductFields,
  bulkDeleteProductsAction,
  bulkUpdateProductFieldsAction
} from '@/lib/services/products/actions';
import { triggerMetaSync } from '@/lib/services/metaSyncAction';
import { toast } from 'sonner';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import ImportExportModal from '@/components/admin/ImportExportModal';
import PaginationFooter from './PaginationFooter';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import { saveProductNavContext, getAdminNavContext } from '@/lib/hooks/useProductNav';
import { applySort } from '@/lib/sorting/sortOptions';
import { getEffectiveProductPrice } from '@/lib/utils/productPrice';
import { rankProducts } from '@/lib/services/product-search/useInMemoryProductSearch';
import { getProductOptionSummary } from '@/lib/utils/formatVariant';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';
import { 
  ProductListToolbar, 
  ProductListBulkActions, 
  ProductListTable 
} from './product-list';
import type { ProductTab } from './product-list/ProductListToolbar';

interface ProductListProps {
  initialProducts: Product[];
  settings: StoreSettings;
}

export default function ProductList({ initialProducts, settings }: ProductListProps) {
  const router = useRouter();
  const { confirm } = useConfirm();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [prevInitialProducts, setPrevInitialProducts] = useState<Product[]>(initialProducts);

  // Sync updated server props when router.refresh() (e.g. PWA Pull-to-Refresh) re-runs
  if (prevInitialProducts !== initialProducts) {
    setPrevInitialProducts(initialProducts);
    setProducts(initialProducts);
  }
  const [searchQuery, setSearchQuery] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = getAdminNavContext('/admin/products');
      if (typeof saved?.searchQuery === 'string') return saved.searchQuery;
    }
    return '';
  });
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const syncingAll = isPending('sync-all');
  const syncingFailed = isPending('sync-failed');
  const [isImportExportOpen, setIsImportExportOpen] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = getAdminNavContext('/admin/products');
      if (saved?.sortBy) return saved.sortBy;
    }
    return 'newest';
  });
  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = getAdminNavContext('/admin/products');
      if (saved?.selectedCategory) return saved.selectedCategory;
    }
    return 'all';
  });
  const [pageSize, setPageSize] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = getAdminNavContext('/admin/products');
      if (saved?.pageSize && saved.pageSize > 0) return saved.pageSize;
    }
    return 20;
  });
  const [currentPage, setCurrentPage] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = getAdminNavContext('/admin/products');
      if (saved?.page && saved.page > 0) return saved.page;
    }
    return 1;
  });
  const [activeTab, setActiveTab] = useState<ProductTab>(() => {
    if (typeof window !== 'undefined') {
      const saved = getAdminNavContext('/admin/products');
      if (saved?.activeTab) return saved.activeTab as ProductTab;
    }
    return 'all';
  });
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  /** Save nav context then navigate to edit page */
  const handleEditProduct = (productId: string, allFiltered: Product[]) => {
    const mainContent = document.getElementById('admin-main-content');
    const scrollPos = mainContent ? mainContent.scrollTop : (typeof window !== 'undefined' ? window.scrollY : 0);
    saveProductNavContext({
      ids: allFiltered.map(p => p.id),
      source: 'Products',
      sourceUrl: '/admin/products',
      lastOpenedId: productId,
      page: currentPage,
      pageSize,
      searchQuery,
      selectedCategory,
      sortBy,
      activeTab,
      scrollPosition: scrollPos,
    });
    router.push(`/admin/products/${productId}`);
  };

  /** Restore scroll & highlight on return to Products list */
  useEffect(() => {
    const saved = getAdminNavContext('/admin/products');
    if (!saved?.lastOpenedId) return;

    const targetId = saved.lastOpenedId;
    const scrollPos = saved.scrollPosition;

    const timer = setTimeout(() => {
      const row = document.getElementById(`product-row-${targetId}`)
               || document.getElementById(`product-card-${targetId}`);
      if (row) {
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        row.classList.remove('scroll-restore-highlight');
        void row.offsetWidth;
        row.classList.add('scroll-restore-highlight');
        setTimeout(() => row.classList.remove('scroll-restore-highlight'), 2500);
      } else if (typeof scrollPos === 'number' && scrollPos > 0) {
        const mainContent = document.getElementById('admin-main-content');
        if (mainContent) {
          mainContent.scrollTo({ top: scrollPos, behavior: 'smooth' });
        }
      }
    }, 120);

    return () => clearTimeout(timer);
  }, []);

  const categoriesMap = new Map<string, string>();
  products.forEach(p => {
    if (p.product_categories) {
      p.product_categories.forEach(pc => {
        if (pc.category && pc.category_id) categoriesMap.set(pc.category_id, pc.category.name);
      });
    }
    if (p.category && p.category_id) {
      categoriesMap.set(p.category_id, p.category.name);
    }
  });
  const availableCategories = Array.from(categoriesMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const handleBulkFeatured = async (featuredValue: boolean) => {
    if (selectedProductIds.length === 0) return;
    await run('bulk-featured', async () => {
      const ids = selectedProductIds;
      const toastId = toast.loading(`Updating ${ids.length} products...`);
      try {
        await bulkUpdateProductFieldsAction(ids, { is_featured: featuredValue });
        setProducts(prev => prev.map(p => ids.includes(p.id) ? { ...p, is_featured: featuredValue } : p));
        toast.success(`Successfully updated ${ids.length} products`, { id: toastId });
        setSelectedProductIds([]);
      } catch {
        toast.error('Failed to update products featured status', { id: toastId });
      }
    });
  };

  const handleBulkDelete = async () => {
    if (selectedProductIds.length === 0) return;
    await run('bulk-delete', async () => {
      const ids = selectedProductIds;
      const confirmed = await confirm({
        title: 'Bulk Move to Trash',
        message: `Are you sure you want to move ${ids.length} products to Trash?`,
        variant: 'danger',
        confirmText: 'Move to Trash'
      });
      if (!confirmed) return;
      const toastId = toast.loading(`Moving ${ids.length} products to Trash...`);
      try {
        await bulkDeleteProductsAction(ids);
        setProducts(prev => prev.filter(p => !ids.includes(p.id)));
        toast.success(`Moved ${ids.length} products to Trash`, { id: toastId });
        setSelectedProductIds([]);
      } catch {
        toast.error('Failed to move products to Trash', { id: toastId });
      }
    });
  };

  const handleBulkMetaSync = async () => {
    if (selectedProductIds.length === 0) return;
    await run('bulk-sync', async () => {
      const ids = selectedProductIds;
      const toastId = toast.loading(`Syncing ${ids.length} products to Meta catalog...`);
      try {
        const res = await fetch('/api/meta-sync/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'selected', productIds: ids })
        });
        const data = await res.json();
        if (data.success) {
          toast.success(`Successfully synced/queued ${data.totalSynced || ids.length} products to Meta`, { id: toastId });
          setProducts(prev => prev.map(p => {
            if (ids.includes(p.id)) {
              return {
                ...p,
                meta_sync_status: 'synced',
                meta_sync_error: null,
                meta_last_synced_at: new Date().toISOString()
              };
            }
            return p;
          }));
        } else {
          const isRateLimit = data.errors?.some((e: string) => e.includes('busy') || e.includes('too many calls'));
          if (isRateLimit) {
            toast.info('Meta catalog queue is busy. Selected products will sync automatically via the hourly catalog feed.', { id: toastId });
          } else {
            toast.error(`Sync failed: ${data.errors?.join(', ') || 'Unknown error'}`, { id: toastId });
          }
        }
        setSelectedProductIds([]);
      } catch {
        toast.error('Failed to execute bulk sync', { id: toastId });
      }
    });
  };

  const handleDelete = async (id: string) => {
    await run(`delete:${id}`, async () => {
      const confirmed = await confirm({
        title: 'Move to Trash',
        message: 'Are you sure you want to move this product to Trash?',
        variant: 'danger',
        confirmText: 'Move to Trash'
      });
      if (!confirmed) return;
      try {
        await deleteProduct(id);
        setProducts(prev => prev.filter(p => p.id !== id));
        toast.success('Product moved to Trash successfully');
      } catch {
        toast.error('Failed to move product to Trash');
      }
    });
  };

  const handleToggleFeatured = async (product: Product) => {
    await run(`featured:${product.id}`, async () => {
      try {
        const nextFeatured = !product.is_featured;
        await updateProductFields(product.id, { is_featured: nextFeatured });
        setProducts(prev => prev.map(p => p.id === product.id ? { ...p, is_featured: nextFeatured } : p));
        toast.success(`Product ${nextFeatured ? 'marked as featured' : 'removed from featured'} successfully`);
      } catch (err) {
        console.error('[ProductList] handleToggleFeatured failed:', err);
        toast.error('Failed to update product featured status');
      }
    });
  };

  const handleToggleActive = async (product: Product) => {
    await run(`active:${product.id}`, async () => {
      try {
        const nextActive = !product.is_active;
        await updateProductFields(product.id, { is_active: nextActive });
        setProducts(prev => prev.map(p => p.id === product.id ? { ...p, is_active: nextActive } : p));
        toast.success(`Product ${nextActive ? 'visible on store' : 'hidden from store'} successfully`);
      } catch (err) {
        console.error('[ProductList] handleToggleActive failed:', err);
        toast.error('Failed to update product visibility');
      }
    });
  };

  const performSyncAll = async () => {
    try {
      // Direct XML feed ingestion mode (immune to items_batch rate limits)
      const res = await fetch('/api/meta-sync/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'feed' })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Meta Catalog feed ingestion triggered! All products will sync in background.');
        // Optimistically mark all products as synced
        setProducts(prev => prev.map(p => ({
          ...p,
          meta_sync_status: 'synced',
          meta_sync_error: null,
          meta_last_synced_at: new Date().toISOString()
        })));
      } else {
        toast.error(`Sync failed: ${data.error || 'Unknown error'}`);
      }
    } catch {
      toast.error('Catalog feed sync request failed');
    }
  };

  const handleSyncAll = async () => {
    await run('sync-all', performSyncAll);
  };

  const handleSyncFailed = async () => {
    await run('sync-failed', async () => {
      try {
        const res = await fetch('/api/meta-sync/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'failed' })
        });
        const data = await res.json();
        if (data.success) {
          toast.success(`Successfully processed ${data.totalSynced ?? 0} products`);
          window.location.reload();
        } else {
          const isRateLimit = data.errors?.some((e: string) => e.includes('busy') || e.includes('too many calls'));
          if (isRateLimit) {
            toast.info('Meta catalog queue is busy right now. Triggering feed sync instead...');
            await performSyncAll();
          } else {
            toast.error(`Sync failed: ${data.errors?.join(', ') || 'Unknown error'}`);
          }
        }
      } catch {
        toast.error('Retry sync request failed');
      }
    });
  };

  const handleSingleSync = async (productId: string) => {
    await run(`sync:${productId}`, async () => {
      try {
        const res = await triggerMetaSync(productId);
        if (res.success) {
          toast.success('Product synced to Meta catalog successfully');
          setProducts(prev => prev.map(p => p.id === productId ? { 
            ...p, 
            meta_sync_status: 'synced', 
            meta_sync_error: null,
            meta_last_synced_at: new Date().toISOString()
          } : p));
        } else {
          const isRateLimit = res.isRateLimited || res.error?.includes('too many calls') || res.error?.includes('busy') || res.error?.includes('rate limit');
          if (isRateLimit) {
            toast.info('Meta catalog queue is busy right now. Product is queued and will sync automatically via the hourly feed.');
          } else {
            toast.error(`Failed to sync: ${res.error}`);
            setProducts(prev => prev.map(p => p.id === productId ? { 
              ...p, 
              meta_sync_status: 'error', 
              meta_sync_error: res.error 
            } : p));
          }
        }
      } catch {
        toast.error('Sync failed');
      }
    });
  };

  // Compute counts for the status tabs
  const tabCounts = useMemo(() => {
    let visible = 0;
    let featured = 0;
    let lowStock = 0;
    let hidden = 0;

    for (const p of products) {
      if (p.is_active) visible++;
      else hidden++;
      if (p.is_featured) featured++;
      const opt = getProductOptionSummary(p);
      if (opt.totalStock < 5) lowStock++;
    }

    return {
      all: products.length,
      visible,
      featured,
      low_stock: lowStock,
      hidden,
    };
  }, [products]);

  // Tab filter first
  const tabScoped = useMemo(() => {
    if (activeTab === 'visible') return products.filter(p => p.is_active);
    if (activeTab === 'featured') return products.filter(p => p.is_featured);
    if (activeTab === 'low_stock') {
      return products.filter(p => {
        const opt = getProductOptionSummary(p);
        return opt.totalStock < 5;
      });
    }
    if (activeTab === 'hidden') return products.filter(p => !p.is_active);
    return products;
  }, [products, activeTab]);

  // Category filter next (keeps admin scoping), then the shared ranking engine
  // handles the text query (title → sku → variant → short → tags → category → long).
  const categoryScoped = tabScoped.filter(p => {
    if (selectedCategory === 'all') return true;
    if (p.product_categories && p.product_categories.length > 0) {
      return p.product_categories.some(pc => pc.category_id === selectedCategory);
    }
    return p.category_id === selectedCategory;
  });

  const baseFilteredProducts = searchQuery.trim()
    ? rankProducts(categoryScoped, searchQuery)
    : categoryScoped;

  const filteredProducts = (searchQuery.trim() || sortBy === 'manual')
    ? baseFilteredProducts
    : applySort(
        baseFilteredProducts.map((p) => ({ ...p, price: getEffectiveProductPrice(p, settings).price })),
        sortBy
      );

  const totalFiltered = filteredProducts.length;
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  return (
    <div className="space-y-6">
      {/* Search & Actions header */}
      <ProductListToolbar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCategory={selectedCategory}
        setSelectedCategory={setSelectedCategory}
        sortBy={sortBy}
        setSortBy={setSortBy}
        availableCategories={availableCategories}
        settings={settings}
        syncingAll={syncingAll}
        syncingFailed={syncingFailed}
        isBusy={isBusy}
        pendingKey={pendingKey}
        onSyncAll={handleSyncAll}
        onSyncFailed={handleSyncFailed}
        onOpenImportExport={() => setIsImportExportOpen(true)}
        setCurrentPage={setCurrentPage}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setSelectedProductIds([]);
        }}
        tabCounts={tabCounts}
      />

      {/* Bulk action toolbar */}
      <ProductListBulkActions
        selectedProductIds={selectedProductIds}
        setSelectedProductIds={setSelectedProductIds}
        settings={settings}
        onBulkFeatured={handleBulkFeatured}
        onBulkMetaSync={handleBulkMetaSync}
        onBulkDelete={handleBulkDelete}
        pendingKey={pendingKey}
        isBusy={isBusy}
      />

      {/* Table listing */}
      <ProductListTable
        filteredProducts={filteredProducts}
        paginatedProducts={paginatedProducts}
        selectedProductIds={selectedProductIds}
        setSelectedProductIds={setSelectedProductIds}
        settings={settings}
        pendingKey={pendingKey}
        isBusy={isBusy}
        setPreviewImageUrl={setPreviewImageUrl}
        handleToggleActive={handleToggleActive}
        handleToggleFeatured={handleToggleFeatured}
        handleSingleSync={handleSingleSync}
        handleEditProduct={handleEditProduct}
        handleDelete={handleDelete}
      />

      <PaginationFooter
        totalItems={totalFiltered}
        pageSize={pageSize}
        currentPage={currentPage}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      />

      <ImportExportModal
        isOpen={isImportExportOpen}
        onClose={() => setIsImportExportOpen(false)}
        products={products}
        onImportComplete={() => {
          window.location.reload();
        }}
      />
      
      <ImagePreviewModal 
        url={previewImageUrl} 
        onClose={() => setPreviewImageUrl(null)} 
      />
    </div>
  );
}
