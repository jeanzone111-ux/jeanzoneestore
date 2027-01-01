import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getPosSyncConfig } from '@/lib/services/inventory/pos-sync-config';
import { revalidateTagSafe } from '@/lib/revalidate';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROCESSED_OPS = new Map<string, number>();
const OP_TTL_MS = 10 * 60 * 1000;

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-sync-secret',
    Vary: 'Origin',
  };
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function seenOp(opId: string): boolean {
  const now = Date.now();
  if (PROCESSED_OPS.size > 500) {
    for (const [k, ts] of PROCESSED_OPS) {
      if (now - ts > OP_TTL_MS) PROCESSED_OPS.delete(k);
    }
  }
  const prev = PROCESSED_OPS.get(opId);
  if (prev && now - prev < OP_TTL_MS) return true;
  PROCESSED_OPS.set(opId, now);
  return false;
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * Lightweight POS -> Store stock-delta endpoint (stock ONLY, never touches title/price/description).
 * Targeted-only cache revalidation (product-<slug> + products-admin) — never wipes / or /shop.
 */
export async function POST(req: NextRequest) {
  const cors = corsHeaders(req);
  const cfg = await getPosSyncConfig();
  if (!cfg.enabled || !cfg.pos_sync_secret) {
    return NextResponse.json({ ok: false, error: 'POS sync disabled' }, { status: 503, headers: cors });
  }

  const secret = req.headers.get('x-sync-secret') || '';
  if (!secret || !safeEqual(secret, cfg.pos_sync_secret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401, headers: cors });
  }

  let body: { product_id?: string; variant_id?: string | null; store_slug?: string | null; delta?: number; operation_id?: string; reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400, headers: cors });
  }

  const productId = String(body.product_id || '').trim();
  const variantId = body.variant_id ? String(body.variant_id).trim() : null;
  const delta = Math.trunc(Number(body.delta));
  const opId = String(body.operation_id || '').trim();
  const storeSlug = body.store_slug ? String(body.store_slug).trim().slice(0, 200) : '';

  if (!UUID_RE.test(productId) || (variantId && !UUID_RE.test(variantId)) || !Number.isFinite(delta) || delta === 0) {
    return NextResponse.json({ ok: false, error: 'Invalid stock delta payload' }, { status: 400, headers: cors });
  }

  if (opId && seenOp(opId)) {
    return NextResponse.json({ ok: true, duplicate: true }, { status: 200, headers: cors });
  }

  let slug: string | null = null;
  let updatedStock = 0;

  // Pool-aware atomic delta RPC (handles linked-variant siblings + product recompute).
  const { data: rpcData, error: rpcErr } = await supabaseAdmin.rpc('apply_variant_stock_delta', {
    p_product_id: productId,
    p_variant_id: variantId,
    p_delta: delta,
  });

  if (rpcErr) {
    return NextResponse.json({ ok: false, error: rpcErr.message }, { status: 500, headers: cors });
  }

  const result = (rpcData || {}) as {
    ok?: boolean;
    error?: string;
    product_id?: string;
    stock?: number;
    product_stock?: number;
  };

  if (result.ok === false) {
    const notFound = result.error === 'variant_not_found' || result.error === 'product_not_found';
    // Variant-ID canonical lookup fallback: POS may send a different POS product_id while variant_id matches Store!
    if (variantId && notFound) {
      const { data: storeVar } = await supabaseAdmin
        .from('product_variants')
        .select('id, product_id')
        .eq('id', variantId)
        .maybeSingle();
      if (storeVar?.product_id && storeVar.product_id !== productId) {
        const { data: vRetryData, error: vRetryErr } = await supabaseAdmin.rpc('apply_variant_stock_delta', {
          p_product_id: storeVar.product_id,
          p_variant_id: variantId,
          p_delta: delta,
        });
        if (vRetryErr) {
          return NextResponse.json({ ok: false, error: vRetryErr.message }, { status: 500, headers: cors });
        }
        const vRetry = (vRetryData || {}) as { ok?: boolean; stock?: number; product_stock?: number };
        const { data: vProd } = await supabaseAdmin
          .from('products')
          .select('slug')
          .eq('id', storeVar.product_id)
          .maybeSingle();
        slug = vProd?.slug || null;
        updatedStock = Number(vRetry.stock ?? vRetry.product_stock ?? 0);
        if (slug) await revalidateTagSafe(`product-${slug}`);
        await revalidateTagSafe('products-admin');
        return NextResponse.json({ ok: true, stock: updatedStock, remappedProductId: storeVar.product_id }, { status: 200, headers: cors });
      }
    }
    // Simple-product slug fallback: POS sometimes sends a stale product id with store_slug.
    if (!variantId && (notFound || !result.product_id) && storeSlug) {
      const { data: prod } = await supabaseAdmin
        .from('products')
        .select('id, slug, stock')
        .eq('slug', storeSlug)
        .maybeSingle();
      if (prod) {
        const { data: retryData, error: retryErr } = await supabaseAdmin.rpc('apply_variant_stock_delta', {
          p_product_id: prod.id,
          p_variant_id: null,
          p_delta: delta,
        });
        if (retryErr) {
          return NextResponse.json({ ok: false, error: retryErr.message }, { status: 500, headers: cors });
        }
        const retry = (retryData || {}) as { ok?: boolean; product_stock?: number; stock?: number };
        slug = prod.slug || null;
        updatedStock = Number(retry.stock ?? retry.product_stock ?? 0);
      } else {
        return NextResponse.json({ ok: false, error: 'Product not found in store' }, { status: 404, headers: cors });
      }
    } else if (notFound) {
      return NextResponse.json({ ok: false, error: 'Variant not found in store' }, { status: 404, headers: cors });
    } else {
      return NextResponse.json({ ok: false, error: result.error || 'Stock delta failed' }, { status: 400, headers: cors });
    }
  } else {
    const resolvedProductId = result.product_id || productId;
    const { data: prod } = await supabaseAdmin
      .from('products')
      .select('slug')
      .eq('id', resolvedProductId)
      .maybeSingle();
    slug = prod?.slug || null;
    updatedStock = Number(result.stock ?? result.product_stock ?? 0);
  }

  // Targeted-only cache invalidation — never wipes global / or /shop
  if (slug) await revalidateTagSafe(`product-${slug}`);
  await revalidateTagSafe('products-admin');

  return NextResponse.json({ ok: true, stock: updatedStock }, { status: 200, headers: cors });
}
