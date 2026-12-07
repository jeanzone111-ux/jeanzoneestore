import { NextResponse } from 'next/server';
import { getProducts } from '@/lib/services/products';
import type { Product } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Strip heavy PDP-only / editorial fields so the storefront search index stays
 * lightweight while keeping every field needed for instant client ranking,
 * multi-category matching, synonym search, variation hints, and live sale price.
 */
function toCompactSearchProduct(p: Product) {
  const primaryImage = p.images?.find((img) => img.is_primary) || p.images?.[0];
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    short_description: p.short_description,
    price: p.price,
    compare_price: p.compare_price,
    sku: p.sku,
    category_id: p.category_id,
    category: p.category
      ? {
          id: p.category.id,
          name: p.category.name,
          slug: p.category.slug,
          sort_order: p.category.sort_order,
          active: p.category.active,
          created_at: p.category.created_at,
          updated_at: p.category.updated_at,
        }
      : undefined,
    product_categories: (p.product_categories || []).map((pc) => ({
      category_id: pc.category_id,
      category: pc.category ? { id: pc.category.id, name: pc.category.name, slug: pc.category.slug } : undefined,
    })),
    stock: p.stock,
    has_variants: p.has_variants,
    is_service: p.is_service,
    is_featured: p.is_featured,
    is_active: p.is_active,
    enable_swatches: p.enable_swatches,
    show_swatches_on_archive: p.show_swatches_on_archive,
    tags: p.tags || [],
    images: primaryImage ? [primaryImage] : [],
    variants: (p.variants || [])
      .filter((v) => v.active)
      .map((v) => ({
        id: v.id,
        product_id: v.product_id,
        color: v.color,
        size: v.size,
        material: v.material,
        custom_value: v.custom_value,
        sku: v.sku,
        price: v.price,
        compare_price: v.compare_price,
        stock: v.stock,
        active: v.active,
        sort_order: v.sort_order,
      })),
    modifiers: [],
    rating: p.rating,
    reviews_count: p.reviews_count,
    sort_order: p.sort_order,
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

/**
 * GET /api/search/catalog
 * Server-cached storefront catalog index for NavbarSearchModal.
 * Reads from Next.js `unstable_cache` ('products' tag, invalidated instantly on
 * every product / price / flash-sale save via `revalidateStorefrontEdge`).
 */
export async function GET() {
  try {
    const allProducts = await getProducts();
    const compact = allProducts.map(toCompactSearchProduct);

    return NextResponse.json(
      { products: compact, total: compact.length },
      {
        headers: {
          'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
        },
      }
    );
  } catch (error) {
    console.error('[/api/search/catalog] Error:', error);
    return NextResponse.json(
      { products: [], total: 0, error: 'Failed to load search catalog' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
