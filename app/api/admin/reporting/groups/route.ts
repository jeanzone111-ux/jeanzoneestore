import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_COLOR_RE = /^#[0-9a-f]{3,8}$/i;

function isMissingTableError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = String((err as { message?: string })?.message || '');
  return code === '42P01' || code === 'PGRST205' || msg.includes('reporting_product_groups');
}

function sanitizeProductIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item ?? '').trim();
    if (UUID_RE.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { data, error } = await supabaseAdmin
      .from('reporting_product_groups')
      .select('id, name, color, product_ids, sort_order, created_at, updated_at')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({ groups: [], tableReady: false });
      }
      throw error;
    }

    return NextResponse.json(
      { groups: data ?? [], tableReady: true },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load reporting groups';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => null)) as {
      name?: string;
      color?: string;
      product_ids?: unknown;
      sort_order?: number;
    } | null;

    const name = String(body?.name ?? '').trim().slice(0, 80);
    if (!name) {
      return NextResponse.json({ error: 'Group name is required' }, { status: 400 });
    }
    const color = HEX_COLOR_RE.test(String(body?.color ?? '')) ? String(body?.color) : '#6366f1';
    const productIds = sanitizeProductIds(body?.product_ids);
    const sortOrder = Number.isFinite(Number(body?.sort_order)) ? Number(body?.sort_order) : 0;

    const { data, error } = await supabaseAdmin
      .from('reporting_product_groups')
      .insert({
        name,
        color,
        product_ids: productIds,
        sort_order: sortOrder,
      })
      .select('id, name, color, product_ids, sort_order, created_at, updated_at')
      .single();

    if (error) throw error;
    return NextResponse.json({ group: data }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create group';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => null)) as {
      id?: string;
      name?: string;
      color?: string;
      product_ids?: unknown;
      sort_order?: number;
    } | null;

    const id = String(body?.id ?? '').trim();
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Valid group id is required' }, { status: 400 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body?.name !== undefined) {
      const name = String(body.name).trim().slice(0, 80);
      if (!name) return NextResponse.json({ error: 'Group name cannot be empty' }, { status: 400 });
      patch.name = name;
    }
    if (body?.color !== undefined && HEX_COLOR_RE.test(String(body.color))) {
      patch.color = String(body.color);
    }
    if (body?.product_ids !== undefined) {
      patch.product_ids = sanitizeProductIds(body.product_ids);
    }
    if (body?.sort_order !== undefined && Number.isFinite(Number(body.sort_order))) {
      patch.sort_order = Number(body.sort_order);
    }

    const { data, error } = await supabaseAdmin
      .from('reporting_product_groups')
      .update(patch)
      .eq('id', id)
      .select('id, name, color, product_ids, sort_order, created_at, updated_at')
      .single();

    if (error) throw error;
    return NextResponse.json({ group: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update group';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const id = (req.nextUrl.searchParams.get('id') || '').trim();
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Valid group id is required' }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from('reporting_product_groups')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete group';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
