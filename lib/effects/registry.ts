/**
 * Seasonal effect registry — the SINGLE source of effect definitions.
 *
 * Adding an effect = add one entry here (+ its sprite kind in sprites.ts).
 * Nothing else needs to change: engine, admin UI and previews are all driven
 * by this registry.
 *
 * Values are the exact defaults from the approved reference gallery.
 */

import type { SeasonalEffectGroup, SeasonalEffectId, SeasonalMotion } from './types';
import type { SpriteSpec } from './sprites';

export interface SeasonalEffectDefinition {
  id: SeasonalEffectId;
  name: string;
  group: SeasonalEffectGroup;
  motion: SeasonalMotion;
  /** Preview-stage background only; the storefront canvas stays transparent. */
  background: string;
  /** Base sprite draw size (before the user size multiplier). */
  baseSize: number;
  defaultDensity: number;
  defaultSpeed: number;
  defaultSize: number;
  vy: readonly [number, number];
  vx: number;
  sway: number;
  rotate: number;
  wobble: number;
  sprites: readonly SpriteSpec[];
  /** Ramadan stars render a crescent moon in the top-right corner. */
  moon: boolean;
}

type DefinitionInput = Omit<
  SeasonalEffectDefinition,
  'defaultSpeed' | 'defaultSize' | 'moon' | 'vx' | 'sway' | 'rotate' | 'wobble'
> &
  Partial<Pick<SeasonalEffectDefinition, 'defaultSpeed' | 'defaultSize' | 'moon' | 'vx' | 'sway' | 'rotate' | 'wobble'>>;

function defineEffect(input: DefinitionInput): SeasonalEffectDefinition {
  return {
    defaultSpeed: 3,
    defaultSize: 3,
    moon: false,
    vx: 0,
    sway: 0,
    rotate: 0,
    wobble: 0,
    ...input,
  };
}

export const SEASONAL_EFFECTS: Record<SeasonalEffectId, SeasonalEffectDefinition> = {
  // ── Seasons ───────────────────────────────────────────────────────────────
  snow: defineEffect({
    id: 'snow',
    name: 'Winter snow',
    group: 'season',
    motion: 'fall',
    background: '#27425c',
    baseSize: 16,
    defaultDensity: 35,
    vy: [0.5, 1.1],
    sway: 0.6,
    rotate: 0.02,
    sprites: [{ kind: 'flake' }],
  }),
  rain: defineEffect({
    id: 'rain',
    name: 'Monsoon rain',
    group: 'season',
    motion: 'fall',
    background: '#2e3b4a',
    baseSize: 22,
    defaultDensity: 45,
    defaultSpeed: 4,
    vy: [4, 7],
    vx: 0.4,
    sprites: [{ kind: 'rain', color: '#bcd6ee' }],
  }),
  leaves: defineEffect({
    id: 'leaves',
    name: 'Autumn leaves',
    group: 'season',
    motion: 'fall',
    background: '#4a3426',
    baseSize: 22,
    defaultDensity: 18,
    vy: [0.6, 1.3],
    sway: 1.2,
    rotate: 0.03,
    sprites: [
      { kind: 'leaf', color: '#e07b2e' },
      { kind: 'leaf', color: '#b5521f' },
      { kind: 'leaf', color: '#e9b43a' },
      { kind: 'leaf', color: '#8f3a1a' },
    ],
  }),
  petals: defineEffect({
    id: 'petals',
    name: 'Spring petals',
    group: 'season',
    motion: 'fall',
    background: '#86a98a',
    baseSize: 16,
    defaultDensity: 22,
    vy: [0.5, 1],
    sway: 1,
    rotate: 0.03,
    sprites: [
      { kind: 'petal', color: '#f5b8cc' },
      { kind: 'petal', color: '#ffffff' },
      { kind: 'petal', color: '#f9d0dc' },
    ],
  }),
  bubbles: defineEffect({
    id: 'bubbles',
    name: 'Summer bubbles',
    group: 'season',
    motion: 'rise',
    background: '#3d8fb0',
    baseSize: 24,
    defaultDensity: 16,
    vy: [0.4, 1],
    sway: 0.8,
    sprites: [{ kind: 'bubble' }],
  }),
  sun: defineEffect({
    id: 'sun',
    name: 'Summer sun',
    group: 'season',
    motion: 'rise',
    background: '#e39a2f',
    baseSize: 26,
    defaultDensity: 14,
    vy: [0.2, 0.5],
    sway: 0.4,
    rotate: 0.01,
    sprites: [{ kind: 'sun' }],
  }),

  // ── Events ────────────────────────────────────────────────────────────────
  stars: defineEffect({
    id: 'stars',
    name: 'Ramadan stars',
    group: 'event',
    motion: 'twinkle',
    background: '#12213f',
    baseSize: 14,
    defaultDensity: 28,
    vy: [0, 0],
    sprites: [
      { kind: 'star', color: '#ffd86b' },
      { kind: 'star', color: '#ffffff' },
    ],
    moon: true,
  }),
  lant: defineEffect({
    id: 'lant',
    name: 'Eid lanterns',
    group: 'event',
    motion: 'rise',
    background: '#143b3a',
    baseSize: 30,
    defaultDensity: 10,
    vy: [0.3, 0.7],
    sway: 0.5,
    sprites: [{ kind: 'lantern' }],
  }),
  eidc: defineEffect({
    id: 'eidc',
    name: 'Eid crescents',
    group: 'event',
    motion: 'rise',
    background: '#1c2a5a',
    baseSize: 24,
    defaultDensity: 16,
    vy: [0.3, 0.7],
    sway: 0.5,
    rotate: 0.01,
    sprites: [
      { kind: 'crescent', color: '#ffd86b' },
      { kind: 'crescent', color: '#ffffff' },
    ],
  }),
  flag: defineEffect({
    id: 'flag',
    name: '14 August flags',
    group: 'event',
    motion: 'fall',
    background: '#1b6b3e',
    baseSize: 30,
    defaultDensity: 16,
    vy: [0.5, 1.1],
    sway: 1,
    wobble: 0.5,
    sprites: [
      { kind: 'flagPk' },
      { kind: 'flagPk' },
      { kind: 'crescent', color: '#ffffff' },
    ],
  }),
  xmas: defineEffect({
    id: 'xmas',
    name: 'Christmas',
    group: 'event',
    motion: 'fall',
    background: '#14402b',
    baseSize: 24,
    defaultDensity: 26,
    vy: [0.5, 1.1],
    sway: 1,
    rotate: 0.03,
    sprites: [
      { kind: 'tree' },
      { kind: 'gift', color: '#d63b3b' },
      { kind: 'gift', color: '#2e86de' },
      { kind: 'bauble', color: '#e03a3a' },
      { kind: 'bauble', color: '#ffd86b' },
      { kind: 'cane' },
      { kind: 'flake' },
    ],
  }),
  fire: defineEffect({
    id: 'fire',
    name: 'New Year fireworks',
    group: 'event',
    motion: 'fireworks',
    background: '#0d1226',
    baseSize: 3,
    defaultDensity: 30,
    vy: [0, 0],
    sprites: [],
  }),
  hearts: defineEffect({
    id: 'hearts',
    name: 'Valentine hearts',
    group: 'event',
    motion: 'rise',
    background: '#7d2744',
    baseSize: 20,
    defaultDensity: 16,
    vy: [0.5, 1.1],
    sway: 0.8,
    sprites: [
      { kind: 'heart', color: '#ff8fb1' },
      { kind: 'heart', color: '#ffd0dd' },
      { kind: 'heart', color: '#ff5c8a' },
    ],
  }),
  hall: defineEffect({
    id: 'hall',
    name: 'Halloween',
    group: 'event',
    motion: 'fall',
    background: '#3b2457',
    baseSize: 26,
    defaultDensity: 14,
    vy: [0.5, 1.1],
    sway: 1.2,
    rotate: 0.02,
    sprites: [{ kind: 'pumpkin' }, { kind: 'bat' }, { kind: 'ghost' }],
  }),
  school: defineEffect({
    id: 'school',
    name: 'Back to school',
    group: 'event',
    motion: 'fall',
    background: '#3a6f9a',
    baseSize: 22,
    defaultDensity: 16,
    vy: [0.6, 1.2],
    sway: 1,
    rotate: 0.04,
    sprites: [
      { kind: 'pencil' },
      { kind: 'book', color: '#ef8a3a' },
      { kind: 'apple' },
      { kind: 'star', color: '#ffffff' },
    ],
  }),
  mom: defineEffect({
    id: 'mom',
    name: "Mother's day",
    group: 'event',
    motion: 'fall',
    background: '#b05b86',
    baseSize: 20,
    defaultDensity: 18,
    vy: [0.5, 1],
    sway: 1,
    rotate: 0.03,
    sprites: [
      { kind: 'flower', color: '#ffffff' },
      { kind: 'flower', color: '#ffb3c9' },
      { kind: 'flower', color: '#ffd0a8' },
      { kind: 'heart', color: '#ff5c8a' },
    ],
  }),
  bf: defineEffect({
    id: 'bf',
    name: 'Black Friday',
    group: 'event',
    motion: 'fall',
    background: '#141414',
    baseSize: 20,
    defaultDensity: 28,
    vy: [0.9, 1.7],
    sway: 1,
    rotate: 0.06,
    sprites: [
      { kind: 'tag', color: '#f4b942' },
      { kind: 'tag', color: '#e04646' },
      { kind: 'confetti', color: '#f4b942' },
      { kind: 'confetti', color: '#ffffff' },
    ],
  }),
  conf: defineEffect({
    id: 'conf',
    name: 'Sale confetti',
    group: 'event',
    motion: 'fall',
    background: '#2b2f5a',
    baseSize: 12,
    defaultDensity: 40,
    vy: [1, 2],
    sway: 1,
    rotate: 0.1,
    sprites: [
      { kind: 'confetti', color: '#ff6b6b' },
      { kind: 'confetti', color: '#ffd166' },
      { kind: 'confetti', color: '#6bcb77' },
      { kind: 'confetti', color: '#4d96ff' },
      { kind: 'confetti', color: '#ff9ff3' },
    ],
  }),
  ball: defineEffect({
    id: 'ball',
    name: 'Kids day balloons',
    group: 'event',
    motion: 'rise',
    background: '#8fc5ea',
    baseSize: 34,
    defaultDensity: 10,
    vy: [0.5, 1.1],
    sway: 0.6,
    sprites: [
      { kind: 'balloon', color: '#ff6b6b' },
      { kind: 'balloon', color: '#ffd166' },
      { kind: 'balloon', color: '#6bcb77' },
      { kind: 'balloon', color: '#b388ff' },
      { kind: 'balloon', color: '#ff9ff3' },
    ],
  }),
};

/** Registry order used by every list/grid in the UI. */
export const SEASONAL_EFFECT_LIST: readonly SeasonalEffectDefinition[] = [
  SEASONAL_EFFECTS.snow,
  SEASONAL_EFFECTS.rain,
  SEASONAL_EFFECTS.leaves,
  SEASONAL_EFFECTS.petals,
  SEASONAL_EFFECTS.bubbles,
  SEASONAL_EFFECTS.sun,
  SEASONAL_EFFECTS.stars,
  SEASONAL_EFFECTS.lant,
  SEASONAL_EFFECTS.eidc,
  SEASONAL_EFFECTS.flag,
  SEASONAL_EFFECTS.xmas,
  SEASONAL_EFFECTS.fire,
  SEASONAL_EFFECTS.hearts,
  SEASONAL_EFFECTS.hall,
  SEASONAL_EFFECTS.school,
  SEASONAL_EFFECTS.mom,
  SEASONAL_EFFECTS.bf,
  SEASONAL_EFFECTS.conf,
  SEASONAL_EFFECTS.ball,
];

export function getEffectDefinition(id: SeasonalEffectId): SeasonalEffectDefinition {
  return SEASONAL_EFFECTS[id];
}
