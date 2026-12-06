import type { Product } from '@/lib/types';

/**
 * Shared browser-side cache for the storefront live-search catalog (`/api/search/catalog`).
 *
 * Why this exists:
 * 1. Prevents hitting Supabase PostgREST directly from every page on first Search click.
 * 2. Deduplicates concurrent loads (`inflightPromise`) and carries an 8s timeout so the
 *    search popup never gets stuck spinning forever.
 * 3. Server side reads from Next.js `unstable_cache` (tagged `'products'`) with active
 *    Flash Sale discounts applied — invalidated instantly on admin saves (`revalidateStorefrontEdge`).
 */
const CATALOG_CACHE_TTL_MS = 60_000; // 60s client freshness window
const CATALOG_STALE_REFRESH_MS = 30_000; // silent background refresh after 30s

let cachedCatalog: { products: Product[]; ts: number } | null = null;
let inflightPromise: Promise<Product[]> | null = null;

async function fetchCatalogFromApi(): Promise<Product[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(new Error('Catalog fetch timeout')), 15_000);
  try {
    const res = await fetch('/api/search/catalog', {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Search catalog error (${res.status})`);
    }
    const data = await res.json();
    const products = Array.isArray(data.products) ? (data.products as Product[]) : [];
    cachedCatalog = { products, ts: Date.now() };
    return products;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getCachedSearchCatalog(options?: { forceRefresh?: boolean }): Promise<Product[]> {
  const forceRefresh = options?.forceRefresh === true;
  const now = Date.now();

  if (!forceRefresh && cachedCatalog) {
    const age = now - cachedCatalog.ts;
    if (age < CATALOG_CACHE_TTL_MS) {
      // Serve 0ms from memory; if > 30s old, trigger quiet background refresh
      if (age > CATALOG_STALE_REFRESH_MS && !inflightPromise) {
        inflightPromise = fetchCatalogFromApi()
          .catch(() => cachedCatalog?.products ?? [])
          .finally(() => {
            inflightPromise = null;
          });
      }
      return cachedCatalog.products;
    }
  }

  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = fetchCatalogFromApi().finally(() => {
    inflightPromise = null;
  });

  return inflightPromise;
}

export function invalidateClientSearchCatalog(): void {
  cachedCatalog = null;
}
