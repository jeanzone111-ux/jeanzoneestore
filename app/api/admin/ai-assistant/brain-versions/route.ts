import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { validateAssistantBrainJson } from '@/lib/ai/assistant-brain-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/ai-assistant/brain-versions
 * Lists recent saved JSON Brain snapshots for 1-click rollback (admin-only).
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const { data, error } = await supabaseAdmin
    .from('assistant_brain_versions')
    .select('id, version_number, label, created_by, created_at, snapshot')
    .order('version_number', { ascending: false })
    .limit(20);

  if (error) {
    // Graceful response if migration hasn't been applied on an older clone yet
    if (/does not exist|relation/i.test(error.message || '')) {
      return NextResponse.json({ versions: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const versions = (data || []).map((v) => {
    const snap = (v.snapshot || {}) as { items?: unknown[] };
    return {
      id: v.id,
      version_number: v.version_number,
      label: v.label,
      created_by: v.created_by,
      created_at: v.created_at,
      item_count: Array.isArray(snap.items) ? snap.items.length : 0,
    };
  });

  return NextResponse.json({ versions });
}

/**
 * POST /api/admin/ai-assistant/brain-versions
 * Supports:
 * - action: 'snapshot' -> save current `assistant_training` rows as a versioned backup
 * - action: 'restore'  -> restore a saved snapshot back into `assistant_training`
 * - action: 'validate' -> validate a single-file JSON Brain payload without mutating DB
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      action?: 'snapshot' | 'restore' | 'validate';
      label?: string;
      versionId?: string;
      payload?: unknown;
    };

    if (body.action === 'validate') {
      const check = validateAssistantBrainJson(body.payload);
      return NextResponse.json(check, { status: check.ok ? 200 : 400 });
    }

    if (body.action === 'snapshot') {
      const { data: currentItems, error: readErr } = await supabaseAdmin
        .from('assistant_training')
        .select('kind, title, input_text, output_text, active')
        .order('created_at', { ascending: true });
      if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });

      const { data: latest } = await supabaseAdmin
        .from('assistant_brain_versions')
        .select('version_number')
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextVer = Number(latest?.version_number || 0) + 1;
      const label = (body.label || '').trim().slice(0, 120) || `Snapshot v${nextVer}`;

      const { data: inserted, error: insErr } = await supabaseAdmin
        .from('assistant_brain_versions')
        .insert({
          version_number: nextVer,
          label,
          snapshot: {
            schema_version: '2.0',
            saved_at: new Date().toISOString(),
            items: currentItems || [],
          },
          created_by: 'admin',
        })
        .select('id, version_number, label, created_at')
        .single();

      if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
      return NextResponse.json({ ok: true, version: inserted, item_count: (currentItems || []).length });
    }

    if (body.action === 'restore') {
      const versionId = String(body.versionId || '').trim();
      if (!versionId) return NextResponse.json({ error: 'versionId is required' }, { status: 400 });

      const { data: verRow, error: verErr } = await supabaseAdmin
        .from('assistant_brain_versions')
        .select('id, version_number, label, snapshot')
        .eq('id', versionId)
        .maybeSingle();

      if (verErr || !verRow) {
        return NextResponse.json({ error: 'Version not found' }, { status: 404 });
      }

      const check = validateAssistantBrainJson(verRow.snapshot);
      if (!check.ok || !check.sanitized) {
        return NextResponse.json({ error: check.error || 'Snapshot failed validation' }, { status: 400 });
      }

      // Replace active training entries cleanly with validated snapshot rows
      await supabaseAdmin
        .from('assistant_training')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');

      if (check.sanitized.items.length > 0) {
        const { error: repErr } = await supabaseAdmin
          .from('assistant_training')
          .insert(check.sanitized.items);
        if (repErr) return NextResponse.json({ error: repErr.message }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        restoredVersion: verRow.version_number,
        restoredCount: check.sanitized.items.length,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Brain versions request failed' },
      { status: 500 }
    );
  }
}
