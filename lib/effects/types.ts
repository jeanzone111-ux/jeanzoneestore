/**
 * Seasonal & event effect types (SSOT).
 *
 * Every effect id lives here exactly once. The registry (lib/effects/registry.ts)
 * maps each id to its visual definition, defaults and sprite recipe.
 */

export const SEASONAL_EFFECT_IDS = [
  // Seasons
  'snow',
  'rain',
  'leaves',
  'petals',
  'bubbles',
  'sun',
  // Events
  'stars',
  'lant',
  'eidc',
  'flag',
  'xmas',
  'fire',
  'hearts',
  'hall',
  'school',
  'mom',
  'bf',
  'conf',
  'ball',
] as const;

export type SeasonalEffectId = (typeof SEASONAL_EFFECT_IDS)[number];

export type SeasonalEffectGroup = 'season' | 'event';

export type SeasonalMotion = 'fall' | 'rise' | 'twinkle' | 'fireworks';

/** Stored per effect — each effect remembers its own values. */
export interface SeasonalEffectSettings {
  enabled: boolean;
  /** 5–80 particles */
  density: number;
  /** 1–10 */
  speed: number;
  /** 1–6 */
  size: number;
  /** 20–100 (%) */
  opacity: number;
  /** ISO-8601 UTC timestamp, or null = no schedule */
  start_at: string | null;
  /** ISO-8601 UTC timestamp, or null = no end */
  end_at: string | null;
}

export interface SeasonalEffectsConfig {
  /** Master switch — off means the whole storefront shows nothing. */
  master_enabled: boolean;
  /** Adaptive performance mode (default on). */
  auto_lite: boolean;
  /** Exactly one effect can be active at a time. */
  active_effect: SeasonalEffectId | null;
  effects: Record<SeasonalEffectId, SeasonalEffectSettings>;
}
