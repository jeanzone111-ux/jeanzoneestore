import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lightweight server-proxied live variant stock endpoint for PDP mount refresh.
 * Keeps the browser from calling supabase.co directly (ISP/Jazz-safe, zero credential leak).
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: 'Invalid product id' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from('product_variants')
    .select('id, stock')
    .eq('product_id', id);

  if (error) {
    return NextResponse.json({ error: 'Failed to load stock' }, { status: 500 });
  }

  return NextResponse.json(
    { variants: data || [] },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    }
  );
}
