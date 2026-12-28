'use server';

import { getAdminUser } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { invalidatePosSyncConfigCache } from './pos-sync-config';

interface SavePosSyncResult {
  ok: boolean;
  error?: string;
  config?: {
    pos_sync_url: string | null;
    pos_sync_secret: string | null;
    estore_secret: string | null;
    enabled: boolean;
  };
}

function clean(v: unknown, max = 400): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function validUrl(v: string): boolean {
  if (!v) return true;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export async function savePosSyncConfig(input: {
  posSyncUrl?: unknown;
  posSyncSecret?: unknown;
  estoreSecret?: unknown;
  enabled?: unknown;
}): Promise<SavePosSyncResult> {
  const admin = await getAdminUser();
  if (!admin) return { ok: false, error: 'Unauthorized' };

  const posSyncUrl = clean(input.posSyncUrl, 500);
  const posSyncSecret = clean(input.posSyncSecret, 200);
  const estoreSecret = clean(input.estoreSecret, 200);
  const enabled = Boolean(input.enabled);

  if (!validUrl(posSyncUrl)) return { ok: false, error: 'POS Sync URL must be https://' };
  if (enabled && (!posSyncUrl || !posSyncSecret)) {
    return { ok: false, error: 'POS Sync URL and secret required to enable sync' };
  }
  if (posSyncSecret && posSyncSecret.length < 8) {
    return { ok: false, error: 'POS Sync secret must be at least 8 characters' };
  }
  if (estoreSecret && estoreSecret.length < 8) {
    return { ok: false, error: 'Store Sync secret must be at least 8 characters' };
  }

  const { data, error } = await supabaseAdmin
    .from('pos_sync_config')
    .upsert(
      {
        id: 1,
        pos_sync_url: posSyncUrl || null,
        pos_sync_secret: posSyncSecret || null,
        estore_secret: estoreSecret || null,
        enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    .select('pos_sync_url, pos_sync_secret, estore_secret, enabled')
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message || 'Failed to save sync config' };
  }
  invalidatePosSyncConfigCache();
  return { ok: true, config: data };
}
