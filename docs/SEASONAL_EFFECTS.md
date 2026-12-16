# Seasonal & Event Effects

One shared particle engine behind 19 seasonal/event effects, controlled from
**Customizer → Seasonal Effects** (Admin → Customizer → Page: Seasonal Effects).

## Architecture (file map)

| Concern | File |
|---|---|
| Effect ids + stored shape | `lib/effects/types.ts` |
| Effect registry (names, defaults, sprites, motion) | `lib/effects/registry.ts` |
| Pre-rendered sprites | `lib/effects/sprites.ts` |
| Canvas engine (single rAF loop, auto-lite) | `lib/effects/engine.ts` |
| Defaults / normalisation / strict validation | `lib/effects/config.ts` |
| Pure config transitions (select / reset / master) | `lib/effects/configActions.ts` |
| Schedule window + status labels | `lib/effects/schedule.ts` |
| Live-effect resolution + admin status | `lib/effects/status.ts` |
| Storefront overlay (lazy engine) | `components/store/effects/SeasonalEffectsLayer.tsx` |
| Canvas host + engine lifecycle | `components/store/effects/SeasonalEffectCanvas.tsx` |
| Overlay CSS | `components/store/effects/seasonal-effects.css` |
| Admin panel / picker / stage preview | `components/admin/customizer/effects/*` |
| Shared schedule editor | `components/admin/shared/ScheduleRangeFields.tsx` |

Adding a new effect = one entry in `SEASONAL_EFFECT_IDS` + one sprite kind.
Nothing else.

## Storage

Single JSONB column `store_settings.seasonal_effects`:

```json
{
  "master_enabled": false,
  "auto_lite": true,
  "active_effect": "snow",
  "effects": {
    "snow": {
      "enabled": false,
      "density": 35,
      "speed": 3,
      "size": 3,
      "opacity": 100,
      "start_at": null,
      "end_at": null
    }
  }
}
```

* Exactly one effect is active at a time (`active_effect`).
* Each effect remembers its own controls and schedule.
* Schedule values are ISO-8601 UTC; the admin edits them in browser-local time
  through native `datetime-local` inputs (same convention as the flash sale).
* Server validation (`validateSeasonalEffectsConfig`) rejects out-of-range
  values and `end <= start`; the client validates the same rules before save.

## Rendering rules

* Visible only when: master on + effect enabled + inside schedule (if set).
* Nothing renders (and the engine is never imported) when off.
* Auto-lite: FPS sampled every 30 frames; below 48 FPS density drops 20% per
  block down to 35%, above 57 FPS it recovers 5% per block.
* Pauses on tab hidden / canvas off-screen; respects `prefers-reduced-motion`.
* **Low-end Android guard:** `lib/device/capability.ts` (`isLowPowerDevice`) skips
  effects entirely on `saveData`, reduced motion, `deviceMemory <= 2` GB or
  `hardwareConcurrency <= 2`; canvas dynamic import/init/destroy are try/catch
  guarded with cleanup so effects can never crash the page (RULE C20).
* Skipped on checkout: `/checkout` and the real form at `/cart?step=checkout`
  (the checkout page redirects there) — no overlay, engine never imported.
* Canvas is fixed, `pointer-events: none`, `z-index: 50` — under header (100),
  drawers (999) and modals (1000).
* Sizing: the engine measures the real viewport **before** creating any
  particle and defers the pool while the size is 0. The initial pool is
  stratified across the full width and pre-rolled one screen, so falling
  effects cover the whole viewport from the first frame (rising effects are
  mirrored from the bottom). Respawns, density changes and the initial fill all
  go through one `spawn()`; resize/zoom/orientation rescale existing particles
  proportionally instead of re-clumping, and the canvas re-measures after
  hydration, route changes, bfcache restore and hidden-tab return.

## Caching

Saving goes through the normal customizer save (`updateSettings` →
`revalidateSettings`, tag `settings` + edge purge), so the storefront reflects
changes immediately.

## Migration

`supabase/migrations/20261212000000_add_seasonal_effects.sql` adds the column
and recreates `store_settings_public`. No legacy snow setting existed in this
codebase, so there is nothing to migrate: the new defaults keep every store
unchanged (master off).
