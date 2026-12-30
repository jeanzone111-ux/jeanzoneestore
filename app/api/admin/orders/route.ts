import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { mapOrder, OrderRow } from '@/lib/services/orders/types';
import { Order } from '@/lib/types';
import {
  pktStartISO,
  pktEndISO,
  pktStartISOFromYMD,
  pktEndISOFromYMD,
} from '@/lib/utils/dateFilters';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface OrdersFilterSummary {
  ordersCount: number;
  totalSales: number;
  aov: number;
  itemsCount: number;
  fulfilledCount: number;
  deliveredCount: number;
  deliveredRate: number;
  codPendingCount: number;
  cancelledCount: number;
  returnsAmount: number;
}

function sanitizeFilterTerm(raw: string): string {
  return raw.replace(/[%,()*:]/g, ' ').trim();
}

function isCodFromNotes(notes?: string | null): boolean {
  if (!notes) return true;
  const m = notes.match(/Payment Method:\s*([^\n]+)/i);
  if (!m) return true;
  return /cash on delivery|cod/i.test(m[1]);
}

function computeSummaryFromOrders(rows: Array<{
  status: string;
  payment_status?: string | null;
  total: number;
  items?: Array<{ quantity?: number }> | null;
  notes?: string | null;
}>): OrdersFilterSummary {
  const ordersCount = rows.length;
  let totalSales = 0;
  let itemsCount = 0;
  let fulfilledCount = 0;
  let deliveredCount = 0;
  let codPendingCount = 0;
  let cancelledCount = 0;
  let returnsAmount = 0;

  for (const o of rows) {
    const st = o.status;
    const isCancelledOrRefunded = st === 'cancelled' || st === 'refunded' || o.payment_status === 'refunded';
    const amt = Number(o.total || 0);

    if (Array.isArray(o.items)) {
      for (const it of o.items) {
        itemsCount += Math.max(1, Number(it?.quantity || 1));
      }
    }

    if (isCancelledOrRefunded) {
      returnsAmount += amt;
      if (st === 'cancelled') cancelledCount += 1;
    } else {
      totalSales += amt;
      if (o.payment_status !== 'paid' && isCodFromNotes(o.notes)) {
        codPendingCount += 1;
      }
    }

    if (!['pending', 'placed', 'confirmed'].includes(st) && st !== 'cancelled') {
      fulfilledCount += 1;
    }
    if (st === 'delivered') {
      deliveredCount += 1;
    }
  }

  return {
    ordersCount,
    totalSales,
    aov: ordersCount > 0 ? Math.round(totalSales / ordersCount) : 0,
    itemsCount,
    fulfilledCount,
    deliveredCount,
    deliveredRate: ordersCount > 0 ? Math.round((deliveredCount / ordersCount) * 100) : 0,
    codPendingCount,
    cancelledCount,
    returnsAmount,
  };
}

/**
 * GET /api/admin/orders
 * Authoritative admin Orders Log query endpoint (search, note filter, tab, status,
 * date range, customer/coupon filter, pagination, and exact filtered summary).
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const sp = req.nextUrl.searchParams;
    const rawSearch = (sp.get('search') || '').trim();
    const rawNote = (sp.get('note') || '').trim();
    const tab = (sp.get('tab') || 'all').trim();
    const statusFilter = (sp.get('status') || 'all').trim();
    const timeRange = (sp.get('timeRange') || 'today').trim();
    const startDate = (sp.get('startDate') || '').trim();
    const endDate = (sp.get('endDate') || '').trim();
    const customerId = (sp.get('customerId') || '').trim();
    const customerPhone = (sp.get('customerPhone') || '').trim();
    const customerName = (sp.get('customerName') || '').trim();
    const couponFilter = (sp.get('coupon') || '').trim().toUpperCase();
    const hasCouponFilter = Boolean(couponFilter);
    const hasCustomerFilter = Boolean(customerId || customerPhone || customerName);
    const hasNoteFilter = Boolean(rawNote);

    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '50', 10) || 50));

    if (timeRange === 'custom' && !rawSearch && !hasCustomerFilter && !hasCouponFilter && (!startDate || !endDate)) {
      return NextResponse.json(
        { orders: [], totalCount: 0, summary: computeSummaryFromOrders([]) },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    // Helper to apply identical WHERE filters to both main query and optional paginated summary query
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const applyFilters = <Q extends { is: any; not: any; eq: any; neq: any; in: any; or: any; ilike: any; gte: any; lte: any }>(q: Q): Q => {
      let cur = q
        .is('deleted_at', null)
        .not('status', 'in', '("trash","deleted")');

      if (tab === 'pos') {
        cur = cur.eq('channel', 'pos');
      } else {
        cur = cur.neq('channel', 'pos');
        if (tab === 'unfulfilled') {
          cur = cur
            .in('status', ['pending', 'placed', 'confirmed'])
            .or('fulfillment_status.is.null,fulfillment_status.neq.fulfilled');
        } else if (tab === 'fulfilled') {
          cur = cur
            .neq('status', 'cancelled')
            .or('fulfillment_status.eq.fulfilled,status.in.("shipped","out_for_delivery","delivered")');
        } else if (tab === 'unpaid') {
          cur = cur
            .neq('payment_status', 'paid')
            .not('status', 'in', '("cancelled","refunded")');
        } else if (tab === 'open') {
          cur = cur.not('status', 'in', '("delivered","cancelled","refunded")');
        } else if (tab === 'archived') {
          cur = cur.in('status', ['delivered', 'cancelled', 'refunded']);
        }
      }

      if (statusFilter && statusFilter !== 'all') {
        if (statusFilter === 'non_delivered') {
          cur = cur.not('status', 'in', '("delivered","cancelled","refunded")');
        } else {
          cur = cur.eq('status', statusFilter);
        }
      }

      if (hasCustomerFilter) {
        if (customerId && customerPhone) {
          const safePhone = sanitizeFilterTerm(customerPhone);
          cur = safePhone
            ? cur.or(`customer_id.eq.${customerId},customer_phone.ilike.%${safePhone}%`)
            : cur.eq('customer_id', customerId);
        } else if (customerId) {
          cur = cur.eq('customer_id', customerId);
        } else if (customerPhone) {
          const safePhone = sanitizeFilterTerm(customerPhone);
          if (safePhone) cur = cur.ilike('customer_phone', `%${safePhone}%`);
        } else if (customerName) {
          const safeName = sanitizeFilterTerm(customerName);
          if (safeName) cur = cur.ilike('customer_name', `%${safeName}%`);
        }
      }

      if (hasCouponFilter) {
        const safeCoupon = sanitizeFilterTerm(couponFilter);
        if (safeCoupon) {
          cur = cur.or(`discount_code.ilike.%${safeCoupon}%,notes.ilike.%${safeCoupon}%`);
        }
      }

      // Dedicated Note keyword filter (searches strictly inside notes & staff_notes)
      if (hasNoteFilter) {
        const safeNote = sanitizeFilterTerm(rawNote.replace(/^#/, ''));
        if (safeNote) {
          cur = cur.or(`notes.ilike.%${safeNote}%,staff_notes.ilike.%${safeNote}%`);
        }
      }

      if (rawSearch) {
        const safe = sanitizeFilterTerm(rawSearch.replace(/^#/, ''));
        if (safe) {
          const digitsOnly = safe.replace(/\D/g, '');
          const orClauses = [
            `order_number.ilike.%${safe}%`,
            `customer_name.ilike.%${safe}%`,
            `customer_phone.ilike.%${safe}%`,
            `tracking_number.ilike.%${safe}%`,
            `courier_name.ilike.%${safe}%`,
            `discount_code.ilike.%${safe}%`,
            `notes.ilike.%${safe}%`,
            `staff_notes.ilike.%${safe}%`,
          ];
          if (digitsOnly.length >= 4 && digitsOnly !== safe) {
            orClauses.push(`customer_phone.ilike.%${digitsOnly}%`);
            orClauses.push(`order_number.ilike.%${digitsOnly}%`);
          }
          cur = cur.or(orClauses.join(','));
        }
      }

      // Date window applies unless global search / customer / coupon filter is active.
      // Note filter honors explicit dateFilter (e.g. last30, custom, all, today).
      const skipDateWindow = Boolean(rawSearch) || hasCustomerFilter || hasCouponFilter;
      if (!skipDateWindow) {
        const now = Date.now();
        const DAY = 86_400_000;
        if (timeRange === 'today') {
          cur = cur.gte('created_at', pktStartISO(now)).lte('created_at', pktEndISO(now));
        } else if (timeRange === 'yesterday') {
          cur = cur.gte('created_at', pktStartISO(now - DAY)).lte('created_at', pktEndISO(now - DAY));
        } else if (timeRange === 'tomorrow') {
          cur = cur.gte('created_at', pktStartISO(now + DAY)).lte('created_at', pktEndISO(now + DAY));
        } else if (timeRange === 'last7') {
          cur = cur.gte('created_at', pktStartISO(now - 7 * DAY)).lte('created_at', pktEndISO(now));
        } else if (timeRange === 'last30') {
          cur = cur.gte('created_at', pktStartISO(now - 30 * DAY)).lte('created_at', pktEndISO(now));
        } else if (timeRange === 'custom' && startDate && endDate) {
          cur = cur
            .gte('created_at', pktStartISOFromYMD(startDate))
            .lte('created_at', pktEndISOFromYMD(endDate));
        }
      }

      return cur;
    };

    const fullScan = Boolean(rawSearch) || hasCustomerFilter || hasCouponFilter || hasNoteFilter;
    const effectiveLimit = fullScan ? Math.max(limit, 200) : limit;
    const from = fullScan ? 0 : (page - 1) * effectiveLimit;
    const to = from + effectiveLimit - 1;

    const mainQuery = applyFilters(
      supabaseAdmin
        .from('orders')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
    ).range(from, to);

    const { data, error, count } = await mainQuery;
    if (error) throw error;

    const orders: Order[] = ((data ?? []) as OrderRow[])
      .filter((r) => !r.deleted_at && r.status !== 'trash' && r.status !== 'deleted')
      .map(mapOrder);

    const totalCount = count ?? orders.length;

    // Exact summary across ALL filtered rows (zero extra DB query when all rows fit on current page)
    let summary: OrdersFilterSummary;
    if (totalCount <= orders.length) {
      summary = computeSummaryFromOrders(orders);
    } else {
      const { data: sumRows } = await applyFilters(
        supabaseAdmin
          .from('orders')
          .select('status, payment_status, total, items, notes')
          .limit(2000)
      );
      summary = computeSummaryFromOrders(
        ((sumRows ?? []) as Array<{
          status: string;
          payment_status?: string | null;
          total: number | string;
          items?: Array<{ quantity?: number }> | null;
          notes?: string | null;
        }>).map((r) => ({
          status: r.status,
          payment_status: r.payment_status,
          total: Number(r.total || 0),
          items: Array.isArray(r.items) ? r.items : [],
          notes: r.notes,
        }))
      );
    }

    return NextResponse.json(
      { orders, totalCount, summary },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('[/api/admin/orders] GET failed:', err);
    const message = err instanceof Error ? err.message : 'Failed to load orders';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
