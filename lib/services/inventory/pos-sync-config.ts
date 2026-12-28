import 'server-only';

import { supabaseAdmin } from '@/lib/supabase/admin';

export interface PosSyncConfig {
  pos_sync_url: string | null;
  pos_sync_secret: string | null;
  estore_secret: string | null;
  enabled: boolean;
  updated_at?: string | null;
  source: 'db' | 'env' | 'none';
}

const CACHE_TTL_MS = 60_000;
let cachedConfig: PosSyncConfig | null = null;
let cachedAt = 0;

export function invalidatePosSyncConfigCache(): void {
  cachedConfig = null;
  cachedAt = 0;
}

function envFallback(): PosSyncConfig {
  const enabled = process.env.POS_SYNC_ENABLED === 'true';
  const url = process.env.POS_SYNC_URL || null;
  const secret = process.env.POS_SYNC_SECRET || null;
  return {
    pos_sync_url: url,
    pos_sync_secret: secret,
    estore_secret: secret,
    enabled,
    updated_at: null,
    source: enabled && url && secret ? 'env' : 'none',
  };
}

export async function getPosSyncConfig(options?: { bypassCache?: boolean }): Promise<PosSyncConfig> {
  const now = Date.now();
  if (!options?.bypassCache && cachedConfig && now - cachedAt < CACHE_TTL_MS) {
    return cachedConfig;
  }
  try {
    const { data, error } = await supabaseAdmin
      .from('pos_sync_config')
      .select('pos_sync_url, pos_sync_secret, estore_secret, enabled, updated_at')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data) {
      const cfg: PosSyncConfig = {
        pos_sync_url: data.pos_sync_url ?? null,
        pos_sync_secret: data.pos_sync_secret ?? null,
        estore_secret: data.estore_secret ?? null,
        enabled: Boolean(data.enabled),
        updated_at: data.updated_at ?? null,
        source: 'db',
      };
      cachedConfig = cfg;
      cachedAt = now;
      return cfg;
    }
  } catch {
    /* table not migrated yet — fall back to env */
  }
  const fallback = envFallback();
  cachedConfig = fallback;
  cachedAt = now;
  return fallback;
}
