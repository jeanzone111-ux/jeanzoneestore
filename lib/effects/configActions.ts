/**
 * Pure config transitions used by the admin panel.
 * Keeping them here means the UI components stay presentational (SSOT).
 */

import { defaultSeasonalEffectSettings } from './config';
import type { SeasonalEffectId, SeasonalEffectSettings, SeasonalEffectsConfig } from './types';

export function patchEffect(
  config: SeasonalEffectsConfig,
  id: SeasonalEffectId,
  patch: Partial<SeasonalEffectSettings>
): SeasonalEffectsConfig {
  return {
    ...config,
    effects: {
      ...config.effects,
      [id]: { ...config.effects[id], ...patch },
    },
  };
}

/** Select an effect and enable it — exactly one effect is active at a time. */
export function selectEffect(config: SeasonalEffectsConfig, id: SeasonalEffectId): SeasonalEffectsConfig {
  return {
    ...patchEffect(config, id, { enabled: true }),
    active_effect: id,
  };
}

/** Reset one effect's controls/schedule to registry defaults (stays enabled). */
export function resetEffect(config: SeasonalEffectsConfig, id: SeasonalEffectId): SeasonalEffectsConfig {
  return {
    ...config,
    effects: {
      ...config.effects,
      [id]: { ...defaultSeasonalEffectSettings(id), enabled: config.effects[id]?.enabled ?? false },
    },
  };
}

export function setMasterEnabled(config: SeasonalEffectsConfig, enabled: boolean): SeasonalEffectsConfig {
  if (!enabled) return { ...config, master_enabled: false };

  // Turning the master on with nothing selected picks the first effect so the
  // admin immediately sees something instead of an empty storefront.
  if (!config.active_effect) {
    const fallback: SeasonalEffectId = 'snow';
    return { ...selectEffect(config, fallback), master_enabled: true };
  }
  const settings = config.effects[config.active_effect];
  const next = settings?.enabled ? config : patchEffect(config, config.active_effect, { enabled: true });
  return { ...next, master_enabled: true };
}
