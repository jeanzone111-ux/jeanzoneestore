import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { gzipSync, gunzipSync } from 'node:zlib';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getSettings } from '@/lib/services/settings';
import { generateMetaCatalogXml } from '@/lib/meta/catalogXml';
import type { Product, ProductImage, ProductVariant } from '@/lib/types';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 1000;
const MAX_CATALOG_PRODUCTS = 5000;

interface RawImageRow {
  id: string;
  url: string;
  alt?: string | null;
  sort_order?: number | null;
  is_primary?: boolean | null;
  created_at?: string;
}

interface RawVariantRow {
  id: string;
  product_id?: string;
  color?: string | null;
  size?: string | null;
  material?: string | null;
  custom_option?: string | null;
  custom_value?: string | null;
  price?: number | string | null;
  compare_price?: number | string | null;
  stock?: number | null;
  sku?: string | null;
  image_url?: string | null;
  active?: boolean | null;
  sort_order?: number | null;
}

interface RawCatalogProductRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number | string | null;
  compare_price: number | string | null;
  category_id: string | null;
  stock: number | null;
  has_variants: boolean | null;
  is_service: boolean | null;
  is_featured: boolean | null;
  is_active: boolean | null;
  tags: string[] | null;
  created_at: string | null;
  updated_at: string | null;
  product_images: unknown;
  product_variants: unknown;
}

async function fetchAllCatalogProducts(): Promise<RawCatalogProductRow[]> {
  const allRows: RawCatalogProductRow[] = [];

  for (let from = 0; from < MAX_CATALOG_PRODUCTS; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabaseAdmin
      .from('products')
      .select(`
        id,
        name,
        slug,
        description,
        price,
        compare_price,
        category_id,
        stock,
        has_variants,
        is_service,
        is_featured,
        is_active,
        tags,
        created_at,
        updated_at,
        product_images (
          id,
          url,
          alt,
          sort_order,
          is_primary,
          created_at
        ),
        product_variants (
          id,
          product_id,
          color,
          size,
          material,
          custom_option,
          custom_value,
          price,
          compare_price,
          stock,
          sku,
          image_url,
          active,
          sort_order
        )
      `)
      .is('deleted_at', null)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw error;
    }

    const batch = (data ?? []) as unknown as RawCatalogProductRow[];
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) {
      break;
    }
  }

  return allRows;
}

async function buildMetaCatalogXmlGzB64(originFallback: string): Promise<string> {
  const [settings, mappingsRes, dbProducts] = await Promise.all([
    getSettings(),
    supabaseAdmin
      .from('meta_category_mapping')
      .select('store_category_id, meta_category'),
    fetchAllCatalogProducts(),
  ]);

  // Dynamic URL resolution: prefer store_url or NEXT_PUBLIC_SITE_URL, fallback to request origin (RULE MD1 & E2)
  const siteUrl =
    settings?.store_url?.replace(/\/+$/, '') ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') ||
    originFallback;

  const categoryMap: Record<string, string> = {};
  (mappingsRes.data || []).forEach((m) => {
    categoryMap[m.store_category_id] = m.meta_category;
  });

  const formattedProducts: Product[] = dbProducts.map((p) => {
    const rawImgs = Array.isArray(p.product_images) ? (p.product_images as RawImageRow[]) : [];
    const images: ProductImage[] = rawImgs.map((img) => ({
      id: img.id,
      product_id: p.id,
      url: img.url,
      alt: img.alt || undefined,
      sort_order: img.sort_order ?? 0,
      is_primary: Boolean(img.is_primary),
      created_at: img.created_at || new Date().toISOString(),
    }));

    const rawVariants = Array.isArray(p.product_variants) ? (p.product_variants as RawVariantRow[]) : [];
    const variants: ProductVariant[] = rawVariants.map((v) => ({
      id: v.id,
      product_id: p.id,
      color: v.color || undefined,
      size: v.size || undefined,
      material: v.material || undefined,
      custom_option: v.custom_option || undefined,
      custom_value: v.custom_value || undefined,
      price: v.price !== null && v.price !== undefined ? Number(v.price) : undefined,
      compare_price: v.compare_price !== null && v.compare_price !== undefined ? Number(v.compare_price) : undefined,
      stock: v.stock ?? 0,
      sku: v.sku || undefined,
      image_url: v.image_url || undefined,
      active: v.active !== false,
      sort_order: v.sort_order ?? 0,
    }));

    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description || '',
      price: Number(p.price || 0),
      compare_price: p.compare_price ? Number(p.compare_price) : undefined,
      category_id: p.category_id || undefined,
      stock: p.stock ?? 0,
      has_variants: Boolean(p.has_variants),
      is_service: Boolean(p.is_service),
      is_featured: Boolean(p.is_featured),
      is_active: Boolean(p.is_active ?? true),
      enable_swatches: false,
      show_swatches_on_archive: false,
      tags: p.tags || [],
      images,
      variants,
      modifiers: [],
      created_at: p.created_at || new Date().toISOString(),
      updated_at: p.updated_at || new Date().toISOString(),
    };
  });

  const xml = generateMetaCatalogXml(formattedProducts, settings, categoryMap, siteUrl);
  // Compress before storing in Next.js Data Cache so large multi-variant feeds stay well below the 2MB limit.
  return gzipSync(Buffer.from(xml, 'utf8'), { level: 6 }).toString('base64');
}

function getCachedMetaCatalogXmlGzB64(originFallback: string): Promise<string> {
  const cachedFn = unstable_cache(
    async () => buildMetaCatalogXmlGzB64(originFallback),
    ['meta-catalog-xml-v1', originFallback],
    {
      revalidate: 300,
      tags: ['products', 'categories', 'settings', 'meta-catalog'],
    }
  );
  return cachedFn();
}

export async function GET(req: NextRequest) {
  try {
    const originFallback =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') ||
      req.nextUrl.origin;

    const gzB64 = await getCachedMetaCatalogXmlGzB64(originFallback);
    const xmlBuffer = gunzipSync(Buffer.from(gzB64, 'base64'));

    return new NextResponse(xmlBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
        'CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
        'Vary': 'Accept-Encoding',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('[MetaCatalogXml API] Unhandled exception:', err);
    return new NextResponse('Internal server error generating XML catalog', { status: 500 });
  }
}
