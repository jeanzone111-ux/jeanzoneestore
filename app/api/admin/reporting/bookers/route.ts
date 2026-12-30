import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingTableError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = String((err as { message?: string })?.message || '');
  return code === '42P01' || code === 'PGRST205' || msg.includes('order_bookers');
}

function sanitizeCode(raw: string): string {
  return raw.trim().replace(/^#/, '').replace(/\s+/g, '').toLowerCase().slice(0, 40);
}

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const { data, error } = await supabaseAdmin
      .from('order_bookers')
      .select('id, name, code, commission_type, commission_value, is_active, notes, created_at, updated_at')
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({ bookers: [], tableReady: false });
      }
      throw error;
    }

    return NextResponse.json(
      { bookers: data ?? [], tableReady: true },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load team bookers';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => null)) as {
      name?: string;
      code?: string;
      commission_type?: string;
      commission_value?: number;
      is_active?: boolean;
      notes?: string;
    } | null;

    const name = String(body?.name ?? '').trim().slice(0, 80);
    const code = sanitizeCode(String(body?.code ?? name));
    if (!name || !code) {
      return NextResponse.json({ error: 'Name and note tag code are required' }, { status: 400 });
    }
    const commissionType = body?.commission_type === 'percent_of_sales' ? 'percent_of_sales' : 'fixed_per_order';
    const commissionValue = Math.max(0, Number(body?.commission_value ?? 0) || 0);

    const { data, error } = await supabaseAdmin
      .from('order_bookers')
      .insert({
        name,
        code,
        commission_type: commissionType,
        commission_value: commissionValue,
        is_active: body?.is_active !== false,
        notes: body?.notes ? String(body.notes).trim().slice(0, 200) : null,
      })
      .select('id, name, code, commission_type, commission_value, is_active, notes, created_at, updated_at')
      .single();

    if (error) {
      if ((error as { code?: string })?.code === '23505') {
        return NextResponse.json({ error: `Tag "#${code}" already exists` }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json({ booker: data }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create booker';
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
      code?: string;
      commission_type?: string;
      commission_value?: number;
      is_active?: boolean;
      notes?: string;
    } | null;

    const id = String(body?.id ?? '').trim();
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Valid booker id is required' }, { status: 400 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body?.name !== undefined) {
      const name = String(body.name).trim().slice(0, 80);
      if (!name) return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
      patch.name = name;
    }
    if (body?.code !== undefined) {
      const code = sanitizeCode(String(body.code));
      if (!code) return NextResponse.json({ error: 'Tag code cannot be empty' }, { status: 400 });
      patch.code = code;
    }
    if (body?.commission_type !== undefined) {
      patch.commission_type = body.commission_type === 'percent_of_sales' ? 'percent_of_sales' : 'fixed_per_order';
    }
    if (body?.commission_value !== undefined) {
      patch.commission_value = Math.max(0, Number(body.commission_value) || 0);
    }
    if (body?.is_active !== undefined) {
      patch.is_active = Boolean(body.is_active);
    }
    if (body?.notes !== undefined) {
      patch.notes = body.notes ? String(body.notes).trim().slice(0, 200) : null;
    }

    const { data, error } = await supabaseAdmin
      .from('order_bookers')
      .update(patch)
      .eq('id', id)
      .select('id, name, code, commission_type, commission_value, is_active, notes, created_at, updated_at')
      .single();

    if (error) {
      if ((error as { code?: string })?.code === '23505') {
        return NextResponse.json({ error: 'That tag code is already in use' }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json({ booker: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update booker';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const id = (req.nextUrl.searchParams.get('id') || '').trim();
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'Valid booker id is required' }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from('order_bookers')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete booker';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
