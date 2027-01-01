'use server';

/**
 * lib/services/inventory/stock-sync.ts
 *
 * SSOT for all inventory adjustments triggered by order lifecycle events.
 *
 * Rules enforced:
 *   D1  — variant stock is mandatory
 *   D15 — atomic writes: calls DB RPCs that run in a single transaction
 *   D13 — snake_case throughout
 *   SSOT1 — this is THE only place that adjusts stock from order events
 *
 * Called from:
 *   • lib/services/orders/mutate.ts  → updateOrderStatus (cancel/refund)
 *   • lib/services/orders/mutate.ts  → updateOrderDetails (item edit)
 *   • lib/services/orders/mutate.ts  → deleteOrder (trash → treat as cancel)
 *
 * NEVER called from the client. NEVER called from a component.
 * Import only in server actions / API routes using supabaseAdmin.
 */

import { supabaseAdmin } from '@/lib/supabase/admin';
import { CartItem } from '@/lib/types';
import { getPosSyncConfig } from './pos-sync-config';

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Custom manual order items (id="custom-..." or non-UUID) never touch catalog stock or POS sync. */
function isCatalogStockItem(item: CartItem): boolean {
  const pid = item.product?.id;
  if (!pid || typeof pid !== 'string') return false;
  if (pid.startsWith('custom-')) return false;
  if (!UUID_RX.test(pid)) return false;
  if (item.product?.is_service) return false;
  return true;
}

function safeVariantId(variantId?: string | null): string | null {
  if (!variantId || typeof variantId !== 'string') return null;
  if (variantId.startsWith('custom-')) return null;
  return UUID_RX.test(variantId) ? variantId : null;
}

/**
 * Non-blocking atomic BUNDLE push of stock deltas (Store -> POS).
 * Uses a deterministic operation_id so retries NEVER double-deduct/restock.
 * Any network/POS failure is queued in `pos_sync_outbox` (event_type='stock_bundle')
 * so ZERO stock events are ever silently lost!
 */
export async function pushOrderStockDeltaToPos(
  orderId: string,
  deltas: Array<{ product_id: string; variant_id?: string | null; delta: number; notes?: string }>
): Promise<void> {
  const clean = deltas.filter((d) => d.product_id && Number.isFinite(d.delta) && d.delta !== 0);
  if (clean.length === 0) return;
  const { createHash } = await import('node:crypto');
  const seed = `${orderId}:${clean.map((d) => `${d.product_id}:${d.variant_id || ''}:${d.delta}`).sort().join('|')}`;
  const operationId = `stock-bundle-${createHash('sha256').update(seed).digest('hex').slice(0, 24)}`;

  const queueFailedBundle = async (reason: string) => {
    try {
      await supabaseAdmin.from('pos_sync_outbox').upsert(
        {
          event_type: 'stock_bundle',
          operation_id: operationId,
          payload: { type: 'stock_bundle', order_id: orderId, operation_id: operationId, items: clean },
          status: 'pending',
          attempts: 1,
          last_error: reason.slice(0, 300),
        },
        { onConflict: 'operation_id' }
      );
    } catch (qErr) {
      console.error('[inventory] failed to queue stock_bundle in outbox:', qErr);
    }
  };

  const run = async () => {
    try {
      const cfg = await getPosSyncConfig();
      if (!cfg.enabled || !cfg.pos_sync_url || !cfg.pos_sync_secret) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const res = await fetch(cfg.pos_sync_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-sync-secret': cfg.pos_sync_secret },
          body: JSON.stringify({
            action: 'stock_delta',
            operation_id: operationId,
            order_id: orderId,
            items: clean,
          }),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) {
          const txt = await res.text().catch(() => '');
          console.error('[inventory] POS stock_bundle rejected:', res.status, txt.slice(0, 240));
          await queueFailedBundle(`HTTP ${res.status}: ${txt.slice(0, 200)}`);
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'network error';
      console.error('[inventory] pushOrderStockDeltaToPos failed:', msg);
      await queueFailedBundle(msg);
    }
  };
  try {
    const { after } = await import('next/server');
    after(run);
  } catch {
    void run();
  }
}

/** Deduct (or re-deduct) stock for an order via local atomic RPC. */
export async function deductStockOnOrder(
  order_id: string,
  items: CartItem[],
  _operationSuffix?: string
): Promise<number> {
  void _operationSuffix;
  if (!items || items.length === 0) return 0;
  const catalogItems = items.filter(isCatalogStockItem);
  if (catalogItems.length === 0) return 0;
  const items_payload = catalogItems.map((i) => ({
    product_id: i.product.id,
    variant_id: safeVariantId(i.selected_variant?.id),
    quantity: -(i.quantity ?? 1),
  }));
  const { data, error } = await supabaseAdmin.rpc('restore_stock_on_cancel', {
    p_order_id: order_id,
    p_items: items_payload,
  });
  if (error) {
    console.error('[inventory] deductStockOnOrder RPC failed:', error);
    throw error;
  }
  await pushOrderStockDeltaToPos(
    order_id,
    catalogItems.map((i) => ({
      product_id: i.product.id,
      variant_id: safeVariantId(i.selected_variant?.id),
      delta: -(i.quantity ?? 1),
      notes: 'Store order stock deduction',
    }))
  );
  return (data as number) ?? 0;
}


/**
 * Restore stock for every item in an order when it is cancelled or refunded.
 * Idempotent if called twice: clamped at 0 so double-restore won't over-inflate.
 *
 * @param order_id  - UUID of the order (for timeline log)
 * @param items     - The order's items array (CartItem[])
 * @returns number of stock lines adjusted, or 0 on no-op / service items only
 */
export async function restoreStockOnCancel(
  order_id: string,
  items: CartItem[],
  reasonNote = 'Store order cancel/refund restock'
): Promise<number> {
  if (!items || items.length === 0) return 0;
  const catalogItems = items.filter(isCatalogStockItem);
  if (catalogItems.length === 0) return 0;

  // Convert CartItem[] → JSONB array that the RPC understands
  const items_payload = catalogItems.map((i) => ({
    product_id:  i.product.id,
    variant_id:  safeVariantId(i.selected_variant?.id),
    quantity:    i.quantity,
  }));

  const { data, error } = await supabaseAdmin.rpc('restore_stock_on_cancel', {
    p_order_id: order_id,
    p_items:    items_payload,
  });

  if (error) {
    console.error('[inventory] restoreStockOnCancel RPC failed:', error);
    throw error; // surface to caller — D15: caller must handle rollback
  }
  await pushOrderStockDeltaToPos(
    order_id,
    catalogItems.map((i) => ({
      product_id: i.product.id,
      variant_id: safeVariantId(i.selected_variant?.id),
      delta: i.quantity ?? 1,
      notes: reasonNote,
    }))
  );

  return (data as number) ?? 0;
}

/**
 * Restore stock for ONLY the refunded/returned line items of a partial refund.
 * Applies atomically on Store (pool-aware) and pushes an atomic single-transaction
 * stock_bundle (+qty for refunded lines only) to POS.
 */
export async function restorePartialRefundStock(
  order_id: string,
  returnedItems: CartItem[]
): Promise<number> {
  const validItems = (returnedItems || [])
    .filter(isCatalogStockItem)
    .filter((i) => Number(i.quantity) > 0);
  if (validItems.length === 0) return 0;
  return restoreStockOnCancel(order_id, validItems, 'Store partial refund restock');
}

/**
 * Adjust stock when an admin edits order items (add, remove, change qty).
 * Computes delta per product/variant between old and new items and applies it atomically.
 *
 * @param order_id  - UUID of the order (for timeline log)
 * @param old_items - Items before the edit
 * @param new_items - Items after the edit
 * @returns number of stock lines adjusted
 */
export async function adjustStockOnOrderEdit(
  order_id: string,
  old_items: CartItem[],
  new_items: CartItem[]
): Promise<number> {
  if (!old_items && !new_items) return 0;
  const oldCatalog = (old_items || []).filter(isCatalogStockItem);
  const newCatalog = (new_items || []).filter(isCatalogStockItem);
  if (oldCatalog.length === 0 && newCatalog.length === 0) return 0;

  const mapItems = (items: CartItem[]) =>
    items.map((i) => ({
      product_id: i.product.id,
      variant_id: safeVariantId(i.selected_variant?.id),
      quantity:   i.quantity,
    }));

  const { data, error } = await supabaseAdmin.rpc('adjust_stock_on_order_edit', {
    p_order_id:  order_id,
    p_old_items: mapItems(oldCatalog),
    p_new_items: mapItems(newCatalog),
  });

  if (error) {
    console.error('[inventory] adjustStockOnOrderEdit RPC failed:', error);
    throw error; // surface to caller — D15
  }

  // Push net per-variant/product delta to POS in background
  const deltaMap = new Map<string, { product_id: string; variant_id: string | null; delta: number }>();
  for (const it of oldCatalog) {
    const vid = safeVariantId(it.selected_variant?.id);
    const key = `${it.product.id}:${vid ?? ''}`;
    const cur = deltaMap.get(key) || { product_id: it.product.id, variant_id: vid, delta: 0 };
    cur.delta += it.quantity ?? 1;
    deltaMap.set(key, cur);
  }
  for (const it of newCatalog) {
    const vid = safeVariantId(it.selected_variant?.id);
    const key = `${it.product.id}:${vid ?? ''}`;
    const cur = deltaMap.get(key) || { product_id: it.product.id, variant_id: vid, delta: 0 };
    cur.delta -= it.quantity ?? 1;
    deltaMap.set(key, cur);
  }
  await pushOrderStockDeltaToPos(order_id, Array.from(deltaMap.values()).map((d) => ({ ...d, notes: 'Store order edit stock adjustment' })));

  return (data as number) ?? 0;
}

