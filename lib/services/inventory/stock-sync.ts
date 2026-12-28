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

/** Non-blocking background push of order stock deltas (Store -> POS). Never stalls checkout/cancel. */
export async function pushOrderStockDeltaToPos(
  orderId: string,
  deltas: Array<{ product_id: string; variant_id?: string | null; delta: number; notes?: string }>
): Promise<void> {
  const clean = deltas.filter((d) => d.product_id && Number.isFinite(d.delta) && d.delta !== 0);
  if (clean.length === 0) return;
  const run = async () => {
    try {
      const cfg = await getPosSyncConfig();
      if (!cfg.enabled || !cfg.pos_sync_url || !cfg.pos_sync_secret) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        await fetch(cfg.pos_sync_url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-sync-secret': cfg.pos_sync_secret },
          body: JSON.stringify({ action: 'stock_delta', order_id: orderId, items: clean }),
          cache: 'no-store',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      console.error('[inventory] pushOrderStockDeltaToPos failed:', err);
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
  const items_payload = items.map((i) => ({
    product_id: i.product?.id ?? null,
    variant_id: i.selected_variant?.id ?? null,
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
    items
      .filter((i) => i.product?.id)
      .map((i) => ({
        product_id: i.product.id,
        variant_id: i.selected_variant?.id ?? null,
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
  items: CartItem[]
): Promise<number> {
  if (!items || items.length === 0) return 0;

  // Convert CartItem[] → JSONB array that the RPC understands
  const items_payload = items.map((i) => ({
    product_id:  i.product?.id ?? null,
    variant_id:  i.selected_variant?.id ?? null,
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
    items
      .filter((i) => i.product?.id)
      .map((i) => ({
        product_id: i.product.id,
        variant_id: i.selected_variant?.id ?? null,
        delta: i.quantity ?? 1,
        notes: 'Store order cancel/refund restock',
      }))
  );

  return (data as number) ?? 0;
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

  const mapItems = (items: CartItem[]) =>
    (items || []).map((i) => ({
      product_id: i.product?.id ?? null,
      variant_id: i.selected_variant?.id ?? null,
      quantity:   i.quantity,
    }));

  const { data, error } = await supabaseAdmin.rpc('adjust_stock_on_order_edit', {
    p_order_id:  order_id,
    p_old_items: mapItems(old_items),
    p_new_items: mapItems(new_items),
  });

  if (error) {
    console.error('[inventory] adjustStockOnOrderEdit RPC failed:', error);
    throw error; // surface to caller — D15
  }

  // Push net per-variant/product delta to POS in background
  const deltaMap = new Map<string, { product_id: string; variant_id: string | null; delta: number }>();
  for (const it of old_items || []) {
    if (!it.product?.id) continue;
    const key = `${it.product.id}:${it.selected_variant?.id ?? ''}`;
    const cur = deltaMap.get(key) || { product_id: it.product.id, variant_id: it.selected_variant?.id ?? null, delta: 0 };
    cur.delta += it.quantity ?? 1;
    deltaMap.set(key, cur);
  }
  for (const it of new_items || []) {
    if (!it.product?.id) continue;
    const key = `${it.product.id}:${it.selected_variant?.id ?? ''}`;
    const cur = deltaMap.get(key) || { product_id: it.product.id, variant_id: it.selected_variant?.id ?? null, delta: 0 };
    cur.delta -= it.quantity ?? 1;
    deltaMap.set(key, cur);
  }
  await pushOrderStockDeltaToPos(order_id, Array.from(deltaMap.values()).map((d) => ({ ...d, notes: 'Store order edit stock adjustment' })));

  return (data as number) ?? 0;
}

