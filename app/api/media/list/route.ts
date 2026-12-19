import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/media/list
 * Authoritative no-store Media Library listing for Admin.
 * Uses supabaseAdmin after requireAdmin() so browser REST proxy caches never serve stale
 * `Pending` / pre-upload / pre-delete snapshots.
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get('search') || '').trim();
    const aiFilter = sp.get('aiFilter') || 'all';
    const typeFilter = sp.get('typeFilter') || 'all';
    const sortBy = sp.get('sortBy') || 'newest';
    const includeDeletedBytes = sp.get('includeDeletedBytes') === '1';

    let query = supabaseAdmin.from('media_library').select('*').is('deleted_at', null);

    if (search) {
      query = query.ilike('original_filename', `%${search}%`);
    }
    if (aiFilter === 'generated') {
      query = query.eq('ai_generated', true);
    } else if (aiFilter === 'pending') {
      query = query.or('ai_generated.eq.false,ai_generated.is.null');
    }
    if (typeFilter === 'image') {
      query = query.like('mime_type', 'image/%');
    } else if (typeFilter === 'video') {
      query = query.like('mime_type', 'video/%');
    }

    if (sortBy === 'oldest') query = query.order('created_at', { ascending: true });
    else if (sortBy === 'size-desc') query = query.order('file_size', { ascending: false });
    else if (sortBy === 'size-asc') query = query.order('file_size', { ascending: true });
    else query = query.order('created_at', { ascending: false });

    const { data, error } = await query;
    if (error) throw error;

    let deletedBytes = 0;
    if (includeDeletedBytes) {
      const { data: deletedData } = await supabaseAdmin
        .from('media_library')
        .select('file_size')
        .not('deleted_at', 'is', null);
      deletedBytes = (deletedData || []).reduce((sum, item) => sum + (item.file_size || 0), 0);
    }

    return NextResponse.json(
      { items: data || [], deletedBytes },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  } catch (err: unknown) {
    console.error('[API /api/media/list] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load media files' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }
}
