# 05 — Database Rules (Supabase)

## General
- Schema change se pehle migration file + RLS policy check/update.
- Naming: `snake_case`, follow existing pattern.
- Kabhi bhi production pe destructive query (`DROP`/`DELETE without WHERE`) auto-run nahi.
- Realtime-sensitive tables (POS inventory/orders) → race-safe RPC use karo.
- Major schema change se pehle backup/rollback plan banao.
- Always use `supabaseAdmin` (service role key) for admin/storefront queries — bypasses RLS, avoids nested-join RLS failures. Import: `@/lib/supabase/admin`.
- Avoid nested joins that fail on RLS: batch-fetch related data (products → collect IDs → batch fetch → merge in memory) instead of joining in the main query.

## Core Tables (Source of Truth)
```
products          → core product data
product_variants  → color/size/material combinations with price+stock
product_images    → multiple images per product
categories        → product categories
store_settings    → WhatsApp number, store name, logo, currency
orders            → WhatsApp orders tracking (optional)
reviews           → getGlobalReviews() → {reviews:[], total:0} on error (graceful degradation);
                     getTopReviews(3) for homepage, getGlobalReviews() for /reviews page
```

## Cache tags for revalidation (use with `unstable_cache`)
`products` · `categories` · `reviews` · `social_proof` · `settings`

## RULE D1 — Variant stock is mandatory
Every product with variants MUST track stock per variant in `product_variants.stock`.
`products.stock` = sum of all variant stocks (or direct stock if no variants).

## RULE D2 — Image storage (Mode A R2 vs Mode B Supabase)
- **Mode A (S5 Cloudflare Workers Paid Plan — Modern/Primary)**: Supabase is DB & Auth ONLY. Supabase Storage is 0% (strictly BANNED). All image URLs point to Cloudflare R2 on `https://img.<domain>/...` with zero egress cost.
- **Mode B (Legacy Vercel Free Mode)**: Images stored in Supabase Storage bucket `product-images`. Public URL stored in `product_images.url`.
- Under NO circumstance may base64 be stored in DB. (Full storage rules: [11-storage-images.md](11-storage-images.md).)

## RULE D3 — Settings singleton
`store_settings` always has exactly ONE row. ID: `00000000-0000-4000-8000-000000000001`. Never create a second row.

## RULE D4 — Soft delete
Never hard-delete products. Use `products.active = false`. Admin can restore. Customer catalog never shows `active = false` products.

## RULE D5 — Schema change log
Every DB change MUST be logged in `docs/SCHEMA_CHANGE_LOG.md` with date, files changed, what changed.

## RULE D6 — Fully self-contained master schema & setup guide (STRICT)
Whenever any feature is added/changed/removed:
1. `supabase/schema/SUPER_MASTER_SCHEMA.sql` — MUST be updated immediately alongside the code.
2. `docs/NEW_PROJECT_SETUP_GUIDE.md` — MUST also stay current.
The repo must always remain 100% ready to clone and deploy — pasting the schema into Supabase SQL Editor must instantly set up the whole DB with zero manual configuration. The schema must handle automatically:
- All tables, constraints, foreign keys, indexes.
- RLS enabled on all tables + all client/admin policies.
- Supabase Storage bucket (`product-images`) + public read/write policies.
- Supabase Realtime publications (`supabase_realtime`) for required tables (`orders`, `abandoned_carts`, etc.)
- All trigger functions, sequences, triggers (rating synchronizer, order auto-increment, abandoned-cart order linking, etc.)
Never ask the user to manually configure tables/policies/buckets/realtime in the dashboard.

**Verify after every migration**: `node scripts/check-master-schema.mjs` — MUST pass with 0 issues. If a migration exists that isn't reflected in the master schema, fix the master schema immediately before proceeding.

## RULE D6b — Schema & code must be 100% universal (STRICT)
`SUPER_MASTER_SCHEMA.sql` is shared across ALL store clones (TotVogue, Zaynahs, MiniMahal, LittleMister, future clones).
- NEVER hardcode in `.ts`/`.tsx`/`.sql`/`.mjs`/`.js`: brand names, domains, store-specific URLs/phone/WhatsApp numbers/addresses.
- Seed data uses generic placeholders: `'Your Store Name'`, `'https://domain.com'`, `'Your Store'`.
- Dynamic values come from `store_settings` → `settings.storeName`, `settings.storeUrl`, `settings.whatsappNumber`.
- URL-replacement logic in triggers/functions matches only generic template patterns (`https://domain.com`, `http://localhost`) — never a specific live domain.
- Verify before any commit:
  ```bash
  rg "totvogue|zaynahs\.pk|minimahal|littlemister" --glob '*.ts' --glob '*.tsx' --glob '*.sql' --glob '*.mjs'
  # must return 0 matches in source files
  ```

## RULE D7 — Supabase API-only operations (STRICT)
Every Supabase operation — schema migration, SQL query, auth config, user management, storage buckets, RLS policies, webhooks, edge functions, secrets, network rules, SSL, custom domains, branches, data CRUD — goes ONLY through the Management API or Service API.
- ❌ BANNED: Prisma, Prisma Migrate, direct Postgres connection strings, `psql`, Supabase CLI `link`, Supabase CLI `db push`, any SQL client using a DB password.
- ✅ ALLOWED: `curl` with an `sbp_` token (Management API) or `service_role` key (Service API). Full reference: `docs/SUPABASE_API_GUIDE.md`.
- Before implementing any DB change, check `docs/SUPABASE_API_GUIDE.md` first — every operation has a curl example there; update the guide if one is missing.
- Migrations: create files in `supabase/migrations/`, apply via `POST /v1/projects/{ref}/database/migrations` (Management API). Never `supabase db push` or `psql`.
- RLS & Storage policies: via Management API `database/query` endpoint (SQL). Never via Dashboard or psql.
- Auth users: `POST /auth/v1/admin/users` (Service API). Never Dashboard or direct SQL.
- Storage buckets: `POST /storage/v1/bucket` (Service API). Never Dashboard.
- Full API-usage examples (token verify, cache purge, trigger creation, env var updates): [21-cloudflare-supabase-api-usage.md](21-cloudflare-supabase-api-usage.md).

## RULE D8 — Universal revalidate secret (STRICT)
`REVALIDATE_SECRET` MUST always be exactly:
```
zaynahs_secret_cache_revalidate_2026
```
across ALL clones/instances. Never generate/use a random secret for this value.
Must be hardcoded in `.env.local`, Vercel env vars, `NEW_PROJECT_SETUP_GUIDE.md`, and Supabase triggers. Testing/manual curl in `STORE_TESTING_GUIDE.md` must strictly use this secret.
**Vercel API sync**: agent MUST always keep this secret synced across all connected Vercel projects via `PATCH /v9/projects/{id}/env/{env_id}`. Never leave a mismatched secret on Vercel.

## RULE D9 — Multi-project Cloudflare webhook verification (STRICT)
Each cloned project relies on a Cloudflare API Token for the `/api/revalidate` cache-purge webhook.
- Token must be a valid **Cloudflare API Token** (`cfut_...`) with Cache Purge permission — NEVER a Global API Key (`cfk_...` or 37-char hex).
- Run `node scripts/test-cf-tokens.mjs` whenever configuring env files or when the user reports webhook/cache issues. It scans `.env.local` + `env-backups/*.env.local`, extracts every `CLOUDFLARE_API_TOKEN`, and verifies against `https://api.cloudflare.com/client/v4/user/tokens/verify`.
- If a token is INVALID/EXPIRED → immediately tell the user which project's token failed and instruct them to generate a new **API Token** (not a Global API Key).

## RULE D10 — (reserved — not present in source; skip)

## RULE D11 — No duplicate foreign key constraints (STRICT)
- Never create duplicate FK constraints on the same table pair (e.g. `fk_products_size_guide` vs `products_size_guide_id_fkey`).
- Duplicates cause `PGRST201: Could not embed because more than one relationship was found`, breaking API responses and hiding all products (`0 products found`).
- Always check existing FK names before creating a constraint; drop legacy ones with `ALTER TABLE <table> DROP CONSTRAINT IF EXISTS <legacy_name>;`.
- Storefront service queries (`staticSupabase` in `lib/services/products.ts`, `categories.ts`, `sections.ts`, etc.) MUST use `SUPABASE_SERVICE_ROLE_KEY` with fallback to `NEXT_PUBLIC_SUPABASE_ANON_KEY` to avoid RLS/schema-caching bugs.

## RULE D12 — Instant price/sale update system (MANDATORY — see also [00-prime-directives.md](00-prime-directives.md) and [08-caching-isr-ssr.md](08-caching-isr-ssr.md) RULE C5)
Flash Sale discounts apply directly to `product.price`, preserving `comparePrice`. `/api/products/list` uses `no-store, no-cache, must-revalidate`. Every deploy must run `node scripts/post-deploy-fix.mjs` via the synchronous bash chain from [00-prime-directives.md](00-prime-directives.md).

## RULE D13 — `snake_case` ONLY, camelCase 100% BANNED (STRICT — zero tolerance)
> **camelCase kabhi allowed nahi.** Har naya/purana identifier jo DB row / API payload / frontend row-state / sync / JSONB key represent karta hai — sirf `snake_case`. Koi camelCase↔snake conversion/mapping layer, koi camelCase alias, koi "temporary" camel field — **banned**. Naya code jo camelCase DB-shaped key introduce kare = PR reject. Migration ke waqt JSONB blobs (orders.items, status_logs, theme_config, variant_presets.values) ke andar ke keys bhi snake_case me convert honge (data-migration ke saath), camel legacy sirf ek one-time read-normalizer se accept hoga jab tak backfill complete na ho — uske baad normalizer bhi hatega.

Ek hi naming convention — **`snake_case`** — poore data flow me: DB columns → RPC params → API request/response payloads → frontend state jo directly DB rows represent karta hai → sync/queue payloads. Beech me **koi camelCase↔snake_case conversion/mapping layer allowed nahi** (data integrity + leakage risk).
- DB me sab columns `snake_case` (already enforced — line 5).
- API routes DB rows ko as-is (`snake_case`) return/accept karein — response me rename mat karo.
- Frontend jo row-shaped data hold karta hai wo bhi `snake_case` keys rakhe (`product.is_active`, `variant.stock`, `order.created_at`).
- Naya code camelCase alias introduce na kare. `lib/types.ts` interfaces DB columns se 1:1 `snake_case` match karein.
- **Current status (cutover done 2026-09-26):** `Product`, `ProductImage`, `ProductVariant`, `ProductModifier`, `Badge`, `SizeGuide`, `Category`, `Collection`, `ProductCategoryRelation`, `Order` (columns), `ShippingMethod`, `PaymentMethod`, `Coupon`, `Review`, `SocialProof`, `EmailTemplate`, `VariantPreset`, `CartItem`, `StatusLogItem`, `StoreSettings` (+ all 128 camel fields), `ThemeConfig` (top-level) — **sab `snake_case`**. Mappers ab near-identity (no camel conversion).
- **Baaki sirf self-contained JSONB design-token/section-config blobs** (nested `theme_config.colors.textPrimary` design tokens + `homepage_sections.settings` customizer-section keys) camelCase hain — ye DB column-naming nahi, self-contained data payloads hain jinke writer+reader dono consistent hain. Inhe convert karne se koi schema-consistency benefit nahi + high theme-break risk, isliye documented exception.
- **Deliberate exceptions (DO NOT "fix" without a DB data migration):**
  - **`CartItem` / `StatusLogItem`** camelCase RAHENGE — ye `orders.items` / `orders.status_logs` **JSONB** columns ke andar store hote hain; existing orders me keys camelCase hain. Inhe snake karne se purane orders ka data toot jaayega jab tak ek JSONB data-migration na ho.
  - **`StoreSettings`** + uske JSONB blobs (`theme_config` keys jaise `textPrimary`, `ai_persona_config`) camelCase hain — inka apna mapper hai; JSONB keys DB me camelCase stored hain.
  - Meta-sync API (`/api/meta-sync/bulk`) aur product export/import bundle apna camelCase wire-shape rakhte hain (self-contained, consumer bhi wahi shape padhta hai).
- **Rename karna ho to fool-proof tarika:** `scripts/snake-case-codemod.mjs` (ts-morph, symbol-based rename — same-naam fields doosre types par nahi chhuta). Manual global find-replace mat karo.
- **Verify before commit:**
  ```bash
  npx tsc --noEmit    # green = types consistent
  rg "\b[a-z]+[A-Z][a-zA-Z]*\s*:" --glob 'lib/types/product.ts' --glob 'lib/types/category.ts'   # camelCase key = red flag
  ```

## RULE D14 — UUID primary keys on every table (STRICT)
Har domain table (products, product_variants, product_images, categories, orders, customers, store_settings, AI/settings config, media, etc.) ka primary key **UUID** ho — serial/int/`bigint identity` ya mixed scheme banned.
- Default: `id uuid primary key default gen_random_uuid()`.
- Human-facing sequence (jaise order number) alag column ho (`order_number bigint`), PK nahi.
- Deviate karti koi table mile → proper **numbered migration** se fix karo (`supabase/migrations/`), Dashboard manual edit se kabhi nahi (RULE D7), + `SUPER_MASTER_SCHEMA.sql` update (RULE D6).

## RULE D15 — Atomic writes: fully succeed or fully fail (STRICT)
Koi bhi user action jo **2+ tables** likhta hai, ya **write + file upload** karta hai (e.g. product + variants + images ek saath), wo **ek atomic operation** ke roop me commit ho. Koi part fail → **kuch bhi save nahi** (no half-created product, no variants-saved-but-images-failed, no partial sync state).
- Preferred: ek **Postgres function (RPC)** jo saara multi-table write ek transaction me kare; API route sirf us RPC ko call kare.
- Alternative (jahan file upload involved ho): API route staged writes kare + kisi bhi step fail par explicit **rollback/compensation** (uploaded file delete, inserted rows delete).
- Sequential unguarded writes (loop me 6 alag `update`) banned — ya bundled RPC, ya transaction.
- Har touched write-path OP3 + RULE V1 proof-of-fix se guzre.

### Why (real POS-style failure this prevents)
Ek sale/checkout ya multi-step action me kai cheezein ek saath honi hain: order/sale record, inventory minus, payment record, (POS me) bill print + device sync. Agar bundle atomic na ho aur beech me koi step fail ho jaye — e.g. **bill print nahi hua / sync fail ho gaya** — to aisa NAHI hona chahiye ke **sale record ho gaya + inventory minus ho gayi + paisa receive nahi hua** (ya ulta). Ya to **poora bundle commit** ho, ya **poora rollback** — koi partial state (orphan stock decrement, half-synced record, ghost order) kabhi na bane. Yehi D15 ka maqsad hai: "sync ho to poora, warna kuch nahi."

## RULE D16 — Every new file / domain / module / tab must be born compliant (STRICT)
Jab bhi aage koi **nayi table, column, domain, module, ya admin tab** add ho, wo pehle din se in rules pe ho — baad me "fix" karne ka concept nahi:
- **UUID primary key** (`gen_random_uuid()`), **snake_case** har column/table (no camelCase, no conversion layer), aur **RLS enabled + explicit policy** (public read sirf jahan storefront ko chahiye; secrets/PII service-role only).
- Multi-table/file writes D15 bundle (sync-or-fail) se guzrein.
- Client-facing code kabhi secret column map/return na kare (server-only via `server-secrets.ts` / `getAISettings`; storefront `store_settings_public` view se padhe).
- `SUPER_MASTER_SCHEMA.sql` + `lib/types.ts` usi task me update hon (agar object exist nahi karta to master schema me add ho — complete/based).
- Result: no error, no leakage, no patches — har naya module clone-ready + audit-clean by construction.

## Types synchronization (STRICT)
`lib/types.ts` is the absolute source of truth for frontend TypeScript interfaces — just as `SUPER_MASTER_SCHEMA.sql` is for the DB. Whenever a feature is added, a DB column changes, or a frontend data model updates, `lib/types.ts` MUST be updated immediately. No feature merges with `any` types. If a feature/column is removed, its type definitions must also be removed (no stale code).

## RULE D17 — Clean, URL-safe product slugs (STRICT — two-layer guarantee)
Product slug kabhi bhi spaces, UPPERCASE, pipes `|`, ya kisi non-URL-safe char ke saath store NA ho (ye ugly/broken product URLs `%20`, capitals banata hai aur 404/500 confusion deta hai).
- **SSOT slugify:** sirf `lib/utils/slugify.ts` canonical slug banata hai (lowercase, `&`→`and`, non-alnum→`-`, trim `-`). Koi inline alternate slug logic likhna banned — hamesha `slugify()` import karo.
- **Layer 1 — app write boundary:** har product write path (`lib/services/products/actions.ts`, `mutations.ts`, `updateProductFields.ts`) slug ko store karne se pehle `slugify()` se guzaare; empty hone par `name` se derive kare.
- **Layer 2 — DB trigger (final safety net):** `products` table pe `BEFORE INSERT OR UPDATE OF slug, name` trigger `products_normalize_slug_trigger()` + `normalize_slug(text)` function slug ko normalize karta hai — chahe writer app ho, CSV import, AI rename, script, ya direct SQL. Ye `SUPER_MASTER_SCHEMA.sql` me hai (har clone ko milta hai) + migration `20260929120000_product_slug_normalization.sql` (existing dirty slugs ek-baar clean karta hai, idempotent).
- **Duplicate uniqueness:** duplicate product ka slug `slugify(base) + '-copy-' + Date.now()` (app/admin/products/new/page.tsx) — clean + unique.
- Same approach categories/collections slugs ke liye bhi apply karo agar wahan dirty-slug risk mile.

## RULE D18 — Auxiliary trigger exception isolation & SECURITY DEFINER (STRICT — checkout resilience)
Jab bhi core business tables (`orders`, `order_items`, `customers`, `payments`) pe koi database trigger lage jo kisi secondary/auxiliary table (`abandoned_carts`, `traffic_analytics`, `marketing_logs`, `notifications`) ko update ya insert karta ho:
1. **MANDATORY `SECURITY DEFINER`:** Trigger function ko hamesha `SECURITY DEFINER SET search_path = public` ke sath define karo taake guest/anon callers ke paas RLS permissions ki kami se trigger fail na ho.
2. **MANDATORY EXCEPTION ISOLATION (`BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING ...; END;`):** Secondary table ka failure **KABHI BHI** customer ke real money purchase order ko rollback NAHI kar sakta. Har secondary operation ko `BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING ...; END;` block me wrap karo taake warning log ho jaye magar order table ka transaction safely commit ho.
3. **Core transactions never fail on side effects:** Core checkout/payment hamesha kamyab hona chahiye chahe auxiliary table delete ho, corrupt ho, ya permission-restricted ho.

## RULE SYNC1 — Setup system har action pe sync rahe (STRICT — Definition of Done)
Jab bhi migration create ho, feature add/remove ho, ya env/trigger change ho — **setup files usi task me update** hon. "Baad me" ka concept nahi. Ye enforce hota hai: `npm run check:setup` har `build` se pehle (`prebuild`) + optional git `pre-commit` hook (`npm run setup:hooks`) se chalta hai aur drift pe **commit/build block** kar deta hai.

**Definition of Done — kaunsa change → kya update karna hai:**
| Change | Zaroori update |
|--------|----------------|
| Nayi `supabase/migrations/*.sql` | Wahi change `SUPER_MASTER_SCHEMA.sql` me bhi reflect (RULE D6). `npm run check:schema` green hona chahiye. |
| Nayi table jisko storefront cache revalidation chahiye | `revalidate-*` trigger **dono** jagah: master schema + `scripts/setup-triggers.mjs` ki `TRIGGERS` list. (Cross-check `check:setup` karta hai.) |
| Naya **required** env var (app chalne ke liye zaroori) | `.env.example` me add + agar clone ko chahiye to `scripts/clone-setup.mjs` ki `REQUIRED` list. (`vercel-setup.mjs` env file se saari keys khud push karta hai — usme manual add nahi.) |
| `lib/types.ts` ya DB column | Types + master schema dono (Types synchronization section). |
| Feature **remove** | Migration (drop/cleanup) + master schema se nikaalo + stale types/triggers/env-docs bhi hatao. |

**Guard commands:** `npm run check:setup` (sab sync-checks), `npm run check:schema` (sirf migrations↔master). CI/agent: in dono me se koi red = kaam adhoora. `clone-setup.mjs` fresh clone par master schema hi apply karta hai, isliye master ka 100% complete + in-sync hona hi "1-time 100% clone" ki guarantee hai.

**One-Command Clone Parity (Universal Guarantee):**
- Har nayi UI capability, settings option, modal enhancement, ya unit customization (e.g. Size Charts with unit selection, pixel integrations, mobile alignment) **hamesha dynamic & multi-brand compliant** honi chahiye.
- Koi bhi feature kisi ek store ke liye hardcode NA ho; brand logo, name, tagline, aur units dynamic context (`getSettings`, `getDomainBrand`) se aayein.
- Jab bhi naya clone `npm run clone:setup -- --store=<store> --deploy --yes` se bane, usko tamam latest features, table alignments, custom measurement units, aur bugfixes **day-1 out-of-the-box (0 manual effort)** milenge.
## RULE SYNC2 — Har fix ke saath clone + guides + schema + UI/UX docs always update (STRICT — zero exceptions)

> **Ye rule ek permanent architectural law hai.** Jab bhi koi fix, feature, refactor, migration, ya UI/UX change ho — **usi same task me** neeche listed saari files update honi chahiye. "Baad mein update karoonga" = task incomplete = rule violation.

### Every fix must update ALL of the following that are affected:

| Affected area | What to update — in the same task |
|---|---|
| **DB/Schema fix** | `supabase/migrations/YYYYMMDDHHMMSS_<name>.sql` (new migration) + `supabase/schema/SUPER_MASTER_SCHEMA.sql` (RULE D6) + `docs/SCHEMA_CHANGE_LOG.md` (RULE D5) |
| **Clone setup** | `scripts/clone-setup.mjs` (if new env/trigger/table needed) + `docs/NEW_PROJECT_SETUP_GUIDE.md` + `docs/CLONE_SETUP_INTAKE.md` (if new required credentials) |
| **Clone scripts** | `scripts/setup-triggers.mjs`, `scripts/init-db.mjs`, `scripts/check-setup-sync.mjs` — update any list/table/constant that references the changed feature |
| **UI/UX guides** | `docs/UI_RULES.md` (new pattern, scroll rule, interaction rule) + `docs/agent-rules/14-design-system.md` (new DS rule) + `docs/UI_PERFORMANCE_GUIDE.md` (perf note if relevant) |
| **Agent rules** | If the fix establishes a permanent coding pattern → add a rule to the matching atomic `docs/agent-rules/NN-*.md` file (RULE IDX1 in `AGENTS.md`) |
| **Types** | `lib/types/` — add/update interface if DB column or data shape changed (Types synchronization in this file) |
| **Env docs** | `.env.example` — if new env var introduced |
| **Lessons learned** | `docs/LESSONS_LEARNED.md` — if a real bug was found and fixed (so it's never repeated) |

### Verification checklist (run before closing any task):
```bash
npm run check:setup    # migrations ↔ master schema ↔ triggers in sync → must be green
npx tsc --noEmit       # zero TypeScript errors
```

### Why this rule exists (root cause of repeat failures):
Without this rule, agents fix code but leave clone scripts, guides, and schema out of date. The next clone fails silently. A new developer/agent reads stale docs and re-introduces the same bug. UI patterns are lost. This rule closes that loop permanently: **one fix = one complete update across every layer.**

### Cross-references:
- RULE SYNC1 (above) — setup-sync enforcement via `check:setup`
- RULE D5 — schema change log mandatory
- RULE D6 — master schema always in sync
- RULE IDX1 (`AGENTS.md`) — where to add new agent rules
- RULE OP3 (`01-core-operating-principles.md`) — fool-proof: verify before "done"



---

## RULE SYNC3 — Fresh-clone schema parity gate (STRICT — no clone may ship a half-schema)

> Root cause (2026-11-18, JeanZon clone): a column used by `updateSettings()` (`store_settings.footer_content_width`) existed in a migration but was missing from `SUPER_MASTER_SCHEMA.sql`. `check-master-schema.mjs` passed because it only asked *"does this word appear anywhere in the file?"* — it never checked that the column lived inside the owning table. Fresh clone → DB lacked the column → customizer save 500 (PGRST204).

### Non-negotiables

1. **Parity = column inside the owning table.** `scripts/check-master-schema.mjs` MUST verify every `ALTER TABLE <t> ADD COLUMN <c>` by parsing:
   - each `ALTER TABLE ...;` **body** (so comma-chained multi-column ALTERs are all checked), and
   - that `<c>` exists **inside that table's `CREATE TABLE` block** (paren/quote-aware) or via an explicit `ALTER TABLE <t> ADD COLUMN <c>` in the master file.
   A bare `schema.includes(colName)` check is BANNED — it is exactly the blind spot that shipped the bug.
2. **Ordering is part of correctness.** Extensions (`pg_trgm`) must be created before any index that uses them; indexes/triggers must come after their table's `CREATE TABLE`. Order already-fixed sections — don't "tidy" them back.
3. **Fresh-clone proof is mandatory** before claiming a schema works: run `npm run clone:setup -- --store=<store> --only=db --yes` against an **empty** project (or a scratch project) — not just `check:schema` on an existing DB. Existing DBs have legacy tables/extensions that mask ordering bugs.
4. **Gate stays green:** `npm run check:schema` and `npm run check:setup` must pass before any deploy/clone is reported done (plus `npx tsc --noEmit`).

### Verification checklist
```bash
npm run check:schema    # migrations ↔ master schema, per-table column parity
npm run check:setup     # schema + revalidate triggers + clone env docs
npx tsc --noEmit
```

### Cross-references
- RULE D5 (`SCHEMA_CHANGE_LOG.md`), RULE D6 (master schema always in sync)
- RULE SYNC1 / SYNC2 (setup-sync + full doc update)
- `scripts/check-master-schema.mjs`, `supabase/schema/SUPER_MASTER_SCHEMA.sql`

---

## RULE SYNC4 — Live-DB drift gate (`npm run db:verify`) — STRICT

> Root cause (2026-12-15, jeanzone + totvogue/zaynahs): `check:setup` / `check:schema` only compare **files** (migrations ↔ master schema). They cannot see a live database that never ran a migration. Real drift found by hand: jeanzone was missing the whole dual-email migration (`email_campaigns`, `email_campaign_recipients`, `store_settings.email_provider/resend_*`) **and** `abandoned_carts.notes`; totvogue and zaynahs were missing `normalize_slug()` + `trg_products_normalize_slug`, so dirty product slugs could still reach the table.

### Non-negotiables

1. **File-sync ≠ DB-sync.** "Migration exists and master schema has it" never proves a store's database has it. Every deploy/clone claim needs a live check.
2. **`npm run db:verify` must be green** (`scripts/verify-db-schema.mjs`) — it parses `supabase/migrations/*.sql` (tables, `ADD COLUMN`, functions, triggers; `_REVIEW_` files skipped) and checks all stores in `env-backups/*.env.local` via the Supabase Management API.
3. **Fix with `npm run db:sync`**, which re-applies only the *owning* migration for each gap (all such migrations are additive + idempotent). Never hand-write a one-off `ALTER` outside a migration file.
4. **Parsing must be statement-based and comment-stripped.** Per-line scanning leaks `ALTER TABLE` context across statements and turns comments into phantom objects (`store_settings.to`); the gate would then be ignored as noise.
5. **Existing live extras are not drift.** Columns/tables that exist on some DBs but appear in no migration/master schema (e.g. `products.active`, `orders.financials`, `_settings_audit`, `verticals*`) are legacy leftovers — leave them until an explicit cleanup migration is reviewed.
6. **A store where the DB drifted must be verified by behaviour**, not just by the gate: save a customizer layout, open an abandoned cart, load `/product/<slug>` after a rename.

### Verification checklist
```bash
npm run db:verify        # 5 stores × ~560 required objects, exit 1 on drift
npm run check:setup && npm run check:schema
npx tsc --noEmit
```

### Cross-references
- RULE SYNC1 / SYNC3 (file-side sync + fresh-clone parity), RULE D6
- `scripts/verify-db-schema.mjs`, `scripts/apply-migration-all-stores.mjs`

---

## RULE D19 — Public data lock (PII / secrets / admin predicate) — STRICT

Full rules: [32-security-public-data-lock.md](32-security-public-data-lock.md).

Non-negotiables for every migration that touches a table:

- `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL FROM anon, authenticated` on every new table.
- PII tables (`orders`, `order_items`, `order_addresses`, `customers`, `abandoned_carts`,
  `contact_messages`, `page_views`, `email_subscribers`, `whatsapp_subscribers`) never get an
  `anon` SELECT policy — serve them via `supabaseAdmin` server code, a masked view, or an RPC.
- Admin = `public.is_admin()` only (`app_metadata.role='admin'` OR `admin_users` email).
  `auth.role() = 'authenticated'` in a policy is **banned** (self-signup = DB admin).
- A column-level `REVOKE SELECT (col)` is a no-op while a table-level `GRANT SELECT` exists:
  revoke the table grant first, then re-grant the safe columns.
- Verify before closing a task: `npm run security:lock` (apply, idempotent) then
  `npm run security:verify`, and `npm run check:setup` must stay green.

---

## RULE D20 — Supabase Scope on Workers Paid ($5): Database & Auth ONLY (0% Supabase Storage)
When a store operates on the Cloudflare Workers ($5 Paid) Zero-Vercel Architecture:
1. **Supabase Scope (Strict)**: Supabase is strictly dedicated to **PostgreSQL Database + Auth ONLY**.
2. **0% Supabase Storage Mandate**: **NEVER use Supabase Storage** for images, videos, banners, or reviews on the S5 plan. Any new uploads, media registration, or product listings MUST bypass Supabase Storage and upload directly to Cloudflare R2 (`img.<domain>`).
3. **0% Vercel Compute**: Vercel is completely disconnected and eliminated from the deployment pipeline.
4. **Direct Edge Webhooks**: All Supabase database triggers/webhooks ping the Cloudflare Worker directly (`https://<domain>/api/revalidate`) with zero middleman.
5. **Universal Domain Mandate**: Webhook targets and docs must never hardcode specific domain names — use `<domain>` / `<domain>.pk` and `img.<domain>` universally.
6. **Dual Architecture Compatibility**: If the user explicitly asks for Legacy Vercel mode, Supabase Storage bucket `product-images` is permitted. Otherwise, S5 Workers standard applies strictly.

---

## RULE D21 — Universal Atomic Bulk Operations Standard (Zero N-Query Loops, Zero Blocking SWR) — STRICT

Whenever implementing or modifying bulk actions across Admin (Products, Inventory, Categories, Orders, Media, Customers, Leads, Trash):
1. **Strict Prohibition on N-Query Client Loops (`Promise.all(ids.map(...))` BAN)**:
   - NEVER call individual single-record mutation actions in a client-side loop or `Promise.all` across multiple IDs.
   - 44 products in a loop = 44 separate HTTP calls, 44 database transactions, 44 separate cache purges, and 44 external sync calls. This chokes Postgres connection pools, triggers browser 6-connection limits, causes Cloudflare 524/504 timeouts, and leaves data partially mutated.
2. **Mandatory 1-Query Atomic Batch Mutation**:
   - Every bulk action MUST execute in ONE single atomic SQL statement via Supabase:
     ```typescript
     // Bulk Trash / Soft Delete
     await supabase.from('products').update({ deleted_at: new Date().toISOString() }).in('id', ids);
     // Bulk Restore
     await supabase.from('products').update({ deleted_at: null }).in('id', ids);
     // Bulk Hard Delete
     await supabase.from('products').delete().in('id', ids);
     // Bulk Toggle (Featured / Active)
     await supabase.from('products').update(fields).in('id', ids);
     ```
   - Takes 5–15ms in PostgreSQL regardless of whether 1, 44, or 500 items are touched. Zero DB load.
3. **Batch Edge Invalidation (Single Global Purge)**:
   - For bulk operations, NEVER execute individual per-product revalidation in a synchronous loop.
   - Synchronously refresh memory tags (`revalidateTagSafe('products')`, `revalidateTagSafe('categories')`, `revalidateTagSafe('homepage')`).
   - Trigger Cloudflare Edge CDN purge ONCE for the entire batch via `revalidateStorefrontEdge('products', 'homepage', 'categories')`.
4. **Zero Blocking External Network Calls (Google IndexNow / Meta / Webhooks)**:
   - External API calls (Google Indexing API, IndexNow, Meta catalog sync) MUST NEVER block the user's action or server action response.
   - Wrap all third-party syncs in non-blocking background handlers (`revalidateAfterResponse(...)` or detached promises with `.catch(() => {})`).
   - The user's UI must receive an instant `< 300ms` success response every single time.




## RULE DB-OPT — Need-based DB usage (shared POS + e-store, mandatory)
- Database usage MUST be need-based and optimized: **no unnecessary/extra queries, writes, polls, or full-table scans**.
- Batch/aggregate reads (single query with targeted columns/rows), no N+1 loops; reuse cached/server data; only touch rows/tables required by the task.
- Outbox/sync events must be debounced/deduped (one pending event per record/action burst, retry/backoff only on failure); never poll the cloud when local cache/data is sufficient.
- Applies to both POS Supabase and e-store Supabase/Postgres (shared sync system contract).

## RULE MASTER-CLONE1 — Master Schema & 1-Command Clone Always Up-to-Date (MANDATORY)
- Every new migration, column, table, RPC, trigger, RLS policy, Edge Function, or env var change MUST update `supabase/SUPER_MASTER_SCHEMA.sql`, `.env.example`, and the 1-command clone/setup scripts **in the exact same task** — never ship a migration without syncing the master schema and clone setup.
- Retire/remove obsolete or unused SQL objects from `SUPER_MASTER_SCHEMA.sql` when removed from live DB so a fresh 1-command clone boots 100% clean, secure, and identical to live production with zero manual SQL fixes.
- Run `npm run check:setup` after any schema/env/setup change to verify clone parity.
