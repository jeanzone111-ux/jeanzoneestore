import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { validateAssistantBrainJson } from '@/lib/ai/assistant-brain-schema';

export const dynamic = 'force-dynamic';

const VALID_KINDS = new Set(['instruction', 'qa', 'synonym', 'test_case']);

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const { data, error } = await supabaseAdmin
    .from('assistant_training')
    .select('*')
    .order('kind', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ items: data || [] });
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = await req.json();

    // Bulk import support (used by Single-File JSON Brain Import: replace | merge | append)
    if (Array.isArray(body.items)) {
      const validation = validateAssistantBrainJson(body);
      if (!validation.ok || !validation.sanitized) {
        return NextResponse.json(
          { error: validation.error || 'Invalid Brain JSON payload', warnings: validation.warnings },
          { status: 400 }
        );
      }

      const importMode: 'replace' | 'merge' | 'append' =
        body.importMode === 'merge' || body.importMode === 'append' || body.importMode === 'replace'
          ? body.importMode
          : body.replaceExisting
          ? 'replace'
          : 'append';

      const rows = validation.sanitized.items.map((it, idx) => ({
        kind: it.kind,
        title: it.title,
        input_text: it.input_text,
        output_text: it.output_text,
        active: it.active,
        sort_order: idx + 1,
      }));

      // Auto-snapshot current training before destructive replace (best-effort if version table exists)
      if (importMode === 'replace') {
        try {
          const { data: prevRows } = await supabaseAdmin
            .from('assistant_training')
            .select('kind, title, input_text, output_text, active');
          if (prevRows && prevRows.length > 0) {
            const { data: latest } = await supabaseAdmin
              .from('assistant_brain_versions')
              .select('version_number')
              .order('version_number', { ascending: false })
              .limit(1)
              .maybeSingle();
            await supabaseAdmin.from('assistant_brain_versions').insert({
              version_number: Number(latest?.version_number || 0) + 1,
              label: `Auto-backup before Replace (${prevRows.length} items)`,
              snapshot: { schema_version: '2.0', items: prevRows },
              created_by: 'admin-auto',
            });
          }
        } catch {
          // Graceful on un-migrated clones
        }
      }

      if (importMode === 'replace') {
        await supabaseAdmin
          .from('assistant_training')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (rows.length === 0) {
          try { revalidateTag('assistant-training', 'max'); } catch {}
          return NextResponse.json({ imported: 0, updated: 0, mode: importMode, items: [] });
        }
        const { data, error } = await supabaseAdmin.from('assistant_training').insert(rows).select('*');
        if (error) throw error;
        try { revalidateTag('assistant-training', 'max'); } catch {}
        return NextResponse.json({ imported: data?.length || 0, updated: 0, mode: importMode, items: data || [] });
      }

      if (importMode === 'merge') {
        const { data: existing } = await supabaseAdmin
          .from('assistant_training')
          .select('id, kind, input_text');
        const existingMap = new Map<string, string>();
        for (const ex of existing || []) {
          existingMap.set(`${ex.kind}::${String(ex.input_text || '').trim().toLowerCase()}`, ex.id);
        }
        let updatedCount = 0;
        const toInsert: typeof rows = [];
        for (const r of rows) {
          const key = `${r.kind}::${r.input_text.toLowerCase()}`;
          const matchId = existingMap.get(key);
          if (matchId) {
            await supabaseAdmin
              .from('assistant_training')
              .update({
                title: r.title,
                output_text: r.output_text,
                active: r.active,
                updated_at: new Date().toISOString(),
              })
              .eq('id', matchId);
            updatedCount++;
          } else {
            toInsert.push(r);
          }
        }
        let insertedCount = 0;
        if (toInsert.length > 0) {
          const { data: insData, error: insErr } = await supabaseAdmin
            .from('assistant_training')
            .insert(toInsert)
            .select('*');
          if (insErr) throw insErr;
          insertedCount = insData?.length || 0;
        }
        try { revalidateTag('assistant-training', 'max'); } catch {}
        return NextResponse.json({ imported: insertedCount, updated: updatedCount, mode: importMode });
      }

      // Default: append only
      if (rows.length === 0) {
        return NextResponse.json({ imported: 0, updated: 0, mode: 'append', items: [] });
      }
      const { data, error } = await supabaseAdmin.from('assistant_training').insert(rows).select('*');
      if (error) throw error;
      try { revalidateTag('assistant-training', 'max'); } catch {}
      return NextResponse.json({ imported: data?.length || 0, updated: 0, mode: 'append', items: data || [] });
    }

    const kind = String(body.kind || '');
    if (!VALID_KINDS.has(kind)) {
      return NextResponse.json({ error: 'Invalid training kind' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('assistant_training')
      .insert({
        kind,
        title: String(body.title || '').trim(),
        input_text: String(body.input_text || '').trim(),
        output_text: String(body.output_text || '').trim(),
        active: body.active !== false,
        sort_order: Number(body.sort_order || 0),
      })
      .select('*')
      .single();

    if (error) throw error;
    try { revalidateTag('assistant-training', 'max'); } catch {}
    return NextResponse.json({ item: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create training item' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) patch.title = String(body.title).trim();
    if (body.input_text !== undefined) patch.input_text = String(body.input_text).trim();
    if (body.output_text !== undefined) patch.output_text = String(body.output_text).trim();
    if (body.active !== undefined) patch.active = Boolean(body.active);

    const { data, error } = await supabaseAdmin
      .from('assistant_training')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;
    try { revalidateTag('assistant-training', 'max'); } catch {}
    return NextResponse.json({ item: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update training item' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const clearAll = req.nextUrl.searchParams.get('all') === '1';
  if (clearAll) {
    const { error } = await supabaseAdmin
      .from('assistant_training')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000');
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    try { revalidateTag('assistant-training', 'max'); } catch {}
    return NextResponse.json({ clearedAll: true });
  }

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const { error } = await supabaseAdmin.from('assistant_training').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  try { revalidateTag('assistant-training', 'max'); } catch {}
  return NextResponse.json({ deleted: true });
}
