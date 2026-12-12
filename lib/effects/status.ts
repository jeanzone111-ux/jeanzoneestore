/**
 * Live-state resolution for the storefront + admin status labels.
 */

import { evaluateSchedule, describeSchedule, type ScheduleLabel } from './schedule';
import type { SeasonalEffectId, SeasonalEffectsConfig } from './types';
import { SEASONAL_EFFECTS } from './registry';

/**
 * Returns the effect that must render right now, or null.
 * Precedence: master switch → effect enabled → schedule window.
 * `ignoreSchedule` is used only by the customizer live preview.
 */
export function resolveLiveEffect(
  config: SeasonalEffectsConfig,
  now: number = Date.now(),
  ignoreSchedule = false
): SeasonalEffectId | null {
  if (!config.master_enabled) return null;
  const id = config.active_effect;
  if (!id) return null;
  const settings = config.effects[id];
  if (!settings?.enabled) return null;
  if (!ignoreSchedule) {
    const status = evaluateSchedule(settings.start_at, settings.end_at, now);
    if (!status.active) return null;
  }
  return id;
}

export type EffectStateTone = 'success' | 'info' | 'warning' | 'muted' | 'danger';

export interface EffectStateLabel extends ScheduleLabel {
  tone: EffectStateTone;
}

/** Admin status: Disabled / Starts in X / Ends in X / Expired / Active now. */
export function describeEffectState(
  config: SeasonalEffectsConfig,
  effectId: SeasonalEffectId,
  now: number = Date.now()
): EffectStateLabel {
  const settings = config.effects[effectId];

  if (!settings?.enabled) {
    return { label: 'Disabled', tone: 'muted' };
  }
  if (!config.master_enabled) {
    return { label: 'Master switch is off', tone: 'warning' };
  }
  if (config.active_effect !== effectId) {
    return { label: 'Enabled — not the selected effect', tone: 'warning' };
  }

  const definition = SEASONAL_EFFECTS[effectId];
  const schedule = describeSchedule(settings.start_at, settings.end_at, now);
  if (schedule.tone === 'danger') {
    return { label: `${definition.name} schedule expired`, tone: 'danger' };
  }
  return { label: schedule.label, tone: schedule.tone };
}
