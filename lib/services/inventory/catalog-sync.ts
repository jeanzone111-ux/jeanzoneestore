import 'server-only';

import { createHash } from 'crypto';
import { after } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getPosSyncConfig, type PosSyncConfig } from './pos-sync-config';
import { isPosSyncEnabledFromConfig } from './pos-sync';

export type CatalogEvent = Record<string, unknown> & { type: string; operation_id?: string };
type LooseRow = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const numOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function opUuid(seed: string): string {
  const h = createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function uuidFromKey(eventType: string, key: string): string {
  return opUuid(`${eventType}:${key}`);
}

async function queueOutbox(events: CatalogEvent[]): Promise<void> {
  const pending = events.filter((ev) => Boolean(ev.operation_id));
  if (pending.length === 0) return;
  const ids = pending.map((ev) => ev.operation_id as string);
  // One lookup + one bulk upsert for the whole batch (was 2 sequential queries per event).
  const { data: existing, error: readErr } = await supabaseAdmin
    .from('pos_sync_outbox')
    .select('operation_id, attempts')
    .in('operation_id', ids);
  if (readErr) {
    console.error('[catalog-sync] outbox read failed:', readErr.message);
  }
  const attemptsMap = new Map(
    ((existing || []) as Array<{ operation_id: string; attempts?: number }>).map((r) => [r.operation_id, Number(r.attempts || 0)])
  );
  const rows = pending.map((ev) => ({
    event_type: ev.type,
    operation_id: ev.operation_id as string,
    payload: ev,
    status: 'pending',
    attempts: (attemptsMap.get(ev.operation_id as string) || 0) + 1,
    last_error: attemptsMap.has(ev.operation_id as string) ? 'queued retry' : 'queued after sync failure',
  }));
  const { error: upsertErr } = await supabaseAdmin
    .from('pos_sync_outbox')
    .upsert(rows, { onConflict: 'operation_id' });
  if (upsertErr) {
    console.error('[catalog-sync] outbox upsert failed:', upsertErr.message);
  }
}

async function postEvents(
  cfg: Awaited<ReturnType<typeof getPosSyncConfig>>,
  events: CatalogEvent[],
  timeoutMs = 20_000
): Promise<{ ok: boolean; error?: string; results?: Array<{ ok?: boolean; type?: string; error?: string }> }> {
  if (!cfg.pos_sync_url || !cfg.pos_sync_secret) return { ok: false, error: 'POS sync not configured' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(cfg.pos_sync_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sync-secret': cfg.pos_sync_secret },
      body: JSON.stringify({ action: 'catalog', events }),
      cache: 'no-store',
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 300)}` };
    try {
      const parsed = JSON.parse(text) as { ok?: boolean; results?: Array<{ ok?: boolean; type?: string; error?: string }> };
      if (parsed.ok === false) {
        const firstErr = (parsed.results || []).find((r) => !r?.ok)?.error;
        return { ok: false, error: firstErr || 'POS rejected catalog event', results: parsed.results };
      }
      return { ok: true, results: parsed.results };
    } catch { /* non-JSON success is still ok */ }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 300) : 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

export async function pushCatalogBatchDirect(
  events: CatalogEvent[],
  seed: string
): Promise<{ ok: boolean; error?: string; results?: Array<{ ok?: boolean; type?: string; error?: string }> }> {
  if (events.length === 0) return { ok: true, results: [] };
  const cfg = await getPosSyncConfig({ bypassCache: true });
  if (!isPosSyncEnabledFromConfig(cfg)) {
    return { ok: false, error: 'POS sync is disabled or missing URL/Secret.' };
  }
  const stamp = `${seed}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const prepared: CatalogEvent[] = events.map((ev, idx) => ({
    ...ev,
    operation_id: ev.operation_id || opUuid(`${stamp}:${idx}:${ev.type}`),
  }));
  return postEvents(cfg, prepared, 25_000);
}

/** Send catalog events to POS in background via after() so admin saves stay instant; failures queue to pos_sync_outbox. */
export async function sendCatalogEvents(events: CatalogEvent[], seed: string, preloadedCfg?: PosSyncConfig): Promise<void> {
  if (events.length === 0) return;
  const run = async () => {
    try {
      const cfg = preloadedCfg ?? (await getPosSyncConfig());
      if (!isPosSyncEnabledFromConfig(cfg)) return;
      const stamp = `${seed}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
      const prepared: CatalogEvent[] = events.map((ev, idx) => ({
        ...ev,
        operation_id: ev.operation_id || opUuid(`${stamp}:${idx}:${ev.type}`),
      }));
      const result = await postEvents(cfg, prepared);
      if (!result.ok) {
        console.error('[catalog-sync] POS push failed, queueing:', result.error);
        await queueOutbox(prepared);
      }
    } catch (err) {
      console.error('[catalog-sync] unexpected failure:', err);
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Retry pending e-store -> POS catalog events. */
export async function flushPosCatalogOutbox(limit = 50): Promise<{ ok: boolean; processed: number; failed: number }> {
  const cfg = await getPosSyncConfig();
  if (!isPosSyncEnabledFromConfig(cfg)) return { ok: true, processed: 0, failed: 0 };
  const { data } = await supabaseAdmin
    .from('pos_sync_outbox')
    .select('id, event_type, operation_id, payload, attempts')
    .eq('status', 'pending')
    .neq('event_type', 'order_mirror')
    .order('created_at', { ascending: true })
    .limit(limit);
  const rows = (data || []) as LooseRow[];
  if (rows.length === 0) return { ok: true, processed: 0, failed: 0 };

  const stockBundleRows = rows.filter((r) => str(r.event_type) === 'stock_bundle');
  const catalogRows = rows.filter((r) => str(r.event_type) !== 'stock_bundle');
  let processed = 0;
  let failed = 0;

  // Flush queued atomic stock bundles first (single-transaction per bundle)
  for (const r of stockBundleRows) {
    const payload = (r.payload as LooseRow) || {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(cfg.pos_sync_url!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-secret': cfg.pos_sync_secret! },
        body: JSON.stringify({
          action: 'stock_delta',
          operation_id: str(r.operation_id) || str(payload.operation_id),
          order_id: str(payload.order_id),
          items: Array.isArray(payload.items) ? payload.items : [],
        }),
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.ok) {
        await supabaseAdmin.from('pos_sync_outbox')
          .update({ status: 'sent', processed_at: new Date().toISOString(), last_error: null })
          .eq('id', str(r.id));
        processed++;
      } else {
        const errText = await res.text().catch(() => '');
        const attempts = Number(r.attempts || 0) + 1;
        await supabaseAdmin.from('pos_sync_outbox').update({
          attempts,
          last_error: `HTTP ${res.status}: ${errText.slice(0, 220)}`,
          status: attempts >= 10 ? 'failed' : 'pending',
        }).eq('id', str(r.id));
        failed++;
      }
    } catch (err) {
      const attempts = Number(r.attempts || 0) + 1;
      await supabaseAdmin.from('pos_sync_outbox').update({
        attempts,
        last_error: err instanceof Error ? err.message.slice(0, 220) : 'network error',
        status: attempts >= 10 ? 'failed' : 'pending',
      }).eq('id', str(r.id));
      failed++;
    } finally {
      clearTimeout(timer);
    }
  }

  if (catalogRows.length === 0) {
    return { ok: failed === 0, processed, failed };
  }

  const events: CatalogEvent[] = catalogRows.map((r) => ({
    ...((r.payload as LooseRow) || {}),
    type: str(r.event_type) || str((r.payload as LooseRow)?.type) || 'product_upsert',
    operation_id: str(r.operation_id) || undefined,
  }));
  const result = await postEvents(cfg, events);
  if (result.ok) {
    await supabaseAdmin.from('pos_sync_outbox')
      .update({ status: 'sent', processed_at: new Date().toISOString(), last_error: null })
      .in('id', catalogRows.map((r) => str(r.id)).filter((x): x is string => Boolean(x)));
    return { ok: failed === 0, processed: processed + catalogRows.length, failed };
  }
  for (const r of catalogRows) {
    const attempts = Number(r.attempts || 0) + 1;
    await supabaseAdmin.from('pos_sync_outbox').update({
      attempts,
      last_error: result.error || 'push failed',
      status: attempts >= 10 ? 'failed' : 'pending',
    }).eq('id', str(r.id));
  }
  return { ok: false, processed, failed: failed + catalogRows.length };
}

function productPayload(prod: LooseRow): Record<string, unknown> {
  return {
    store_product_id: str(prod.id),
    name: prod.name,
    sku: prod.sku,
    barcode: prod.barcode,
    retail_price: numOrNull(prod.price),
    compare_price: numOrNull(prod.compare_price),
    cost_price: numOrNull(prod.cost),
    stock: numOrNull(prod.stock) ?? 0,
    description: prod.description,
    short_description: prod.short_description,
    store_slug: prod.slug,
    tags_json: Array.isArray(prod.tags) ? prod.tags : [],
    active: prod.is_active === false ? 0 : 1,
    is_service: prod.is_service ? 1 : 0,
    is_featured: Boolean(prod.is_featured),
    enable_swatches: Boolean(prod.enable_swatches),
    show_swatches_on_archive: Boolean(prod.show_swatches_on_archive),
    min_stock_alert: numOrNull(prod.inventory_threshold) ?? 5,
    image_hash: prod.image_hash ?? null,
    store_category_id: str(prod.category_id),
  };
}

function variantPayload(v: LooseRow, productId: string): Record<string, unknown> {
  const vid = str(v.id);
  const derivedName = [v.color, v.size, v.material, v.custom_value]
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter(Boolean)
    .join(' / ');
  const rawName = typeof v.name === 'string' ? v.name.trim() : '';
  return {
    store_product_id: productId,
    store_variant_id: vid,
    variant_id: vid,
    name: (rawName && rawName.toLowerCase() !== 'default' ? rawName : '') || derivedName || 'Default',
    sku: v.sku,
    retail_price: numOrNull(v.price),
    compare_price: numOrNull(v.compare_price),
    cost_price: numOrNull(v.cost),
    stock: numOrNull(v.stock) ?? 0,
    stock_pool_id: str(v.stock_pool_id),
    color: v.color,
    color_hex: v.color_hex,
    size: v.size,
    material: v.material,
    custom_option: v.custom_option,
    custom_value: v.custom_value,
    sort_order: numOrNull(v.sort_order) ?? 0,
    image_url: v.image_url,
    show_image_swatch: Boolean(v.show_image_swatch),
    inventory_threshold: numOrNull(v.inventory_threshold) ?? 0,
    active: v.active === false ? 0 : 1,
  };
}

export function buildProductCatalogEvents(
  row: LooseRow,
  variants: LooseRow[],
  imgs: LooseRow[],
  catIds: string[] = []
): CatalogEvent[] {
  const productId = str(row.id);
  if (!productId) return [];
  const payload = productPayload(row);
  const positiveVariantPrices = variants
    .filter((v) => v.active !== false)
    .map((v) => numOrNull(v.price))
    .filter((n): n is number => n !== null && n > 0);
  if ((numOrNull(payload.retail_price) ?? 0) <= 0 && positiveVariantPrices.length > 0) {
    payload.retail_price = Math.min(...positiveVariantPrices);
  }
  const positiveVariantCompare = variants
    .filter((v) => v.active !== false)
    .map((v) => numOrNull(v.compare_price))
    .filter((n): n is number => n !== null && n > 0);
  if ((numOrNull(payload.compare_price) ?? 0) <= 0 && positiveVariantCompare.length > 0) {
    payload.compare_price = Math.min(...positiveVariantCompare);
  }
  if (catIds.length > 0) payload.category_ids = catIds;

  const events: CatalogEvent[] = [{ type: 'product_upsert', ...payload }];
  for (const v of variants) {
    const vid = str(v.id);
    if (!vid) continue;
    events.push(
      v.active === false
        ? { type: 'variant_delete', store_product_id: productId, store_variant_id: vid, variant_id: vid }
        : { type: 'variant_upsert', ...variantPayload(v, productId) }
    );
  }
  // Sync primary image (first image) to keep batch sync super fast
  const primaryImg = imgs.find((i) => Boolean(i.is_primary)) || imgs[0];
  if (primaryImg) {
    const imageUrl = str(primaryImg.url);
    if (imageUrl) {
      events.push({
        type: 'image_register',
        store_product_id: productId,
        image_url: imageUrl,
        is_primary: true,
        mime_type: str(primaryImg.mime_type) || undefined,
        file_size: numOrNull(primaryImg.size) ?? undefined,
      });
    }
  }
  return events;
}

/** Push an e-store product (full shared fields + its variants) to POS. */
export async function syncStoreProductToPos(productId: string, action: 'upsert' | 'delete' = 'upsert'): Promise<void> {
  try {
    const cfg = await getPosSyncConfig();
    if (!isPosSyncEnabledFromConfig(cfg)) return;
    if (action === 'delete') {
      const event: CatalogEvent = { type: 'product_delete', operation_id: uuidFromKey('product_delete', productId), store_product_id: productId };
      await sendCatalogEvents([event], `product-delete:${productId}`, cfg);
      return;
    }
    const [{ data: prod }, { data: variants }, { data: pcs }, { data: imgs }] = await Promise.all([
      supabaseAdmin.from('products').select('*').eq('id', productId).maybeSingle(),
      supabaseAdmin.from('product_variants').select('*').eq('product_id', productId),
      supabaseAdmin.from('product_categories').select('category_id').eq('product_id', productId),
      supabaseAdmin.from('product_images').select('url, is_primary, sort_order, mime_type, size').eq('product_id', productId).order('sort_order', { ascending: true }),
    ]);
    if (!prod) return;
    const catIds = ((pcs || []) as Array<{ category_id?: string }>).map((r) => str(r.category_id)).filter((x): x is string => Boolean(x));
    const events = buildProductCatalogEvents(prod as LooseRow, (variants || []) as LooseRow[], (imgs || []) as LooseRow[], catIds);
    await sendCatalogEvents(events, `product:${productId}`, cfg);
  } catch (err) {
    console.error('[catalog-sync] syncStoreProductToPos failed:', err);
  }
}

export async function syncStoreVariantToPos(variantId: string, action: 'upsert' | 'delete' = 'upsert'): Promise<void> {
  try {
    const cfg = await getPosSyncConfig();
    if (!isPosSyncEnabledFromConfig(cfg)) return;
    const { data: v } = await supabaseAdmin.from('product_variants').select('*').eq('id', variantId).maybeSingle();
    if (!v) return;
    const row = v as LooseRow;
    const productId = str(row.product_id);
    if (!productId) return;
    const event: CatalogEvent = action === 'delete'
      ? { type: 'variant_delete', store_product_id: productId, store_variant_id: variantId, variant_id: variantId }
      : { type: 'variant_upsert', ...variantPayload(row, productId) };
    await sendCatalogEvents([event], `variant:${variantId}`, cfg);
  } catch (err) {
    console.error('[catalog-sync] syncStoreVariantToPos failed:', err);
  }
}
