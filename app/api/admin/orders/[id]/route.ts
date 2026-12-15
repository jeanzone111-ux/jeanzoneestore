import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { mapOrder, OrderRow } from '@/lib/services/orders/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/admin/orders/[id]?adjacent=1
 * Authoritative single-order + adjacent Prev/Next lookup for Admin Order Detail.
 * Uses supabaseAdmin after requireAdmin() so Pakistan ISP/browser token stalls never
 * break navigation, and EXPLICITLY includes ALL non-trashed statuses (including
 * `cancelled` and `refunded`) with deterministic created_at + id tie-breaking.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'Order id required' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const row = data as OrderRow;
    const order = mapOrder(row);

    const includeAdjacent = req.nextUrl.searchParams.get('adjacent') === '1';
    if (!includeAdjacent) {
      return NextResponse.json(
        { order },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      );
    }

    // Newer order (Left arrow ←): created_at > current, or created_at == current AND id > current
    // Older order (Right arrow →): created_at < current, or created_at == current AND id < current
    // Include ALL non-trashed orders (explicitly including cancelled, refunded, delivered, etc.)
    const createdAt = row.created_at;
    const baseFilter = 'status.is.null,status.not.in.(trash,deleted)';

    const [prevRes, nextRes] = await Promise.all([
      supabaseAdmin
        .from('orders')
        .select('id, created_at')
        .is('deleted_at', null)
        .or(baseFilter)
        .or(`created_at.gt.${createdAt},and(created_at.eq.${createdAt},id.gt.${row.id})`)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('orders')
        .select('id, created_at')
        .is('deleted_at', null)
        .or(baseFilter)
        .or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${row.id})`)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    return NextResponse.json(
      {
        order,
        prevOrderId: prevRes.data?.id ?? null,
        nextOrderId: nextRes.data?.id ?? null,
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err: unknown) {
    console.error('[/api/admin/orders/[id]] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load order' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }
}
