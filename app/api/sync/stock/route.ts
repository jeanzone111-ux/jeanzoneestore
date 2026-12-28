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

  if (variantId) {
    const { data: vRow, error: vErr } = await supabaseAdmin
      .from('product_variants')
      .select('id, product_id, stock')
      .eq('id', variantId)
      .maybeSingle();

    if (vErr || !vRow) {
      return NextResponse.json({ ok: false, error: 'Variant not found in store' }, { status: 404, headers: cors });
    }

    updatedStock = Math.max(0, (Number(vRow.stock) || 0) + delta);
    const { error: uErr } = await supabaseAdmin
      .from('product_variants')
      .update({ stock: updatedStock })
      .eq('id', variantId);

    if (uErr) {
      return NextResponse.json({ ok: false, error: uErr.message }, { status: 500, headers: cors });
    }

    // Recompute parent product stock from active variants + fetch slug for targeted tag invalidation
    const [{ data: allVars }, { data: prod }] = await Promise.all([
      supabaseAdmin.from('product_variants').select('stock, active').eq('product_id', vRow.product_id),
      supabaseAdmin.from('products').select('slug').eq('id', vRow.product_id).maybeSingle(),
    ]);
    slug = prod?.slug || null;
    const totalStock = (allVars || [])
      .filter((v) => v.active !== false)
      .reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0);
    await supabaseAdmin.from('products').update({ stock: totalStock }).eq('id', vRow.product_id);
  } else {
    let { data: prod, error: pErr } = await supabaseAdmin
      .from('products')
      .select('id, slug, stock')
      .eq('id', productId)
      .maybeSingle();
    if (!prod && storeSlug) {
      ({ data: prod, error: pErr } = await supabaseAdmin
        .from('products')
        .select('id, slug, stock')
        .eq('slug', storeSlug)
        .maybeSingle());
    }

    if (pErr || !prod) {
      return NextResponse.json({ ok: false, error: 'Product not found in store' }, { status: 404, headers: cors });
    }
    slug = prod.slug || null;
    updatedStock = Math.max(0, (Number(prod.stock) || 0) + delta);
    const { error: uErr } = await supabaseAdmin
      .from('products')
      .update({ stock: updatedStock })
      .eq('id', prod.id);

    if (uErr) {
      return NextResponse.json({ ok: false, error: uErr.message }, { status: 500, headers: cors });
    }
  }

  // Targeted-only cache invalidation — never wipes global / or /shop
  if (slug) await revalidateTagSafe(`product-${slug}`);
  await revalidateTagSafe('products-admin');

  return NextResponse.json({ ok: true, stock: updatedStock }, { status: 200, headers: cors });
}
