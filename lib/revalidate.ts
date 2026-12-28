import { getSiteUrl } from '@/lib/site-url-server';
import { STORE_SETTINGS_ID } from '@/lib/config/singleton-ids';
import { notifyGoogleIndexing } from '@/lib/googleIndexing';
import { pingIndexNow } from '@/lib/indexNow';

type RevalidateTagFn = (tag: string) => void;
type RevalidatePathFn = (path: string, type?: 'layout' | 'page') => void;

let cacheMethodsPromise: Promise<{ revalidateTag: RevalidateTagFn; revalidatePath: RevalidatePathFn }> | null = null;

async function getCacheMethods(): Promise<{ revalidateTag: RevalidateTagFn; revalidatePath: RevalidatePathFn }> {
  if (typeof window !== 'undefined') {
    return {
      revalidateTag: () => {},
      revalidatePath: () => {},
    };
  }
  if (!cacheMethodsPromise) {
    cacheMethodsPromise = (async () => {
      try {
        let mod: { revalidateTag?: (tag: string, ...args: unknown[]) => void; revalidatePath?: RevalidatePathFn };
        try {
          mod = (await import('next/cache')) as unknown as typeof mod;
        } catch {
          // In Node ESM runtime Next.js exports next/cache.js
          mod = (await import('next/cache.js' as string)) as unknown as typeof mod;
        }
        const safeTag: RevalidateTagFn = (tag: string) => {
          try {
            if (typeof mod?.revalidateTag === 'function') {
              mod.revalidateTag(tag);
            }
          } catch (err) {
            console.warn(`[revalidateTag] Failed for tag ${tag}:`, err);
          }
        };
        const safePath: RevalidatePathFn = (path: string, type?: 'layout' | 'page') => {
          try {
            if (typeof mod?.revalidatePath === 'function') {
              mod.revalidatePath(path, type);
            }
          } catch (err) {
            console.warn(`[revalidatePath] Failed for path ${path}:`, err);
          }
        };
        return {
          revalidateTag: safeTag,
          revalidatePath: safePath,
        };
      } catch {
        return {
          revalidateTag: () => {},
          revalidatePath: () => {},
        };
      }
    })();
  }
  return cacheMethodsPromise;
}

interface R2BucketBinding {
  list?: (opts: { limit: number; cursor?: string }) => Promise<{
    objects?: Array<{ key: string }>;
    truncated?: boolean;
    cursor?: string;
  }>;
  delete?: (keys: string[]) => Promise<void>;
}

interface CloudflareEnv {
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  MULTI_STORE_CLOUDFLARE_CONFIG?: string;
  NEXT_INC_CACHE_R2_BUCKET?: R2BucketBinding;
  [key: string]: unknown;
}

export function getCloudflareRuntimeContext(): {
  env?: CloudflareEnv;
  ctx?: { waitUntil: (p: Promise<unknown>) => void };
} | null {
  try {
    const sym = Symbol.for('__cloudflare-context__');
    const ctx = (globalThis as Record<symbol, unknown>)[sym];
    if (ctx && typeof ctx === 'object') {
      return ctx as { env?: CloudflareEnv; ctx?: { waitUntil: (p: Promise<unknown>) => void } };
    }
  } catch {}
  return null;
}

let cachedSiteUrl: string | null = null;

async function resolveSiteUrl(): Promise<string> {
  if (cachedSiteUrl) return cachedSiteUrl;
  const cfCtx = getCloudflareRuntimeContext();
  const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || cfCtx?.env?.NEXT_PUBLIC_SITE_URL;
  if (rawSiteUrl) {
    cachedSiteUrl = String(rawSiteUrl).replace(/\/+$/, '').replace(/^http:\/\//, 'https://');
    return cachedSiteUrl;
  }
  try {
    const { supabaseAdmin } = await import('@/lib/supabase/admin');
    const { data } = await supabaseAdmin
      .from('store_settings')
      .select('store_url')
      .eq('id', STORE_SETTINGS_ID)
      .maybeSingle();
    if (data?.store_url) {
      const resolved = String(data.store_url).replace(/\/+$/, '').replace(/^http:\/\//, 'https://');
      cachedSiteUrl = resolved;
      return resolved;
    }
  } catch (e) {
    console.warn('Failed to resolve dynamic siteUrl via admin:', e);
  }
  const fallbackUrl = await getSiteUrl();
  cachedSiteUrl = fallbackUrl;
  return fallbackUrl;
}

/**
 * TARGETED PURGE STRATEGY (RULE C9 updated — synced with RULE C10 & RULE DUAL-TARGET):
 * - Works identically on Mode A (Cloudflare Workers $5 plan) and Mode B (Legacy Vercel).
 * - Product/category/banner/homepage-section/vertical saves: Next.js revalidateTag/revalidatePath + Cloudflare Edge targeted purge.
 * - Global/layout-level saves (theme, store settings, storefrontEdge): purgeCloudflareEverything() — every page affected.
 * - Post-deploy + Manual "Purge Cache" button: purgeCloudflareEverything() always.
 */
function isCloudflarePurgeDisabled(): boolean {
  const cfCtx = getCloudflareRuntimeContext();
  return (
    process.env.SKIP_CLOUDFLARE_PURGE === 'true' ||
    cfCtx?.env?.SKIP_CLOUDFLARE_PURGE === 'true'
  );
}

function getCloudflareConfigs(): Array<{ zoneId: string; apiToken: string; name?: string }> {
  const cfConfigs: Array<{ zoneId: string; apiToken: string; name?: string }> = [];

  const cfCtx = getCloudflareRuntimeContext();

  // Direct store credentials always take precedence (RULE CRED-ENVBACKUP)
  // Check process.env (Vercel / Node) AND cfCtx.env (Cloudflare Workers)
  const zone = (process.env.CLOUDFLARE_ZONE_ID || cfCtx?.env?.CLOUDFLARE_ZONE_ID || '')?.trim();
  const token = (process.env.CLOUDFLARE_API_TOKEN || cfCtx?.env?.CLOUDFLARE_API_TOKEN || '')?.trim();
  if (zone && token) {
    cfConfigs.push({ zoneId: zone, apiToken: token, name: 'Current Store' });
  }

  // Fallback to MULTI_STORE_CLOUDFLARE_CONFIG only if direct env vars are absent
  const multiStoreRaw = process.env.MULTI_STORE_CLOUDFLARE_CONFIG || cfCtx?.env?.MULTI_STORE_CLOUDFLARE_CONFIG;
  if (cfConfigs.length === 0 && multiStoreRaw) {
    try {
      const raw = String(multiStoreRaw).trim();
      let parsed: unknown = null;
      if (raw.startsWith('[')) {
        parsed = JSON.parse(raw);
      } else {
        const decodedStr = Buffer.from(raw, 'base64').toString('utf-8');
        parsed = JSON.parse(decodedStr);
      }
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && 'zoneId' in item && 'apiToken' in item) {
            cfConfigs.push(item as { zoneId: string; apiToken: string; name?: string });
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse MULTI_STORE_CLOUDFLARE_CONFIG', e);
    }
  }

  if (cfConfigs.length === 0) {
    console.warn(`[revalidate] Cloudflare credentials missing. Zone ID: ${Boolean(zone)}, Token: ${Boolean(token)}`);
  }

  return cfConfigs;
}

/**
 * Targeted URL purge on Cloudflare edge (RULE C10):
 * Purges ONLY the specified URLs without wiping the rest of the zone or triggering full-site cache misses.
 * Automatically enforces HTTPS and purges both www and non-www variants to eliminate domain/protocol mismatch.
 */
/**
 * Targeted Purge on Cloudflare Edge:
 * Purges specified Cache-Tags AND specific file URLs with automatic retry (up to 3 attempts).
 * Next.js cache has ALREADY been refreshed before this is called.
 */
async function purgeOriginRamCache(urls: string[] = []): Promise<void> {
  const endpoint = (process.env.VPS_RAM_CACHE_PURGE_URL || '').trim();
  const secret = (process.env.REVALIDATE_SECRET || '').trim();
  if (!endpoint || !secret) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2_500);
  try {
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-revalidate-secret': secret },
      body: JSON.stringify({ urls }),
      signal: controller.signal,
    });
  } catch (err) {
    console.warn('[revalidate] VPS RAM cache purge warning:', err);
  } finally {
    clearTimeout(timer);
  }
}

export async function purgeCloudflareTargeted({
  tags = [],
  urls = [],
  prefixes = [],
}: {
  tags?: string[];
  urls?: string[];
  prefixes?: string[];
}): Promise<void> {
  await purgeOriginRamCache(urls);
  if (isCloudflarePurgeDisabled()) {
    console.log('[revalidate] SKIP_CLOUDFLARE_PURGE=true — skipping targeted Cloudflare purge');
    return;
  }
  const cfConfigs = getCloudflareConfigs();
  if (cfConfigs.length === 0) return;

  const targetFiles = new Set<string>();
  for (const rawUrl of urls) {
    if (!rawUrl) continue;
    const httpsUrl = rawUrl.replace(/^http:\/\//, 'https://');
    const withSlash = httpsUrl.endsWith('/') ? httpsUrl : `${httpsUrl}/`;
    const noSlash = httpsUrl.endsWith('/') ? httpsUrl.slice(0, -1) : httpsUrl;

    [withSlash, noSlash].forEach((u) => {
      targetFiles.add(u);
      if (u.includes('://www.')) {
        targetFiles.add(u.replace('://www.', '://'));
      } else {
        targetFiles.add(u.replace('://', '://www.'));
      }
    });
  }

  const fileList = Array.from(targetFiles);
  const cleanTags = Array.from(new Set(tags.filter(Boolean)));
  const cleanPrefixes = Array.from(new Set(prefixes.filter(Boolean)));

  const payload: Record<string, unknown> = {};
  if (fileList.length > 0) payload.files = fileList;
  if (cleanTags.length > 0) payload.tags = cleanTags;
  if (cleanPrefixes.length > 0) payload.prefixes = cleanPrefixes;

  if (Object.keys(payload).length === 0) return;

  for (const cfg of cfConfigs) {
    let attempts = 0;
    const MAX_RETRIES = 3;
    while (attempts < MAX_RETRIES) {
      attempts++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4_000);
      try {
        const res = await fetch(
          `https://api.cloudflare.com/client/v4/zones/${cfg.zoneId}/purge_cache`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cfg.apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          }
        );
        const data = await res.json();
        if (res.ok && data.success) {
          console.log(
            `[revalidate] Targeted CF purge succeeded (attempt ${attempts}) on ${cfg.name || cfg.zoneId} (tags: ${cleanTags.length}, files: ${fileList.length})`
          );
          break;
        } else {
          console.error(
            `[revalidate] CF purge error (attempt ${attempts}) on ${cfg.name || cfg.zoneId}:`,
            data.errors || data
          );
          if (attempts < MAX_RETRIES) await new Promise((r) => setTimeout(r, 800 * attempts));
        }
      } catch (err) {
        console.error(
          `[revalidate] CF purge network error (attempt ${attempts}) on ${cfg.name || cfg.zoneId}:`,
          err
        );
        if (attempts < MAX_RETRIES) await new Promise((r) => setTimeout(r, 800 * attempts));
      } finally {
        clearTimeout(timer);
      }
    }
  }
}

export async function purgeCloudflareUrls(urls: string[]): Promise<void> {
  return purgeCloudflareTargeted({ urls });
}
/**
 * RULE C19 — Dual-Layer Cloudflare Worker Cache Purge.
 * Purges the OpenNext Next.js Incremental Cache stored in the R2 bucket (NEXT_INC_CACHE_R2_BUCKET).
 * Supports both Cloudflare Worker runtime binding and S3 API fallback for Server Actions / scripts.
 */
export async function purgeR2IncrementalCache(): Promise<void> {
  if (isCloudflarePurgeDisabled()) {
    return;
  }
  try {
    const cfCtx = getCloudflareRuntimeContext();
    const r2Binding = cfCtx?.env?.NEXT_INC_CACHE_R2_BUCKET;

    // Mode A: Worker runtime with native R2 binding
    if (r2Binding && typeof r2Binding.list === 'function' && typeof r2Binding.delete === 'function') {
      let truncated = true;
      let cursor: string | undefined = undefined;
      while (truncated) {
        const list = await r2Binding.list({ limit: 1000, cursor });
        if (list.objects && list.objects.length > 0) {
          const keys = list.objects.map((o) => o.key);
          await r2Binding.delete(keys);
        }
        truncated = Boolean(list.truncated);
        cursor = list.cursor;
      }
      console.log('[revalidate] Successfully wiped R2 NEXT_INC_CACHE_R2_BUCKET via native binding');
      return;
    }

    // Fallback Mode: S3 Client for Node/Vercel/CLI
    const accountId = process.env.CF_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucketName = process.env.NEXT_INC_CACHE_R2_BUCKET || 'totvogue-next-cache';

    if (accountId && accessKeyId && secretAccessKey) {
      const { S3Client, ListObjectsV2Command, DeleteObjectsCommand } = await import('@aws-sdk/client-s3');
      const s3 = new S3Client({
        region: 'auto',
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId, secretAccessKey },
      });

      let hasMore = true;
      while (hasMore) {
        const listRes = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucketName,
            MaxKeys: 1000,
          })
        );
        const contents = listRes.Contents || [];
        if (contents.length === 0) break;

        await s3.send(
          new DeleteObjectsCommand({
            Bucket: bucketName,
            Delete: { Objects: contents.map((c) => ({ Key: c.Key })), Quiet: true },
          })
        );
        hasMore = Boolean(listRes.IsTruncated);
      }
      console.log(`[revalidate] Successfully wiped R2 bucket "${bucketName}" via S3 API`);
    }
  } catch (err) {
    console.warn('[revalidate] purgeR2IncrementalCache warning:', err);
  }
}

async function purgeCloudflareEverything() {
  await purgeOriginRamCache([]);
  if (isCloudflarePurgeDisabled()) {
    console.log('[revalidate] SKIP_CLOUDFLARE_PURGE=true — skipping full Cloudflare/R2 purge');
    return;
  }
  await purgeR2IncrementalCache();

  const cfConfigs = getCloudflareConfigs();
  if (cfConfigs.length === 0) {
    console.warn('Cloudflare credentials missing. Skipping complete cache purge.');
    return;
  }

  for (const cfg of cfConfigs) {
    let attempts = 0;
    const MAX_RETRIES = 3;
    while (attempts < MAX_RETRIES) {
      attempts++;
      try {
        const res = await fetch(
          `https://api.cloudflare.com/client/v4/zones/${cfg.zoneId}/purge_cache`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cfg.apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ purge_everything: true }),
          }
        );

        const data = await res.json();
        if (res.ok && data.success) {
          console.log(`Successfully purged Cloudflare everything on attempt ${attempts} for ${cfg.name || cfg.zoneId}`);
          break;
        } else {
          console.error(`Failed to purge Cloudflare for ${cfg.name || cfg.zoneId} (attempt ${attempts}):`, data);
          if (attempts < MAX_RETRIES) await new Promise((r) => setTimeout(r, 800 * attempts));
        }
      } catch (error) {
        console.error(`Error purging Cloudflare for ${cfg.name || cfg.zoneId} (attempt ${attempts}):`, error);
        if (attempts < MAX_RETRIES) await new Promise((r) => setTimeout(r, 800 * attempts));
      }
    }
  }
}

export async function revalidateProduct(
  slug: string,
  actionOrCategorySlugs: 'UPDATED' | 'DELETED' | string[] = 'UPDATED',
  categorySlugs?: string[]
) {
  let action: 'UPDATED' | 'DELETED' = 'UPDATED';
  let resolvedCategorySlugs: string[] = [];

  if (Array.isArray(actionOrCategorySlugs)) {
    resolvedCategorySlugs = actionOrCategorySlugs;
    action = 'UPDATED';
  } else if (typeof actionOrCategorySlugs === 'string') {
    action = actionOrCategorySlugs;
    if (categorySlugs && Array.isArray(categorySlugs)) {
      resolvedCategorySlugs = categorySlugs;
    }
  }

  try {
    // 1. Targeted Next.js cache refresh ONLY for the changed product + its categories.
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    const safeTag = slug.replace(/[^a-zA-Z0-9-_]/g, '_');
    revalidateTag(`product-${slug}`);
    revalidateTag(`product-${safeTag}`);
    revalidateTag('products');
    revalidateTag('products-admin');
    if (action !== 'DELETED') {
      revalidatePath(`/product/${slug}`);
    }

    if (resolvedCategorySlugs.length > 0) {
      for (const cat of resolvedCategorySlugs) {
        if (cat) {
          revalidatePath(`/category/${cat}`);
          revalidateTag(`category-${cat}`);
        }
      }
    }

    const siteUrl = await resolveSiteUrl();
    const productUrl = `${siteUrl}/product/${slug}`;

    const purgeUrls = [productUrl];
    const purgeTags = [`product-${slug}`, `product-${safeTag}`];
    if (resolvedCategorySlugs.length > 0) {
      for (const cat of resolvedCategorySlugs) {
        if (cat) {
          purgeUrls.push(`${siteUrl}/category/${cat}`);
          purgeTags.push(`category-${cat}`);
        }
      }
    }

    // 2. Single targeted Cloudflare purge in background (never blocks save, never wipes whole site).
    await revalidateAfterResponse(async () => {
      await purgeCloudflareTargeted({ tags: purgeTags, urls: purgeUrls });
    });

    if (process.env.AUTO_INDEXING_ON_SAVE === 'true') {
      await revalidateAfterResponse(async () => {
        if (action === 'DELETED') {
          await notifyGoogleIndexing(productUrl, 'URL_DELETED');
        } else {
          await notifyGoogleIndexing(productUrl, 'URL_UPDATED');
        }
        await pingIndexNow([productUrl], siteUrl);
      });
    }
    console.log(`[revalidate] Product ${action}: ${slug}`);
  } catch (error) {
    console.error(`Error in revalidateProduct for ${slug}:`, error);
  }
}

/** Public wrapper so route handlers can schedule a follow-up edge purge. */
export async function purgeAllCloudflareZones(): Promise<void> {
  await purgeCloudflareEverything();
}

/**
 * Fallback for DB triggers that send only `{ type, table }` (no row data).
 */
export async function revalidateAllProducts() {
  try {
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    revalidateTag('products');
    revalidateTag('homepage');
    revalidateTag('reviews');
    revalidateTag('meta-catalog');

    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/api/meta/catalog.xml');

    const siteUrl = await resolveSiteUrl();
    await revalidateAfterResponse(async () => {
      await purgeR2IncrementalCache();
      await purgeCloudflareTargeted({
        tags: ['products', 'homepage', 'shop', 'meta-catalog'],
        urls: [`${siteUrl}/`, `${siteUrl}/shop`, `${siteUrl}/api/meta/catalog.xml`],
      });
    });
    console.log('[revalidate] All product tags refreshed (edge purge scheduled in background)');
  } catch (error) {
    console.error('Error in revalidateAllProducts:', error);
  }
}

export async function revalidateBanner() {
  try {
    // 1. Next.js refresh FIRST
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    revalidateTag('banners');
    revalidateTag('homepage');
    revalidateTag('homepage_sections');
    revalidateTag('products');
    revalidateTag('verticals');

    // Purge canonical page routing cache (never revalidate /admin layout synchronously on save)
    revalidatePath('/');
    revalidatePath('/shop');

    const siteUrl = await resolveSiteUrl();
    const purgeUrls = [`${siteUrl}/`];
    if (siteUrl.includes('://www.')) {
      purgeUrls.push(siteUrl.replace('://www.', '://') + '/');
    } else if (!siteUrl.includes('localhost') && !siteUrl.includes('.workers.dev')) {
      purgeUrls.push(siteUrl.replace('://', '://www.') + '/');
    }

    // 2. Cloudflare targeted purge in background (never blocks the save)
    await revalidateAfterResponse(async () => {
      await purgeCloudflareTargeted({
        tags: ['homepage', 'banners'],
        urls: purgeUrls,
      });
    });

    console.log('[revalidate] Banners & homepage revalidated');
  } catch (error) {
    console.error('Error in revalidateBanner:', error);
  }
}

export async function revalidateCategory(slug: string, action: 'UPDATED' | 'DELETED' = 'UPDATED') {
  try {
    // 1. Targeted Next.js refresh ONLY for this category (never wipe / or /shop globally)
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    revalidateTag(`category-${slug}`);
    revalidateTag('categories');
    if (action !== 'DELETED') revalidatePath(`/category/${slug}`);

    const siteUrl = await resolveSiteUrl();
    const categoryUrl = `${siteUrl}/category/${slug}`;

    // 2. Single targeted Cloudflare purge in background (never blocks save)
    const catPurgePayload = {
      tags: ['categories', `category-${slug}`],
      urls: [categoryUrl],
    };
    await revalidateAfterResponse(async () => {
      await purgeCloudflareTargeted(catPurgePayload);
    });

    if (process.env.AUTO_INDEXING_ON_SAVE === 'true') {
      await revalidateAfterResponse(async () => {
        if (action === 'DELETED') {
          await notifyGoogleIndexing(categoryUrl, 'URL_DELETED');
        } else {
          await notifyGoogleIndexing(categoryUrl, 'URL_UPDATED');
        }
        await pingIndexNow([categoryUrl], siteUrl);
      });
    }
    console.log(`[revalidate] Category ${action}: ${slug}`);
  } catch (error) {
    console.error(`Error in revalidateCategory for ${slug}:`, error);
  }
}

export async function revalidateHomepage() {
  try {
    // 1. Next.js refresh FIRST
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    revalidateTag('homepage');
    revalidateTag('products');
    revalidateTag('verticals');

    revalidatePath('/');
    revalidatePath('/shop');

    const dynamicSiteUrl = await resolveSiteUrl();
    const urls = [
      `${dynamicSiteUrl}/`,
      `${dynamicSiteUrl}/shop`,
    ];

    // 2. Cloudflare targeted purge in background (never blocks the save)
    await revalidateAfterResponse(async () => {
      await purgeCloudflareTargeted({
        tags: ['homepage', 'banners'],
        urls: [`${dynamicSiteUrl}/`],
      });
    });

    if (process.env.AUTO_INDEXING_ON_SAVE === 'true') {
      await revalidateAfterResponse(async () => {
        for (const url of urls) {
          await notifyGoogleIndexing(url, 'URL_UPDATED');
        }
        await pingIndexNow(urls, dynamicSiteUrl);
      });
    }
    console.log('[revalidate] Homepage revalidated');
  } catch (error) {
    console.error('Error in revalidateHomepage:', error);
  }
}

export async function revalidateVertical(slug: string) {
  try {
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    revalidateTag('verticals');
    revalidateTag('homepage');
    revalidateTag('products');
    revalidateTag('homepage_sections');

    revalidatePath('/store');
    revalidatePath(`/store/${slug}`);
    revalidatePath(`/store/${slug}/shop`);
    revalidatePath('/');

    // Targeted Cloudflare purge for this vertical only — never wipe whole site
    const siteUrl = await resolveSiteUrl();
    await revalidateAfterResponse(async () => {
      await purgeCloudflareTargeted({
        tags: ['verticals', `vertical-${slug}`],
        urls: [`${siteUrl}/store`, `${siteUrl}/store/${slug}`, `${siteUrl}/store/${slug}/shop`],
      });
    });

    console.log(`[revalidate] Vertical revalidated: ${slug}`);
  } catch (error) {
    console.error(`Error in revalidateVertical for ${slug}:`, error);
  }
}

export async function revalidateTagSafe(tag: string) {
  try {
    const { revalidateTag } = await getCacheMethods();
    revalidateTag(tag);
  } catch (error) {
    console.error(`Error in revalidateTagSafe for tag ${tag}:`, error);
  }
}

/**
 * RULE C10 — storefront-visible ADMIN write invalidation.
 *
 * For admin-initiated writes to storefront-visible domains that don't have a
 * dedicated per-slug revalidator (collections, coupons, badges, size guides,
 * social proof, payment/shipping methods, admin review moderation), this
 * invalidates the given Next.js tags AND runs targeted Cloudflare URL purges —
 * so the change is never left stale at the CDN edge without wiping the whole site.
 */
export async function revalidateStorefrontEdge(...tags: string[]): Promise<void> {
  try {
    const { revalidateTag } = await getCacheMethods();
    for (const tag of tags) revalidateTag(tag);

    const cleanTags = Array.from(new Set(tags.filter(Boolean)));
    if (cleanTags.length > 0) {
      await revalidateAfterResponse(async () => {
        await purgeCloudflareTargeted({ tags: cleanTags });
      });
    }

    console.log(`[revalidate] Targeted edge purge for tags: ${tags.join(', ')}`);
  } catch (error) {
    console.error(`Error in revalidateStorefrontEdge for tags ${tags.join(', ')}:`, error);
  }
}

/**
 * Lightweight batch revalidation for POS sync (catalog + stock).
 * Only invalidates the data tags touched by one sync batch — never layout paths,
 * never full zone/R2 wipes — so unrelated storefront/admin pages stay hot.
 */
export async function revalidateSyncBatch(input: {
  productSlugs?: string[];
  categorySlugs?: string[];
}): Promise<void> {
  try {
    const productSlugs = Array.from(
      new Set((input.productSlugs ?? []).map((s) => (s || '').trim()).filter(Boolean))
    );
    const categorySlugs = Array.from(
      new Set((input.categorySlugs ?? []).map((s) => (s || '').trim()).filter(Boolean))
    );
    if (productSlugs.length === 0 && categorySlugs.length === 0) return;

    const { revalidateTag } = await getCacheMethods();
    for (const slug of productSlugs) {
      const safe = slug.replace(/[^a-zA-Z0-9-_]/g, '_');
      revalidateTag(`product-${slug}`);
      revalidateTag(`product-${safe}`);
    }
    if (categorySlugs.length > 0) {
      for (const slug of categorySlugs) {
        revalidateTag(`category-${slug}`);
      }
    }

    const siteUrl = await resolveSiteUrl();
    const urls = [
      ...productSlugs.slice(0, 100).map((slug) => `${siteUrl}/product/${slug}`),
      ...categorySlugs.slice(0, 100).map((slug) => `${siteUrl}/category/${slug}`),
    ];
    const tags = [
      ...productSlugs.flatMap((slug) => [`product-${slug}`]),
      ...categorySlugs.map((slug) => `category-${slug}`),
    ];
    if (urls.length > 0 || tags.length > 0) {
      await revalidateAfterResponse(async () => {
        await purgeCloudflareTargeted({ tags, urls });
      });
    }
  } catch (error) {
    console.error('[revalidateSyncBatch] error:', error);
  }
}

export async function revalidateSettings() {
  try {
    const { revalidateTag, revalidatePath } = await getCacheMethods();
    revalidateTag('settings');
    revalidateTag('homepage');
    revalidateTag('homepage_sections');
    revalidateTag('products');
    revalidateTag('categories');
    revalidateTag('banners');
    revalidateTag('verticals');
    revalidateTag('collections');
    revalidateTag('meta-catalog');

    // Revalidate storefront layout (never block admin layout synchronously on save)
    revalidatePath('/', 'layout');
    revalidatePath('/api/meta/catalog.xml');

    await revalidateAfterResponse(async () => {
      await purgeCloudflareEverything();
    });
    console.log('[revalidate] Settings revalidated (complete Cloudflare purge scheduled in background)');
  } catch (error) {
    console.error('Error in revalidateSettings:', error);
    throw error;
  }
}

/**
 * RULE C10 — Single shared cache-invalidation entry point.
 * EVERY admin write path (create/update/delete of any entity) should call this so cache
 * invalidation across all layers (Next.js tags/paths + Cloudflare full-zone purge) is
 * guaranteed and consistent — no per-handler custom purge, no manual "Purge Cache" needed.
 *
 * For entities that don't map to a specific domain revalidator, this falls back to a
 * settings-level purge (tags + full Cloudflare zone purge), which is always safe.
 */
export type WriteEntity =
  | 'product'
  | 'category'
  | 'banner'
  | 'homepage'
  | 'vertical'
  | 'settings'
  | string;

export async function revalidateEntity(
  entity: WriteEntity,
  slug?: string,
  action: 'UPDATED' | 'DELETED' = 'UPDATED',
): Promise<void> {
  switch (entity) {
    case 'product':
      if (slug) return void (await revalidateProduct(slug, action));
      break;
    case 'category':
      if (slug) return void (await revalidateCategory(slug, action));
      break;
    case 'banner':
      return void (await revalidateBanner());
    case 'homepage':
      return void (await revalidateHomepage());
    case 'vertical':
      if (slug) return void (await revalidateVertical(slug));
      break;
    case 'settings':
      return void (await revalidateSettings());
  }
  // Fallback for any other table/entity: tag by name (if a matching cache tag exists)
  // + always purge everything so no stale data can leak (RULE C10 / OP2).
  await revalidateTagSafe(entity);
  await revalidateSettings();
}

// Exposed for the emergency "Purge Cache" button only (normal saves must NOT depend on it — RULE C10).
export { purgeCloudflareEverything };

/**
 * Run a cache-invalidation task AFTER the HTTP response is sent, so admin saves
 * return instantly instead of blocking on the (network-bound) full Cloudflare
 * zone purge. Uses Next.js `after()` when in a request scope (reliable on
 * Vercel — the function stays alive for the task); falls back to inline await
 * when called outside a request (scripts, webhooks).
 *
 * Trade-off: the storefront reflects a moment later (once the background purge
 * finishes) instead of after the save's await — but the admin UI no longer hangs.
 */
export async function revalidateAfterResponse(task: () => Promise<void>): Promise<void> {
  const cfCtx = getCloudflareRuntimeContext();
  if (cfCtx?.ctx?.waitUntil && typeof cfCtx.ctx.waitUntil === 'function') {
    try {
      cfCtx.ctx.waitUntil(task());
      return;
    } catch (err) {
      console.warn('[revalidateAfterResponse] Cloudflare waitUntil failed, falling back:', err);
    }
  }

  try {
    const { after } = await import('next/server');
    if (typeof after === 'function') {
      after(task);
      return;
    }
  } catch {
    // next/server after() unavailable or outside request scope
  }

  // Never block the admin save on network cache purges — run in background and log failures.
  void task().catch((err) => console.error('[revalidate] background task failed:', err));
}
