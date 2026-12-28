import 'server-only';

import { getPosSyncConfig, type PosSyncConfig } from './pos-sync-config';

/**
 * Server-only helper to check if one-way Store -> POS product sync is enabled.
 * Disabled by default so e-store stays 100% independent.
 */
export function isPosSyncEnabledFromConfig(cfg: PosSyncConfig): boolean {
  if (cfg.source === 'db') {
    return Boolean(cfg.enabled && cfg.pos_sync_url && cfg.pos_sync_secret);
  }
  return Boolean(cfg.enabled && cfg.pos_sync_url && cfg.pos_sync_secret);
}

export async function isPosSyncEnabled(): Promise<boolean> {
  return isPosSyncEnabledFromConfig(await getPosSyncConfig());
}
