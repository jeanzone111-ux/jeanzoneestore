import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { mapOrder, OrderRow } from '@/lib/services/orders/types';
import {
  pktStartISO,
  pktEndISO,
  pktStartISOFromYMD,
  pktEndISOFromYMD,
} from '@/lib/utils/dateFilters';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Strip PostgREST `.or()` / filter metacharacters so user search input can
 * never break filter parsing.
 */
function sanitizeFilterTerm(raw: string): string {
  return raw.replace(/[%,()*:]/g, ' ').trim();
}

/**
 * GET /api/admin/orders
 * Authoritative admin Orders Log query endpoint (search, tab, status, date range,
 * customer filter, pagination). Runs server-side with `supabaseAdmin` after
 * `requireAdmin()`, avoiding browser Supabase token-lock / RLS stalls.
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const sp = req.nextUrl.searchParams;
    const rawSearch = (sp.get('search') || '').trim();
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

    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '50', 10) || 50));

    let query = supabaseAdmin
      .from('orders')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .not('status', 'in', '("trash","deleted")')
      .order('created_at', { ascending: false });

    // 1. Channel isolation + tab filter (DB-level so counts & pagination stay exact).
    // POS-synced bills live ONLY under the POS tab; every other tab shows online orders.
    if (tab === 'pos') {
      query = query.eq('channel', 'pos');
    } else {
      query = query.neq('channel', 'pos');
      if (tab === 'unfulfilled') {
        query = query
          .in('status', ['pending', 'placed', 'confirmed'])
          .or('fulfillment_status.is.null,fulfillment_status.neq.fulfilled');
      } else if (tab === 'fulfilled') {
        query = query
          .neq('status', 'cancelled')
          .or('fulfillment_status.eq.fulfilled,status.in.("shipped","out_for_delivery","delivered")');
      } else if (tab === 'unpaid') {
        query = query
          .neq('payment_status', 'paid')
          .not('status', 'in', '("cancelled","refunded")');
      } else if (tab === 'open') {
        query = query.not('status', 'in', '("delivered","cancelled","refunded")');
      } else if (tab === 'archived') {
        query = query.in('status', ['delivered', 'cancelled', 'refunded']);
      }
    }

    // 2. Specific status dropdown filter
    if (statusFilter && statusFilter !== 'all') {
      query = query.eq('status', statusFilter);
    }

    // 3. Customer filter (from Customers directory link)
    const hasCustomerFilter = Boolean(customerId || customerPhone || customerName);
    if (hasCustomerFilter) {
      if (customerId && customerPhone) {
        const safePhone = sanitizeFilterTerm(customerPhone);
        if (safePhone) {
          query = query.or(`customer_id.eq.${customerId},customer_phone.ilike.%${safePhone}%`);
        } else {
          query = query.eq('customer_id', customerId);
        }
      } else if (customerId) {
        query = query.eq('customer_id', customerId);
      } else if (customerPhone) {
        const safePhone = sanitizeFilterTerm(customerPhone);
        if (safePhone) query = query.ilike('customer_phone', `%${safePhone}%`);
      } else if (customerName) {
        const safeName = sanitizeFilterTerm(customerName);
        if (safeName) query = query.ilike('customer_name', `%${safeName}%`);
      }
    }

    // 3b. Coupon filter (new orders store discount_code; older orders embed
    //     `Coupon Discount (CODE): -Rs. …` in notes)
    if (hasCouponFilter) {
      const safeCoupon = sanitizeFilterTerm(couponFilter);
      if (safeCoupon) {
        query = query.or(`discount_code.ilike.%${safeCoupon}%,notes.ilike.%${safeCoupon}%`);
      }
    }

    // 4. Global text search across order_number, customer, phone, tracking, courier, coupon & notes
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
        ];
        if (digitsOnly.length >= 4 && digitsOnly !== safe) {
          orClauses.push(`customer_phone.ilike.%${digitsOnly}%`);
          orClauses.push(`order_number.ilike.%${digitsOnly}%`);
        }
        query = query.or(orClauses.join(','));
      }
    } else if (!hasCustomerFilter && !hasCouponFilter) {
      // 5. Date window filter (only when neither global search, coupon nor customer filter is active)
      const now = Date.now();
      const DAY = 86_400_000;
      if (timeRange === 'today') {
        query = query.gte('created_at', pktStartISO(now)).lte('created_at', pktEndISO(now));
      } else if (timeRange === 'yesterday') {
        query = query.gte('created_at', pktStartISO(now - DAY)).lte('created_at', pktEndISO(now - DAY));
      } else if (timeRange === 'tomorrow') {
        query = query.gte('created_at', pktStartISO(now + DAY)).lte('created_at', pktEndISO(now + DAY));
      } else if (timeRange === 'last7') {
        query = query.gte('created_at', pktStartISO(now - 7 * DAY)).lte('created_at', pktEndISO(now));
      } else if (timeRange === 'last30') {
        query = query.gte('created_at', pktStartISO(now - 30 * DAY)).lte('created_at', pktEndISO(now));
      } else if (timeRange === 'custom') {
        if (!startDate || !endDate) {
          return NextResponse.json(
            { orders: [], totalCount: 0 },
            { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
          );
        }
        query = query
          .gte('created_at', pktStartISOFromYMD(startDate))
          .lte('created_at', pktEndISOFromYMD(endDate));
      }
    }

    // Apply range/pagination (global search defaults up to 200 matches per page)
    const fullScan = Boolean(rawSearch) || hasCustomerFilter || hasCouponFilter;
    const effectiveLimit = fullScan ? Math.max(limit, 200) : limit;
    const from = fullScan ? 0 : (page - 1) * effectiveLimit;
    const to = from + effectiveLimit - 1;
    query = query.range(from, to);

    const { data, error, count } = await query;
    if (error) throw error;

    const orders = ((data ?? []) as OrderRow[])
      .filter((r) => !r.deleted_at && r.status !== 'trash' && r.status !== 'deleted')
      .map(mapOrder);

    return NextResponse.json(
      { orders, totalCount: count ?? orders.length },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err: unknown) {
    console.error('[/api/admin/orders] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load orders' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }
}
