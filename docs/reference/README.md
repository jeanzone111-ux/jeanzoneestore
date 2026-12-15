# Reference inputs (never shipped)

These files are **source material**, not application assets. Nothing imports them
and nothing under `/public` serves them, so they add zero bytes to the storefront
and cannot affect the build or SEO.

| File | What it is | Where the live version lives |
|---|---|---|
| `pk-cities-source.txt` | Raw courier-serviceable town/village list (901 lines). Part 2 of the canonical city list was generated from it. | `lib/data/pk-cities.ts` (`PK_CITIES` — the runtime SSOT used by checkout `CitySelect`, admin manual-order city field, PostEx manifest, shipping zones) |
| `seasonal-event-effects-v3.prototype.html` | Standalone design prototype for the seasonal particle effects (canvas engine, per-effect controls). | `components/common/seasonal/*` + `store_settings.seasonal_effects` (RULE/guide: `docs/SEASONAL_EFFECTS.md`) |

Rules for this folder:

1. **Reference only** — never wire a page/component to read these files at runtime.
   If a value is needed in the app, it belongs in `lib/**` or the database.
2. **No secrets, no PII** — city names and effect prototypes only.
3. Editing a prototype here does not change the storefront; port the change into
   the real implementation instead.
