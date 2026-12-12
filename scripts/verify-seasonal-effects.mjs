#!/usr/bin/env node
/**
 * verify-seasonal-effects.mjs — executable smoke test for the shared particle
 * engine + config/schedule helpers.
 *
 * No browser needed: esbuild bundles the real modules, then a minimal DOM/canvas
 * stub drives the real rAF loop for every registered effect. Fails loudly if an
 * effect draws nothing, throws, or auto-lite doesn't kick in / recover.
 */
import { build } from 'esbuild';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const entry = `
export { SeasonalEffectEngine } from './lib/effects/engine';
export { SEASONAL_EFFECT_LIST } from './lib/effects/registry';
export { evaluateSchedule } from './lib/effects/schedule';
export { validateSeasonalEffectsConfig, normalizeSeasonalEffectsConfig, createDefaultSeasonalEffectsConfig } from './lib/effects/config';
`;

const bundle = await build({
  stdin: { contents: entry, resolveDir: ROOT, loader: 'ts' },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  logLevel: 'silent',
});

const mod = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

// ── DOM / canvas stubs ──────────────────────────────────────────────────────
function makeContext() {
  const calls = { drawImage: 0, fillRect: 0, clearRect: 0 };
  const gradient = { addColorStop() {} };
  const state = {};
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient;
      if (prop === 'drawImage') return () => { calls.drawImage += 1; };
      if (prop === 'fillRect') return () => { calls.fillRect += 1; };
      if (prop === 'clearRect') return () => { calls.clearRect += 1; };
      if (prop === 'setLineDash') return () => {};
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx, calls };
}

function makeCanvas(width = 64, height = 64) {
  const { ctx, calls } = makeContext();
  return {
    element: {
      width: 0,
      height: 0,
      clientWidth: width,
      clientHeight: height,
      parentElement: null,
      getContext: () => ctx,
    },
    calls,
  };
}

let frameTime = 0;
let rafQueue = [];
let rafSeq = 1;

globalThis.document = {
  hidden: false,
  createElement: () => makeCanvas().element,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.requestAnimationFrame = (cb) => {
  const id = rafSeq++;
  rafQueue.push({ id, cb });
  return id;
};
globalThis.cancelAnimationFrame = (id) => {
  rafQueue = rafQueue.filter((f) => f.id !== id);
};
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.IntersectionObserver = class {
  observe() {}
  disconnect() {}
};

function drain(frames, stepMs) {
  for (let i = 0; i < frames; i++) {
    if (rafQueue.length === 0) break;
    const [next] = rafQueue;
    rafQueue = rafQueue.slice(1);
    frameTime += stepMs;
    next.cb(frameTime);
  }
}

const failures = [];
const assert = (condition, message) => {
  if (!condition) failures.push(message);
};

// ── Every registered effect must draw ───────────────────────────────────────
for (const definition of mod.SEASONAL_EFFECT_LIST) {
  const { element, calls } = makeCanvas(360, 300);
  rafQueue = [];
  frameTime = 0;

  const engine = new mod.SeasonalEffectEngine(element, {
    effectId: definition.id,
    density: definition.defaultDensity,
    speed: definition.defaultSpeed,
    size: definition.defaultSize,
    opacity: 100,
    autoLite: true,
  });

  engine.start();
  drain(24, 16.67);
  engine.destroy();

  assert(calls.clearRect > 0, `${definition.id}: never cleared/drew a frame`);
  assert(
    calls.drawImage > 0 || calls.fillRect > 0,
    `${definition.id}: produced zero particle draws`
  );
}

// ── Auto-lite degrades under load and recovers ──────────────────────────────
{
  const { element } = makeCanvas(360, 300);
  rafQueue = [];
  frameTime = 0;
  let stats = null;

  const engine = new mod.SeasonalEffectEngine(
    element,
    { effectId: 'snow', density: 60, speed: 3, size: 3, opacity: 100, autoLite: true },
    (next) => { stats = next; }
  );
  engine.start();

  drain(31, 50); // ~20 fps
  assert(stats !== null, 'auto-lite: no stats emitted');
  assert(stats && stats.litePercent < 100, `auto-lite: did not reduce density (got ${stats?.litePercent}%)`);

  const reduced = stats?.litePercent ?? 100;
  drain(62, 16.67); // ~60 fps
  assert(stats && stats.litePercent > reduced, 'auto-lite: did not recover density above 57 fps');
  engine.destroy();
}

// ── Schedule semantics + validation ─────────────────────────────────────────
{
  const base = Date.parse('2025-06-01T00:00:00.000Z');
  const always = mod.evaluateSchedule(null, null, base);
  assert(always.active && always.phase === 'always', 'schedule: no window should be always-on');

  const pending = mod.evaluateSchedule('2026-01-01T00:00:00.000Z', null, base);
  assert(!pending.active && pending.phase === 'pending', 'schedule: future start should be pending');

  const active = mod.evaluateSchedule('2025-05-01T00:00:00.000Z', '2025-07-01T00:00:00.000Z', base);
  assert(active.active && active.phase === 'active', 'schedule: inside window should be active');

  const expired = mod.evaluateSchedule(null, '2025-05-01T00:00:00.000Z', base);
  assert(!expired.active && expired.phase === 'expired', 'schedule: past end should be expired');

  const defaults = mod.createDefaultSeasonalEffectsConfig();
  assert(defaults.master_enabled === false, 'config: master switch should default off');
  assert(defaults.auto_lite === true, 'config: auto-lite should default on');
  assert(defaults.active_effect === null, 'config: no effect should be selected by default');

  let threw = false;
  try {
    mod.validateSeasonalEffectsConfig({
      ...defaults,
      active_effect: 'snow',
      effects: {
        ...defaults.effects,
        snow: {
          ...defaults.effects.snow,
          enabled: true,
          start_at: '2030-01-02T00:00:00.000Z',
          end_at: '2030-01-01T00:00:00.000Z',
        },
      },
    });
  } catch {
    threw = true;
  }
  assert(threw, 'config: end-before-start should be rejected');

  threw = false;
  try {
    mod.validateSeasonalEffectsConfig({
      ...defaults,
      effects: { ...defaults.effects, snow: { ...defaults.effects.snow, density: 500 } },
    });
  } catch {
    threw = true;
  }
  assert(threw, 'config: out-of-range density should be rejected');

  const normalized = mod.normalizeSeasonalEffectsConfig({
    master_enabled: true,
    active_effect: 'rain',
    effects: { rain: { enabled: true, density: 999, speed: 0, size: 99, opacity: 1 } },
  });
  assert(normalized.effects.rain.density === 80, 'normalize: density should clamp to 80');
  assert(normalized.effects.rain.speed === 1, 'normalize: speed should clamp to 1');
  assert(normalized.effects.rain.size === 6, 'normalize: size should clamp to 6');
  assert(normalized.effects.rain.opacity === 20, 'normalize: opacity should clamp to 20');
}

if (failures.length > 0) {
  console.error('❌ Seasonal effects verification failed:');
  for (const failure of failures) console.error(`   • ${failure}`);
  process.exit(1);
}

console.log(`✅ Seasonal effects verified: ${mod.SEASONAL_EFFECT_LIST.length} effects draw, auto-lite adapts, schedule + validation correct.`);
