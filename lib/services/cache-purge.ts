import 'server-only';

import {
  revalidateSettings,
  revalidateHomepage,
  revalidateBanner,
  revalidateAllProducts,
  revalidateTagSafe,
  purgeCloudflareEverything,
  purgeR2IncrementalCache,
  revalidateAfterResponse,
} from '@/lib/revalidate';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { STORE_SETTINGS_ID as SETTINGS_ID } from '@/lib/config/singleton-ids';

export interface FullCachePurgeResult {
  success: boolean;
  vercelTime: string;
  cfTime: string;
}

/**
 * Shared SSOT for purging Next.js cache + (when enabled) Cloudflare/R2 edge cache.
 * Used by both `POST /api/admin/purge-cache` and legacy `purgeAllCache` server action.
 */
export async function executeFullCachePurge(): Promise<FullCachePurgeResult> {
  // 1. Revalidate Next.js cache (all tags & paths)
  await revalidateSettings();
  await revalidateHomepage();
  await revalidateBanner();
  await revalidateAllProducts();
  await revalidateTagSafe('products');
  await revalidateTagSafe('categories');
  await revalidateTagSafe('collections');
  await revalidateTagSafe('reviews');
  await revalidateTagSafe('banners');
  await revalidateTagSafe('homepage_sections');
  await revalidateTagSafe('verticals');

  // RULE C19: Wipe OpenNext Next.js R2 ISR cache (no-op when SKIP_CLOUDFLARE_PURGE=true)
  await purgeR2IncrementalCache();

  const vercelTime = new Date().toISOString();
  const { error: vError } = await supabaseAdmin
    .from('store_settings')
    .update({ last_vercel_purge: vercelTime })
    .eq('id', SETTINGS_ID);
  if (vError) console.error('Vercel time save error:', vError);

  // 2. Perform real Cloudflare purge across all zones (no-op when SKIP_CLOUDFLARE_PURGE=true)
  await purgeCloudflareEverything();

  // 3. Two-pass edge purge for Cloudflare Workers/Vercel setups
  if (process.env.SKIP_CLOUDFLARE_PURGE !== 'true') {
    await revalidateAfterResponse(async () => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await purgeR2IncrementalCache();
      await purgeCloudflareEverything();
    });
  }

  const cfTime = new Date().toISOString();
  const { error: cError } = await supabaseAdmin
    .from('store_settings')
    .update({ last_cloudflare_purge: cfTime })
    .eq('id', SETTINGS_ID);
  if (cError) console.error('CF time save error:', cError);

  return { success: true, vercelTime, cfTime };
}
