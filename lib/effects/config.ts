/**
 * Seasonal effects config: defaults, tolerant normalisation and strict
 * server-side validation.
 *
 * Storage shape (single `store_settings.seasonal_effects` JSONB column):
 *   { master_enabled, auto_lite, active_effect, effects: { [id]: {...} } }
 */

import { SEASONAL_EFFECTS } from './registry';
import { SEASONAL_EFFECT_IDS, type SeasonalEffectId, type SeasonalEffectSettings, type SeasonalEffectsConfig } from './types';

export const SEASONAL_EFFECT_LIMITS = {
  density: { min: 5, max: 80 },
  speed: { min: 1, max: 10 },
  size: { min: 1, max: 6 },
  opacity: { min: 20, max: 100 },
} as const;

export function defaultSeasonalEffectSettings(id: SeasonalEffectId): SeasonalEffectSettings {
  const definition = SEASONAL_EFFECTS[id];
  return {
    enabled: false,
    density: definition.defaultDensity,
    speed: definition.defaultSpeed,
    size: definition.defaultSize,
    opacity: 100,
    start_at: null,
    end_at: null,
  };
}

export function createDefaultSeasonalEffectsConfig(): SeasonalEffectsConfig {
  const effects = {} as Record<SeasonalEffectId, SeasonalEffectSettings>;
  for (const id of SEASONAL_EFFECT_IDS) effects[id] = defaultSeasonalEffectSettings(id);
  return {
    master_enabled: false,
    auto_lite: true,
    active_effect: null,
    effects,
  };
}

export function isSeasonalEffectId(value: unknown): value is SeasonalEffectId {
  return typeof value === 'string' && (SEASONAL_EFFECT_IDS as readonly string[]).includes(value);
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function normalizeOneEffect(id: SeasonalEffectId, raw: unknown): SeasonalEffectSettings {
  const defaults = defaultSeasonalEffectSettings(id);
  const source = asRecord(raw);
  const limits = SEASONAL_EFFECT_LIMITS;
  return {
    enabled: source.enabled === true,
    density: clampInt(source.density, defaults.density, limits.density.min, limits.density.max),
    speed: clampInt(source.speed, defaults.speed, limits.speed.min, limits.speed.max),
    size: clampInt(source.size, defaults.size, limits.size.min, limits.size.max),
    opacity: clampInt(source.opacity, defaults.opacity, limits.opacity.min, limits.opacity.max),
    start_at: normalizeDate(source.start_at),
    end_at: normalizeDate(source.end_at),
  };
}

/** Tolerant normaliser — always returns a complete, safe config. */
export function normalizeSeasonalEffectsConfig(raw: unknown): SeasonalEffectsConfig {
  const parsed = parseMaybeJson(raw);
  const source = asRecord(parsed);
  const rawEffects = asRecord(source.effects);

  const effects = {} as Record<SeasonalEffectId, SeasonalEffectSettings>;
  for (const id of SEASONAL_EFFECT_IDS) {
    effects[id] = normalizeOneEffect(id, rawEffects[id]);
  }

  const activeEffect = isSeasonalEffectId(source.active_effect) ? source.active_effect : null;

  return {
    master_enabled: source.master_enabled === true,
    auto_lite: source.auto_lite !== false,
    active_effect: activeEffect,
    effects,
  };
}

/** True when nothing has been configured (safe to skip persisting on older DBs). */
export function isPristineSeasonalEffectsConfig(config: SeasonalEffectsConfig): boolean {
  if (config.master_enabled || config.active_effect) return false;
  return SEASONAL_EFFECT_IDS.every((id) => {
    const settings = config.effects[id];
    return !settings.enabled && !settings.start_at && !settings.end_at;
  });
}

function requireRange(label: string, value: unknown, min: number, max: number): void {
  if (value === undefined || value === null || value === '') return;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
}

/**
 * Strict validator — used on the server before persisting.
 * Rejects out-of-range values and invalid/backwards schedules instead of
 * silently clamping them.
 */
export function validateSeasonalEffectsConfig(raw: unknown): SeasonalEffectsConfig {
  const parsed = parseMaybeJson(raw);
  const source = asRecord(parsed);
  const rawEffects = asRecord(source.effects);

  if (source.active_effect !== undefined && source.active_effect !== null && !isSeasonalEffectId(source.active_effect)) {
    throw new Error('Unknown seasonal effect selected.');
  }

  for (const id of SEASONAL_EFFECT_IDS) {
    const entry = rawEffects[id];
    if (entry === undefined || entry === null) continue;
    const effect = asRecord(entry);
    const name = SEASONAL_EFFECTS[id].name;
    const limits = SEASONAL_EFFECT_LIMITS;

    requireRange(`${name} density`, effect.density, limits.density.min, limits.density.max);
    requireRange(`${name} speed`, effect.speed, limits.speed.min, limits.speed.max);
    requireRange(`${name} size`, effect.size, limits.size.min, limits.size.max);
    requireRange(`${name} opacity`, effect.opacity, limits.opacity.min, limits.opacity.max);

    const start = normalizeDate(effect.start_at);
    const end = normalizeDate(effect.end_at);
    if (effect.start_at && !start) throw new Error(`${name} schedule start is not a valid date.`);
    if (effect.end_at && !end) throw new Error(`${name} schedule end is not a valid date.`);
    if (start && end && new Date(end).getTime() <= new Date(start).getTime()) {
      throw new Error(`${name} schedule end must be after the start.`);
    }
  }

  return normalizeSeasonalEffectsConfig(parsed);
}
