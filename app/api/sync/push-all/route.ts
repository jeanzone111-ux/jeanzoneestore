import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getPosSyncConfig } from '@/lib/services/inventory/pos-sync-config';
import { isPosSyncEnabledFromConfig } from '@/lib/services/inventory/pos-sync';
import { buildProductCatalogEvents, pushCatalogBatchDirect } from '@/lib/services/inventory/catalog-sync';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-sync-secret',
    'Cache-Control': 'no-store',
  };
}

function secretMatches(got: string | null, expected: string | null): boolean {
  if (!got || !expected) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function authorizeRequest(req: NextRequest): Promise<NextResponse | null> {
  const cfg = await getPosSyncConfig({ bypassCache: true });
  const gotSecret = req.headers.get('x-sync-secret');
  if (gotSecret && cfg.pos_sync_secret && secretMatches(gotSecret, cfg.pos_sync_secret)) {
    return null;
  }
  const denied = await requireAdmin(req);
  if (denied) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders(req) });
  }
  return null;
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * GET /api/sync/push-all — Live Store vs POS active product/variant counts + connection check.
 */
export async function GET(req: NextRequest) {
  const denied = await authorizeRequest(req);
  if (denied) return denied;

  const [cfg, prodRes] = await Promise.all([
    getPosSyncConfig({ bypassCache: true }),
    supabaseAdmin.from('products').select('id').is('deleted_at', null),
  ]);

  const activeProdIds = ((prodRes.data || []) as Array<{ id: string }>).map((r) => r.id);
  const storeProducts = activeProdIds.length;
  let storeVariants = 0;
  if (activeProdIds.length > 0) {
    const { count } = await supabaseAdmin
      .from('product_variants')
      .select('id', { count: 'exact', head: true })
      .in('product_id', activeProdIds)
      .neq('active', false);
    storeVariants = count ?? 0;
  }

  const enabled = isPosSyncEnabledFromConfig(cfg);
  let posConnected = false;
  let posProducts: number | null = null;
  let posVariants: number | null = null;
  let matchedProducts: number | null = null;
  let matchedVariants: number | null = null;
  let driftedPools: number | null = null;
  let stockMismatches: number | null = null;
  let pendingOutbox = 0;
  let posError: string | null = null;

  const [{ count: outboxCount }] = await Promise.all([
    supabaseAdmin
      .from('pos_sync_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
  ]);
  pendingOutbox = outboxCount ?? 0;

  if (enabled && cfg.pos_sync_url && cfg.pos_sync_secret) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch(cfg.pos_sync_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-secret': cfg.pos_sync_secret },
        body: JSON.stringify({ action: 'ping' }),
        cache: 'no-store',
        signal: controller.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        posError = `POS returned HTTP ${res.status}: ${text.slice(0, 180)}`;
      } else {
        const parsed = JSON.parse(text) as {
          ok?: boolean;
          products?: number;
          variants?: number;
          mappedProducts?: number;
          mappedVariants?: number;
          driftedPools?: number;
          variantStocks?: Record<string, number>;
        };
        posConnected = Boolean(parsed.ok);
        posProducts = typeof parsed.products === 'number' ? parsed.products : 0;
        posVariants = typeof parsed.variants === 'number' ? parsed.variants : 0;
        matchedProducts = typeof parsed.mappedProducts === 'number' ? Math.min(storeProducts, parsed.mappedProducts) : Math.min(storeProducts, posProducts);
        matchedVariants = typeof parsed.mappedVariants === 'number' ? Math.min(storeVariants, parsed.mappedVariants) : Math.min(storeVariants, posVariants);
        driftedPools = typeof parsed.driftedPools === 'number' ? parsed.driftedPools : 0;

        // Compute REAL stock quantity mismatches between Store and POS variants (never count-only!)
        if (posConnected && parsed.variantStocks && activeProdIds.length > 0) {
          const { data: sVars } = await supabaseAdmin
            .from('product_variants')
            .select('id, stock')
            .in('product_id', activeProdIds)
            .neq('active', false);
          let diffCount = 0;
          for (const sv of (sVars || []) as Array<{ id: string; stock: number | null }>) {
            if (sv.id in parsed.variantStocks) {
              const posStock = Math.max(0, Math.trunc(Number(parsed.variantStocks[sv.id] ?? 0)));
              const storeStock = Math.max(0, Math.trunc(Number(sv.stock ?? 0)));
              if (posStock !== storeStock) diffCount++;
            }
          }
          stockMismatches = diffCount;
        }
      }
    } catch (err) {
      posError = err instanceof Error ? err.message : 'Could not reach POS';
    } finally {
      clearTimeout(timer);
    }
  }

  const mismatchedProducts = posConnected && matchedProducts !== null ? Math.max(0, storeProducts - matchedProducts) + Math.max(0, (posProducts ?? 0) - matchedProducts) : null;
  const mismatchedVariants = posConnected && matchedVariants !== null ? Math.max(0, storeVariants - matchedVariants) + Math.max(0, (posVariants ?? 0) - matchedVariants) : null;

  return NextResponse.json(
    {
      enabled,
      storeProducts,
      storeVariants,
      posConnected,
      posProducts,
      posVariants,
      matchedProducts,
      matchedVariants,
      mismatchedProducts,
      mismatchedVariants,
      driftedPools,
      stockMismatches,
      pendingOutbox,
      posError,
    },
    { headers: corsHeaders(req) }
  );
}

/**
 * POST /api/sync/push-all — Push one batch of store products + all their variants to POS.
 * Body: { offset?: number, limit?: number }
 */
export async function POST(req: NextRequest) {
  const denied = await authorizeRequest(req);
  if (denied) return denied;

  let offset = 0;
  let limit = 8;
  try {
    const body = (await req.json()) as { offset?: number; limit?: number };
    if (typeof body.offset === 'number' && body.offset >= 0) offset = Math.floor(body.offset);
    if (typeof body.limit === 'number' && body.limit >= 1) limit = Math.min(10, Math.floor(body.limit));
  } catch { /* defaults */ }

  const { data: products, count, error } = await supabaseAdmin
    .from('products')
    .select('*', { count: 'exact' })
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500, headers: corsHeaders(req) });
  }

  const rows = (products || []) as Array<Record<string, unknown>>;
  const total = count ?? rows.length;
  if (rows.length === 0) {
    return NextResponse.json(
      { ok: true, done: true, total, batchCount: 0, syncedProducts: 0, syncedVariants: 0, failed: [] },
      { headers: corsHeaders(req) }
    );
  }

  const ids = rows.map((r) => String(r.id));
  const [{ data: allVars }, { data: allImgs }, { data: allPcs }] = await Promise.all([
    supabaseAdmin.from('product_variants').select('*').in('product_id', ids),
    supabaseAdmin
      .from('product_images')
      .select('product_id, url, is_primary, sort_order, mime_type, size')
      .in('product_id', ids)
      .order('sort_order', { ascending: true }),
    supabaseAdmin.from('product_categories').select('product_id, category_id').in('product_id', ids),
  ]);

  const varsByProd = new Map<string, Array<Record<string, unknown>>>();
  for (const v of (allVars || []) as Array<Record<string, unknown>>) {
    const pid = String(v.product_id || '');
    if (!varsByProd.has(pid)) varsByProd.set(pid, []);
    varsByProd.get(pid)!.push(v);
  }
  const imgsByProd = new Map<string, Array<Record<string, unknown>>>();
  for (const img of (allImgs || []) as Array<Record<string, unknown>>) {
    const pid = String(img.product_id || '');
    if (!imgsByProd.has(pid)) imgsByProd.set(pid, []);
    imgsByProd.get(pid)!.push(img);
  }
  const catsByProd = new Map<string, string[]>();
  for (const pc of (allPcs || []) as Array<{ product_id?: string; category_id?: string }>) {
    const pid = String(pc.product_id || '');
    if (!pid || !pc.category_id) continue;
    if (!catsByProd.has(pid)) catsByProd.set(pid, []);
    catsByProd.get(pid)!.push(String(pc.category_id));
  }

  let syncedProducts = 0;
  let syncedVariants = 0;
  const failed: Array<{ id: string; name: string; sku: string | null; reason: string }> = [];

  await Promise.all(
    rows.map(async (prod) => {
      const pid = String(prod.id);
      const name = String(prod.name || 'Unnamed');
      const sku = typeof prod.sku === 'string' ? prod.sku : null;
      const pVars = varsByProd.get(pid) || [];
      const pImgs = imgsByProd.get(pid) || [];
      const pCats = catsByProd.get(pid) || [];
      const events = buildProductCatalogEvents(prod, pVars, pImgs, pCats);
      const res = await pushCatalogBatchDirect(events, `push-all:${pid}`);
      if (res.ok) {
        syncedProducts++;
        syncedVariants += pVars.filter((v) => v.active !== false).length;
      } else {
        failed.push({
          id: pid,
          name,
          sku,
          reason: res.error || 'Unknown POS sync error',
        });
      }
    })
  );

  return NextResponse.json(
    {
      ok: failed.length === 0,
      done: offset + rows.length >= total,
      total,
      batchCount: rows.length,
      syncedProducts,
      syncedVariants,
      failed,
    },
    { headers: corsHeaders(req) }
  );
}
