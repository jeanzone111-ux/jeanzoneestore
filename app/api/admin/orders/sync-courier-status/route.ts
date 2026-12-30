import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { PostExClient } from '@/lib/postex/client';
import { getLatestPostExStatus, mapPostExToFulfillmentStatus } from '@/lib/postex/statusMapper';
import { getCourierCredentials } from '@/lib/services/settings/server-secrets';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface ActiveOrderRow {
  id: string;
  order_number: string;
  status: string;
  tracking_number: string | null;
}

/**
 * POST /api/admin/orders/sync-courier-status
 * Syncs real courier delivery statuses (PostEx) into orders.status using 1 bulk API call
 * (`getAllOrders`) + capped parallel fallback only for unmatched CNs, then executes at most
 * 3 batched SQL updates (zero N+1 DB writes, zero load on storefront).
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const saved = await getCourierCredentials().catch(() => ({ token: '' }));
    const token = (saved.token || process.env.POSTEX_MERCHANT_TOKEN || '').trim();
    const client = new PostExClient(token);

    // Only check active orders with a tracking_number that are not yet delivered/cancelled/refunded
    const { data: activeRows, error: fetchErr } = await supabaseAdmin
      .from('orders')
      .select('id, order_number, status, tracking_number')
      .is('deleted_at', null)
      .not('tracking_number', 'is', null)
      .in('status', ['shipped', 'out_for_delivery', 'confirmed', 'processing', 'pending', 'placed'])
      .order('created_at', { ascending: false })
      .limit(500);

    if (fetchErr) throw fetchErr;

    const ordersToCheck = ((activeRows ?? []) as ActiveOrderRow[]).filter(
      (o) => Boolean(o.tracking_number && o.tracking_number.trim().length >= 5)
    );

    if (ordersToCheck.length === 0) {
      return NextResponse.json({
        ok: true,
        checked: 0,
        updated: 0,
        delivered: 0,
        outForDelivery: 0,
        returned: 0,
        inTransit: 0,
      });
    }

    // 1. Single-request bulk lookup via PostEx Merchant API (1 HTTP call for all 90-day parcels!)
    const statusByCn = new Map<string, string>();
    if (token) {
      const bulkList = await client.getAllOrders();
      for (const dist of bulkList) {
        const cn = String(dist.trackingNumber || '').trim();
        if (!cn) continue;
        const raw = getLatestPostExStatus(dist);
        statusByCn.set(cn, raw);
      }
    }

    // 2. Fallback parallel single-track for up to 60 unmatched active CNs (batches of 8)
    const missing = ordersToCheck
      .filter((o) => !statusByCn.has(String(o.tracking_number).trim()))
      .slice(0, 60);

    const BATCH = 8;
    for (let i = 0; i < missing.length; i += BATCH) {
      const slice = missing.slice(i, i + BATCH);
      const results = await Promise.allSettled(
        slice.map(async (o) => {
          const cn = String(o.tracking_number).trim();
          const res = await client.trackSingleOrder(cn);
          if (res && (res.statusCode === 200 || res.statusCode === '200') && res.dist) {
            return { cn, raw: getLatestPostExStatus(res.dist) };
          }
          return null;
        })
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          statusByCn.set(r.value.cn, r.value.raw);
        }
      }
    }

    const toDeliverIds: string[] = [];
    const toOutForDeliveryIds: string[] = [];
    const toReturnIds: string[] = [];
    let inTransit = 0;

    for (const o of ordersToCheck) {
      const cn = String(o.tracking_number).trim();
      const rawStatus = statusByCn.get(cn);
      if (!rawStatus) continue;

      const clean = mapPostExToFulfillmentStatus(rawStatus);
      if (clean === 'DELIVERED') {
        if (o.status !== 'delivered') toDeliverIds.push(o.id);
      } else if (clean === 'OUT_FOR_DELIVERY') {
        if (o.status !== 'out_for_delivery') toOutForDeliveryIds.push(o.id);
      } else if (clean === 'RETURNED' || clean === 'CANCELLED') {
        if (o.status !== 'cancelled' && o.status !== 'refunded') toReturnIds.push(o.id);
      } else {
        inTransit++;
      }
    }

    // 3. Batched atomic DB updates (at most 3 SQL statements total — zero N-query loops!)
    const nowIso = new Date().toISOString();
    const dbUpdates: Promise<unknown>[] = [];

    if (toDeliverIds.length > 0) {
      dbUpdates.push(
        supabaseAdmin
          .from('orders')
          .update({
            status: 'delivered',
            fulfillment_status: 'fulfilled',
            delivered_at: nowIso,
            updated_at: nowIso,
          })
          .in('id', toDeliverIds) as unknown as Promise<unknown>
      );
    }
    if (toOutForDeliveryIds.length > 0) {
      dbUpdates.push(
        supabaseAdmin
          .from('orders')
          .update({
            status: 'out_for_delivery',
            fulfillment_status: 'fulfilled',
            updated_at: nowIso,
          })
          .in('id', toOutForDeliveryIds) as unknown as Promise<unknown>
      );
    }
    if (toReturnIds.length > 0) {
      dbUpdates.push(
        supabaseAdmin
          .from('orders')
          .update({
            status: 'cancelled',
            cancel_reason: 'Returned / Cancelled by courier',
            updated_at: nowIso,
          })
          .in('id', toReturnIds) as unknown as Promise<unknown>
      );
    }

    if (dbUpdates.length > 0) {
      await Promise.all(dbUpdates);
    }

    const updated = toDeliverIds.length + toOutForDeliveryIds.length + toReturnIds.length;
    return NextResponse.json(
      {
        ok: true,
        checked: statusByCn.size > 0 ? ordersToCheck.filter((o) => statusByCn.has(String(o.tracking_number).trim())).length : 0,
        updated,
        delivered: toDeliverIds.length,
        outForDelivery: toOutForDeliveryIds.length,
        returned: toReturnIds.length,
        inTransit,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('[/api/admin/orders/sync-courier-status] failed:', err);
    const message = err instanceof Error ? err.message : 'Failed to sync courier statuses';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
