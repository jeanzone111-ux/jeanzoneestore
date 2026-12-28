# 07 — Deployment Rules (Vercel / Cloudflare)

- Deploy se pehle local build 100% pass hona chahiye.
- Preview deploy pe test karo, phir production.
- Verify env vars are synced with the dashboard before deploy.
- On failure, fix root-cause from logs — no blind retry.
- Every production deploy needs a ready rollback plan.

## RULE BULK1 — Mandatory 1-Command Multi-Store Operations Engine
All multi-store pushes, deployments, cache syncs, purges, and verifications MUST be run via the unified bulk engine:
```bash
npm run stores:all
```
This runs the complete automated pipeline across all stores in `env-backups/*.env.local`:
1. `stores:push`: Pushes commit to all store remotes in parallel.
2. `stores:sync-envs`: Direct Vercel REST API syncs `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`, `NEXT_PUBLIC_SITE_URL`, etc. across all environments.
3. `stores:sync-cf`: Deploys standard Cloudflare cache rules (`no-cache-dynamic`, `static-assets`, `html-pages`, `supabase-images`) across all zones.
4. `stores:wait`: Polls Vercel deployment API in parallel until all builds reach `READY`.
5. `stores:purge`: Full edge purge + Next.js ISR revalidation across all stores.
6. `stores:verify`: Automated sweep verifying TTFB, Cloudflare cache HIT, 1.0s price freshness, and relational order checkout test.

Individual commands:
- `npm run stores:push`
- `npm run stores:sync-envs`
- `npm run stores:sync-cf`
- `npm run stores:wait`
- `npm run stores:purge`
- `npm run stores:verify`

Never run manual sequential multi-store steps or individual git pushes. Always use `stores:*`.

## RULE VERCEL-QUOTA — Zero Wasteful Deploys / Single Final Deploy Policy
⚠️ **Vercel Free Tier limits build time (~4–6 build hours per month per account). Repeated intermediate deploys burn the monthly quota and block the account.**
1. **Local-First Verification ALWAYS**:
   - Every feature, UI tweak, bug fix, or schema change MUST be verified locally first (`npm run prebuild`, local syntax & type verification).
   - Never push intermediate or exploratory trial-and-error commits.
2. **Batch All Changes Into ONE Final Deploy**:
   - Complete 100% of the requested task in local files first.
   - Do NOT push after every single file edit.
   - Only trigger `git push` / `npm run stores:all` as the **ONE SINGLE FINAL STEP** when everything is completely done.
3. **Save Build Minutes**:
   - If an operation is purely configuration or API-based (e.g. Supabase migrations, Cloudflare cache rules, DB triggers, Vercel env updates), perform it via API WITHOUT triggering a new Next.js production build.
   - Only code changes that alter Next.js bundles warrant a Vercel build.
4. **MANDATORY User Approval Before ANY Push (RULE GIT-STRICT-APPROVAL)**:
   - Under NO circumstances may the agent run `git push`, `npm run stores:push`, or trigger any Vercel deploy autonomously.
   - Pushes/deployments are ONLY permitted when the user explicitly commands it in the chat (e.g. "push karo", "deploy karo").

## RULE AUTO1 — Agent automation flow (clone/setup)
When the user provides these 7 values (project ref ID auto-extracted from URL):
1. Supabase URL (ref auto-extracted) + service role key
2. Cloudflare zone ID + API token (`cfut_...`)
3. Vercel API token (Settings → Tokens → Create)
4. GitHub personal access token (repo + contents write)
5. Domain name

The agent automatically:
- **Supabase API**: executes `SUPER_MASTER_SCHEMA.sql` (tables, policies, bucket), creates storage bucket, creates 5 webhooks (products, categories, homepage_sections, store_settings, reviews).
- **Cloudflare API**: sets `browser_cache_ttl = 0` (Respect origin — prevents client 4h disk caching), creates 4 Cache Rules (`no-cache-dynamic`, `static-assets`, `html-pages`, `supabase-images`), 3 Page Rules (cart/checkout/my-account → bypass), DNS records (A, CNAME, TXT — all proxied/orange-cloud).
- **GitHub + Vercel API**: `git init` + commit + push (via `GITHUB_TOKEN`); `npm i -g vercel` → `vercel --prod --token=$VERCEL_TOKEN`; sets Vercel env vars via API (from `.env.local`); `vercel domains add [domain]`; auto SSL enable.
- **Verify**: cache headers (HIT/MISS/BYPASS), webhook (`revalidated:true`), CF purge API, page rules active, browser_cache_ttl verified 0.

Full details: `docs/NEW_PROJECT_SETUP_GUIDE.md#agent-automation--full-setup-flow`.

## RULE DUAL-DEPLOY — S5 Workers Paid Plan vs Legacy Vercel Mode
- **Mode A (S5 Cloudflare Workers Paid Plan — Modern/Primary)**:
  - **Zero Vercel Traffic**: All storefront, static, SSR, ISR, and admin traffic routes through Cloudflare Workers.
  - **Setup Command**: `npm run clone:setup -- --store=<store> --skip-vercel --yes` (skips Vercel provisioning).
  - **Worker Deployment**:
    ```bash
    npx @opennextjs/cloudflare build
    npx wrangler deploy --config worker-config/<store>/wrangler.jsonc
    ```
  - **Media**: 100% Cloudflare R2 on `img.<domain>`, 0% Supabase Storage.
- **Mode B (Legacy Vercel Free Mode)**:
  - **Setup Command**: `npm run clone:setup -- --store=<store> --deploy --yes`
  - **Deployment**: Vercel Git integration or `vercel --prod`.
  - **Media**: Supabase Storage bucket `product-images`.

## RULE TOTVOGUE-CF-ALWAYS — TotVogue Always Deploys to Cloudflare (MANDATORY)
TotVogue (`totvogue.pk`) is permanently and strictly on **Mode A (Cloudflare Workers / Pages Paid Architecture)**:
- **Zero Primary Vercel Reliance**: TotVogue's live production edge runs 100% on Cloudflare Workers / Pages via OpenNext (`@opennextjs/cloudflare`) and Wrangler (`worker-config/totvogue/wrangler.jsonc`), serving `totvogue.pk/*`, `www.totvogue.pk/*`, and `admin.totvogue.pk/*`.
- **Mandatory Cloudflare Deployment**: Whenever changes are pushed or deployed for TotVogue, Cloudflare deployment MUST ALWAYS be run:
  ```bash
  npm run cf:deploy:totvogue
  # Or via bulk ops targeting totvogue:
  npm run deploy:workers -- --store=totvogue
  ```
- **Storage & Edge Caching**: 100% Cloudflare R2 on `img.totvogue.pk` with `totvogue-next-cache` and `totvogue-images`, 0% Supabase Storage. Durable Objects handle Next.js cache tags (`NEXT_CACHE_DO_QUEUE`, `NEXT_TAG_CACHE_DO_QUEUE`).
- **Rule for All Agents & Automation**: Never bypass Cloudflare deployment for TotVogue. In any deployment or rollout involving TotVogue, the Cloudflare build and Wrangler deploy step is required and non-negotiable.

---

## RULE CLONE1 — Mandatory Autonomous Clone Setup by Agent (STRICT)
⚠️ **Never ask the user to manually configure dashboards or run setup steps.**
Whenever the user asks to clone, fork, or set up a new store:
1. **Agent collects credentials only**: If not already present in `env-backups/<store>.env.local` or `.env.local`, request ONLY the required store credentials from the user:
   * Supabase URL & Service Role Key
   * Cloudflare Zone ID & API Purge Token (`cfut_...`)
   * Vercel Project Name & Token (or CLI login)
   * Domain name
2. **Agent executes 100% autonomously via CLI & APIs**:
   * **Stage 1 (Environment)**: Sets up `.env.local` and creates `env-backups/<store>.env.local` with separate credentials (RULE CRED1).
   * **Stage 2 (Database)**: Applies `supabase/schema/SUPER_MASTER_SCHEMA.sql` directly to the new Supabase project via Management API or script.
   * **Stage 3 (Cache Webhooks)**: Creates the 5 auto-purge triggers on Supabase pointing to `https://<domain>/api/revalidate` with `REVALIDATE_SECRET=zaynahs_secret_cache_revalidate_2026`.
   * **Stage 4 (Cloudflare Caching)**: Creates the 4 Cloudflare Cache Rules and DNS records via Cloudflare API (no manual dashboard work).
   * **Stage 5 (Vercel Sync)**: Pushes environment variables to Vercel and links domain.
   * **Stage 6 (Audit & Verify)**: Executes `node scripts/post-deploy-fix.mjs` to purge all caches and verify HTTP 200 and `{ revalidated: true }`.
3. **Report to user**: Once complete, provide a concise summary showing all 6 stages verified green (`OK ✅`).

---

## RULE CLONE2 — Setup must stay 100% agent-automated & error-free after EVERY feature change (STRICT)
The user does **zero** manual setup. A fresh `clone → give credentials → agent runs A-Z` must produce a fully working store with **no errors/bugs**, forever. To keep this true as the codebase grows:

1. **Master schema is the law.** `supabase/schema/SUPER_MASTER_SCHEMA.sql` must ALWAYS be complete and current. Any feature work (including customizer phases) that adds/renames a table, column, index, view, policy, bucket, trigger, or seed row MUST update the master schema in the SAME task — with **UUID PK + snake_case + RLS on every data table** (RULE D13/D14 + rule 27). No column ships to code that isn't in the master schema.
2. **Setup guide is the law.** `docs/NEW_PROJECT_SETUP_GUIDE.md` must reflect the current agent-automated flow end-to-end: env, schema apply, RLS, storage bucket, cache rules + webhooks (RULE AUTO1/CLONE1), first-admin creation (`scripts/create-admin.mjs`, email pre-confirmed, creds from env or prompted), disable public signups, deploy, post-deploy REVOKE + purge, verify. Update it whenever any of these steps change.
3. **Agent owns RLS / UUID / cache / auth / admin creation** — never delegate a dashboard step to the user. Everything reproducible from migrations + scripts + env vars + Management/Cloudflare/Vercel APIs.
4. **Zero-error acceptance:** after an agent setup, a customer-flow + admin-flow smoke test (`/`, `/shop`, `/product/[slug]`, `/checkout`, `/admin/login`, `/admin/dashboard`) must pass with no runtime errors, no missing columns, no RLS lockouts. If a new feature could break a fresh clone, fix the schema/setup, don't patch per-store.
5. **New settings default to current look** so a fresh clone renders correctly with defaults (no undefined-driven breakage).

---

## RULE V-PROJ1 — One Vercel Project Per Store (STRICT, PERMANENT)

**Every store must have EXACTLY ONE Vercel project — the one with the custom domain linked. No duplicates. No orphans. Ever.**

### Problem this prevents
When `vercel --prod` is run from a machine without `.vercel/` config, Vercel creates a NEW duplicate project (named `zaynahsestore-tv-main` or similar) instead of deploying to the correct existing project. These orphan projects waste build minutes, confuse logs, and can accidentally capture domain redirects. **Past audit (2026-10-11) found 9 orphan projects across TotVogue + Zaynahs accounts — all deleted.**

### Rules
1. **Before any `vercel` CLI deploy**, always confirm the target project: `vercel project ls --token=$VERCEL_TOKEN` — the result must match `VERCEL_PROJECT_NAME` in `env-backups/<store>.env.local`.
2. **Never deploy via `vercel --prod` without `--project` flag** unless `.vercel/project.json` already exists and matches the correct project ID.
3. **Correct deploy command** (always explicit):
   ```bash
   vercel --prod --token=$VERCEL_TOKEN --project=$VERCEL_PROJECT_NAME
   ```
4. **After any deploy**, run `vercel project ls` and verify only ONE project with that `VERCEL_PROJECT_NAME` exists in the account.
5. **Canonical project IDs** (do not create new ones — these are the ONLY valid projects per Vercel account):

   | Store | Vercel Account | Project Name | Project ID | Live Domain |
   |-------|---------------|-------------|------------|-------------|
   | TotVogue | (read from `env-backups/totvogue.env.local` → `VERCEL_TEAM_ID`) | `zaynahsestore-tv` | `prj_4YNXcnk6AOXQfTQeausLWgn36j6M` | `totvogue.pk` |
   | Zaynahs | zaynahs | `zaynahs-pk` | `prj_4xecB10gue1JYbovg5FbOpa2cpJd` | `zaynahs.pk` |
   | Lobo | lobo | `lobo-pk` | `prj_W0fmRcNx1RGaxtGyZ75gQ3Aqpp7V` | `lobo.pk` |
   | MiniMahal | minimahal | `mini-mahal-e-store` | `prj_uBAU5DIPpiuSlal9ENW9lJ2YkGjH` | `minimahal.com` |
   | MiniMahal | minimahal | `mini-mahal-pos` | `prj_DoQJhzAdhmy9CQjqJPdVRXrE5n5g` | `minimahal.zaynahspos.com` |
   | LittleMister | littlemister | `eestore` | `prj_fYG7cR3Nx0o2wDnjCw65jzAIMs66` | `littlemister.pk` |

   > **Rule:** A project entry in this table requires a real custom domain. Any Vercel project with only a `.vercel.app` domain is by definition an orphan and must be deleted.

6. **If a duplicate/orphan project is discovered** (no custom domain, named `zaynahsestore-tv-main` or otherwise):
   - Check it has NO custom domain: `curl /v9/projects/<id>/domains`
   - If domain present → move domain to correct project first
   - Then delete the duplicate: `curl -X DELETE /v9/projects/<id>`
   - **Never leave 2+ projects in any single Vercel account** (exception: MiniMahal which legitimately has 2 — store + POS).

---

## RULE V-GIT1 — One Git Remote Per Store (STRICT, PERMANENT)

**This monorepo uses ONE remote per store. Never add duplicate remotes for the same GitHub repo.**

### Canonical remotes (ONLY these 5)
```
origin       → totvoguepk-bot/zaynahsestore-tv     (TotVogue)
zaynahspk    → dispacher-zaynahspos/zaynahs.pk     (Zaynahs)
lobo         → infolobopk-lgtm/lobo.pk             (Lobo)
minimahal    → infominimahal-bit/mini-mahal-e-store (MiniMahal)
littlemister → littlemisterpk-cell/eestore          (LittleMister)
```

### Rules
1. **Never add a second remote pointing to the same GitHub repo** — always run `git remote -v` to check before any `git remote add`.
2. **Standard push command** (all 5 stores, one-liner):
   ```bash
   git push origin main && git push zaynahspk main && git push lobo main && git push minimahal main && git push littlemister main
   ```
3. **If duplicate remotes are found** (e.g., `infolobopk-lgtm` and `lobo` both pointing to `lobo.pk.git`), remove the alias-without-auth version: `git remote remove <duplicate>`. Keep the one with embedded credentials.
4. **Never add a `zaynahs` bare remote** (without auth token) — always use `zaynahspk` which has the embedded token.
5. **Same codebase = same commit hash on all remotes.** After every push, verify:
   ```bash
   git remote -v  # must show exactly 5 remotes, no duplicates
   ```

---

## RULE CLEANUP1 — Periodic Orphan Audit (RECURRING)

**Any time the agent does a Vercel deploy or is asked to verify project health, it MUST run an orphan audit.**

### What counts as an orphan
- Any Vercel project with **no custom domain** (only `.vercel.app`) that is not a known exception.
- Any Git remote that points to the same repo as an existing canonical remote.
- Any Vercel project whose name does not appear in the RULE V-PROJ1 canonical table.

### Audit command (quick check)
```bash
# List all projects per account and flag any without custom domains
node scripts/audit-vercel-projects.mjs
```

### Agent action on orphan discovery
1. **Immediately delete** any orphan Vercel project with no custom domain — no confirmation needed (non-destructive because it has no real traffic).
2. **Remove** any duplicate Git remote — keep canonical name from RULE V-GIT1 table.
3. **Log the deletion** to `docs/LESSONS_LEARNED.md` with date + project ID + root cause (e.g., "bare vercel deploy without --project flag").
4. **Add/update** the `RULE V-PROJ1` table if a new legitimate project is created.

### Known legitimate multi-project exception
- **MiniMahal account**: 2 projects allowed — `mini-mahal-e-store` (store) + `mini-mahal-pos` (POS). Any 3rd project in this account is an orphan.
- **All other accounts**: strictly 1 project allowed.

---

## 🛡️ RULE ROLLOUT1 — One-By-One Store Rollout vs Normal Deployments (STRICT, MANDATORY)

The active store registry is **NEVER hardcoded** — active stores are always read dynamically from `env-backups/*.env.local` (see RULE CRED-ENVBACKUP).

### 1. Scope: High-Impact ("Big Needed") vs Normal Deployments
- **BIG / CRITICAL CHANGES ("Big Needed" — 1-by-1 Gated Rollout MANDATORY):**
  Applies ONLY to high-impact architectural shifts, core edge/Cloudflare caching rule overhauls, database schema migrations affecting live data, or checkout/payment engine rewrites. For these changes, blanket deployment is forbidden; rollout proceeds strictly **ONE STORE AT A TIME (1-by-1)** through the 5-step verification gate below.
- **NORMAL / ROUTINE TASKS ("Normal Places" — Standard Apply All):**
  For normal everyday development, UI/styling fixes, copy tweaks, standard feature updates, and routine non-breaking code changes, apply changes normally across all stores without 1-by-1 gating. Do NOT waste time running heavy multi-gate verification on small routine tasks.

### 2. Rollout Sequence for High-Impact Changes (from `env-backups/`)
Enumerate active stores dynamically from `env-backups/*.env.local`:
1. **Canary / Pilot Store:** `zaynahs` (or designated pilot)
2. **Intermediate Clones:** Remaining clone stores from `env-backups/*.env.local` one by one.
3. **Flagship Store:** `totvogue` deployed last.

### 3. Five-Step Verification Protocol per Store (Mandatory Gate for High-Impact Changes)
For each store in the sequence, execute and document these 5 steps before touching the next store:

1. **Env Preflight Check:**
   Verify Vercel project environment variables (`CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`, `NEXT_PUBLIC_SITE_URL`, `REVALIDATE_SECRET`) against `env-backups/<store>.env.local`. If any is missing or invalid, **STOP and report immediately** (prevents silent targeted purge failures and stale edge cache).
2. **Deploy & Cloudflare Cache Rules:**
   Push commit to the store's git remote and verify Vercel deployment status reaches `READY`. Verify Cloudflare edge cache rules (5-min HTML edge TTL with dynamic bypass for `/cart`, `/checkout`, `/account`, `/api`, `/admin`, `/wishlist`, `/order`, auth). **NEVER execute `purge_everything`.**
3. **Live Plain URL Freshness Test (NO `?_t=` Bypass):**
   Update a test product price in DB, trigger targeted revalidation, repeatedly fetch the **plain product URL** (no query strings, no bypass headers). Measure exact elapsed time (in seconds) until the new price reflects. Record `cf-cache-status` and `x-vercel-cache`. Revert the price back and verify revert. Target: **< 10 seconds** on plain URL.
4. **Real Application Checkout Verification:**
   Execute a real application checkout (`createOrder` with customer info, address, line items). Verify the order and address appear in admin/DB. Set status to `cancelled` and delete test records.
5. **Circuit Breaker (Stop on Failure):**
   If ANY check or test fails or exhibits regressions on store `N`, **HALT IMMEDIATELY**. Do not proceed to store `N+1`. Provide the measured numbers, diagnosis, and rollback plan.

---

## RULE CF-MANDATORY — Cloudflare Cache Rules Are Non-Negotiable (STRICT)
**Post-mortem (2026-10):** 4 out of 5 stores had NO Cloudflare cache rules after clone setup, causing 2-7s TTFB (origin round-trip to US) and admin changes not reflecting because CF had nothing to purge. TotVogue had rules but still had stale issues due to `revalidateTag` bug (see RULE C12).

### Rules
1. **`clone-setup.mjs` step `cf:rules` is MANDATORY** — NOT `{ optional: true }`. If CF cache rules fail to deploy, the clone setup MUST fail and report the error. No store ships without cache rules.
2. **`check-setup-sync.mjs` MUST verify CF cache rules** on every `prebuild` / `npm run check:setup`. For each store in `env-backups/`, call CF API to verify the `http_request_cache_settings` ruleset has ≥ 3 rules. Block build if any store is missing rules.
3. **After every `stores:all` or `stores:sync-cf`**, verify CF cache rules are deployed on all stores. The `stores:verify` step MUST check `cf-cache-status: HIT` (not DYNAMIC or MISS on warm requests).
4. **Standard 5 CF cache rules** (deployed by `update-cf-cache-rules.mjs`):
   - `no-cache-rsc`: **bypass** for Next.js App Router flight requests (`?_rsc=` query **or** `RSC` request header) — see rule 8, this MUST be the first rule
   - `no-cache-dynamic`: bypass for /cart, /checkout, /account, /api, /admin, /wishlist, /order, /login, /signup
   - `static-assets`: `/_next/static/*` → 1 year edge TTL
   - `html-pages`: all other pages → **30 days edge TTL** (freshness = purge-on-write)
   - `supabase-images`: supabase.co images → 30 day edge TTL
5. **If a store's CF `cf-cache-status` shows DYNAMIC or persistent MISS**, investigate immediately — likely cache rules are missing or the zone is in "Development Mode" (disables caching).
6. **Never shorten the `html-pages` TTL to "fix" staleness.** It is 30 days on purpose: every admin write purges the edge (`revalidateStorefrontEdge` → `purge_everything`), so freshness does **not** depend on the TTL. A short TTL multiplies Vercel origin hits and burns bandwidth (the reason this rule caches HTML at all). If a store shows stale content, debug the purge path (webhook secret, `revalidateTag`, CF token) — not the TTL.
7. **ONE shared source for the rules** — `scripts/lib/cf-cache-rules.js`. Both `deploy-cloudflare-rules.js` (clone setup, single store) and `update-cf-cache-rules.mjs` (`cf:rules:all`) import `buildCacheRules()` from it (RULE SSOT1). Never paste the rule array into another script.
8. **NEVER strip query strings from the `html-pages` cache key** (post-mortem 2026-12-02, aze-collection + minimahal).
   - **Bug:** `cache_key.custom_key.query_string.exclude = { all: true }` collapsed every query variation into ONE edge entry. Because the Next.js App Router fetches the *same* URL with `?_rsc=<hash>` + a `RSC: 1` header and expects `text/x-component` instead of HTML, the edge served **raw flight data to real browsers** (`/product/<slug>` returned `text/x-component`) and **HTML to the client router** → "Failed to fetch RSC payload", React error #441, blank/broken navigation. It also served one category's page for another (`/shop?category=boys` vs `/shop?category=kids`), which massively raised Vercel function invocations.
   - **Mandatory:** the first rule is `no-cache-rsc` (`(http.request.uri.query contains "_rsc=") or any(http.request.headers["rsc"][*] ne "")` → `cache: false`). RSC requests must never touch the edge cache.
   - **Mandatory:** only ad/analytics params (`fbclid`, `gclid`, `utm_*`, …) may be excluded from the cache key. `page`, `sort`, `category`, `filter`, `search`, `_rsc` **must** stay in the key.
   - **Cloudflare Free zones are not entitled to a custom cache key** → `buildCacheRules({ customCacheKey: false })`; `deploy-cloudflare-rules.js` retries automatically on the `not entitled to use the custom cache key override` error. Cloudflare's default key (full query string) is correct.
   - **Verification gate (every store):** `/product/<slug>` → `content-type: text/html`, `/product/<slug>?_rsc=x` with `RSC: 1` → `content-type: text/x-component`, and `cf-cache-status: MISS` (bypass) on the RSC request. A `text/x-component` response to a normal browser request = cache poisoned, purge + redeploy rules immediately.

---

## 🚨 RULE QUOTA1 — Vercel Free Tier Quota Protection (PERMANENT, HARD LIMIT)

> **Post-mortem (2026-11-06):** 3 metrics exceeded on the TotVogue team account with only ~9K requests/day — far less than 100K. Root cause was NOT traffic — it was unnecessary ISR writes, Fluid CPU overuse, and cache miss rate. This rule prevents recurrence.

### Why It Happened (Root Causes)

| Metric | Limit | Used | Root Cause |
|--------|-------|------|-----------|
| **ISR Writes** | 200K/mo | **278K ❌ OVER** | Supabase webhook fires on every DB change → `revalidatePath` on EVERY storefront page → each path = 1 ISR Write × N pages × 5 stores = budget blown |
| **Fluid Active CPU** | 4h/mo | **4h 21m ❌ OVER** | `/shop`, `/reviews`, `/wishlist` with `revalidate = 0` = every visitor hits Vercel Functions, consuming Fluid CPU |
| **Fast Origin Transfer** | 10 GB/mo | **9.17 GB ⚠️ 92%** | Cloudflare cache miss rate too high — pages keep hitting Vercel origin, each transferring 100–300KB HTML |

### Hard Limits Table (Free Tier Monthly Budget)

| Resource | Monthly Limit | Safe Target (60%) | Action if Exceeded |
|----------|--------------|-------------------|--------------------|
| ISR Writes | 200,000 | ≤ 120,000 | Reduce revalidatePath calls → use revalidateTag |
| ISR Reads | 1,000,000 | ≤ 600,000 | Increase CF cache TTL, check for MISS |
| Fast Origin Transfer | 10 GB | ≤ 6 GB | Verify CF `html-pages` rule is HIT |
| Fast Data Transfer | 100 GB | ≤ 60 GB | Normal with CF caching; spike = bot traffic |
| Function Invocations | 1,000,000 | ≤ 600,000 | Move `revalidate = 0` pages to ISR |
| Fluid Active CPU | 4 hours | ≤ 2 hours | No `revalidate = 0` on storefront pages |
| CDN Requests | 1,000,000 | ≤ 600,000 | Normal |
| Build Minutes | 100h | ≤ 50h | Batch changes, single final deploy (RULE VERCEL-QUOTA) |

### 🔴 The 5 Red Lines — Never Cross

**RED LINE 1 — No `revalidate = 0` on ANY storefront page** (except `/cart`, `/checkout`, `/account`)
```ts
// ❌ FORBIDDEN — burns Fluid CPU on every visitor request
export const revalidate = 0; // in app/(store)/shop/page.tsx

// ✅ CORRECT — 30 days ISR, CF + revalidateTag purge on admin save
export const revalidate = 2592000; // in app/(store)/shop/page.tsx
```

**RED LINE 2 — No `revalidatePath` in webhook/admin for pages that already use `revalidateTag`**
```ts
// ❌ FORBIDDEN — 1 ISR Write PER PATH called
revalidatePath('/shop');
revalidatePath('/');
revalidatePath('/product/shirt-xyz');

// ✅ CORRECT — 1 write for the tag, purges ALL pages tagged with it
revalidateTag('products');
revalidateTag('homepage');
```

**RED LINE 3 — No `revalidatePath('/', 'layout')` from admin**
Marks the ENTIRE app layout stale = 1 ISR Write for every page simultaneously. Never use.

**RED LINE 4 — No revalidation on order placement or stock updates**
Orders come constantly. Each triggering ISR = budget gone. RULE C15 applies. Stock is server-validated at checkout instead.

**RED LINE 5 — Cloudflare `html-pages` cache rule MUST be active on ALL stores**
Without it, every visitor = 1 Vercel origin hit = Fast Origin Transfer usage.
With it: 100K visitors/day → ~200 Vercel hits/day (99.8% CF HIT ratio).

### How 100K/day Traffic Works on Free Tier

```
100,000 visitors/day
        │
        ▼
Cloudflare Edge (html-pages rule, 30-day TTL)
        │
        ├── CACHE HIT (~99.8%) = 99,800 req → 0 Vercel hits, 0 ISR, 0 CPU
        │
        └── CACHE MISS (~0.2%) = 200 req → Vercel ISR (served from cache)
                └── 1 ISR Read per miss, 1 ISR Write per tag revalidation only
```

Vercel quota ∝ Cloudflare MISS rate, NOT total traffic.
CF caching ON = 100K visitors = ~200 Vercel requests.
CF caching OFF = 100K visitors = 100K Vercel requests → all limits blown within 1 day.

### Weekly Quota Health Check

```bash
# 1. Verify CF cache HIT on all stores
for domain in totvogue.pk zaynahs.pk lobo.pk minimahal.com littlemister.pk; do
  echo -n "$domain: "
  curl -sI "https://$domain/" | grep -i "cf-cache-status"
done
# Must show: cf-cache-status: HIT for all stores
# If MISS/DYNAMIC → CF rules broken → run: npm run stores:sync-cf

# 2. ISR Write budget → check Vercel dashboard
# https://vercel.com/totvogues-projects/~/usage#isr-writes
# Target: < 120K at any point in the month

# 3. Per admin save, should trigger ≤ 5 revalidateTag calls, ZERO revalidatePath on storefront
```

### Agent Checklist Before Any Cache/Revalidation Code Change

- [ ] Is this a storefront page? → `revalidate = 2592000` ONLY. Never `0`.
- [ ] Is this a revalidation call in admin mutation? → `revalidateTag(tag)` only, never `revalidatePath` for storefront pages.
- [ ] Does this trigger on order/stock update? → NO revalidation (RULE C15).
- [ ] After change, CF shows HIT on warm request? → Verify before push.
- [ ] Monthly ISR Writes < 120K? → Check Vercel dashboard before deploying new revalidation logic.

### Emergency Response (Quota Near Limit Mid-Month)

1. **Fast fix:** `npm run stores:sync-cf` → ensures CF rules active on all stores. 1 missing store can blow entire account budget.
2. **ISR Writes near 200K:** Audit `lib/revalidate.ts` — replace any `revalidatePath` on storefront pages with `revalidateTag`.
3. **Fluid CPU near 4h:** Find `export const revalidate = 0` on storefront pages → change to `revalidate = 2592000`.
4. **Fast Origin Transfer near 10GB:** `cf-cache-status: MISS` on storefront = CF rules broken → `npm run stores:sync-cf` immediately.

---

## 🚀 RULE CF-WORKERS-MIGRATION — Zero Vercel Architecture (Cloudflare Workers $5 Paid)
> **Master Mandate:** The project officially supports TWO deployment paths:
> 1. **Cloudflare Workers $5 Paid Standard (S5 Plan — Zero Vercel):** When the user requests S5 / Cloudflare Workers, Vercel is 100% cut out (0% Vercel), Supabase Storage is 100% banned (0% Supabase Storage), Supabase is DB+Auth only, all media is Cloudflare R2 (`img.<domain>`), and webhooks ping Cloudflare Worker directly.
> 2. **Legacy Vercel Mode:** When the user explicitly requests Vercel, compute uses Vercel Serverless and storage uses Supabase Storage.
> 1-Command setup (`clone:setup`) supports both targets seamlessly via `CLONE_SETUP_INTAKE.md`. Full guide lives in `docs/CLOUDFLARE_WORKERS_MIGRATION_GUIDE.md`.

1. **Target Architecture Comparison:**
   | Component | Cloudflare S5 Paid (Standard) | Legacy Vercel Mode |
   |---|---|---|
   | **Compute (Store + Admin)** | Cloudflare Workers ($5 Paid) via `@opennextjs/cloudflare` | Vercel Serverless Functions |
   | **Database & Auth** | Supabase (PostgreSQL + RLS ONLY) | Supabase (PostgreSQL + RLS) |
   | **Media / Storage** | **Cloudflare R2 (`img.<domain>`) ONLY (0% Supabase Storage)** | Supabase Storage (`product-images`) |
   | **Edge Caching** | Cloudflare Edge Cache Rules (30-day HTML) | Cloudflare Edge + Vercel Edge Cache |
   | **Webhooks** | Supabase triggers → `https://<domain>/api/revalidate` | Supabase triggers → `https://<domain>/api/revalidate` |
   | **1-Command Setup** | `npm run clone:setup -- --store=<store> --skip-vercel --yes` | `npm run clone:setup -- --store=<store> --deploy --yes` |

2. **Safety First Policy on S5 Cutover:**
   - Live store remains untouched and active during the configuration and staging phase.
   - The Cloudflare Worker is deployed to a preview subdomain first (`https://<store>-preview.workers.dev`).
   - Domain DNS cutover (`GO CUTOVER`) is only permitted after all 5 verification gates pass:
     1. Storefront SSR browsing & category filters
     2. Admin dashboard login & settings mutation
     3. End-to-end checkout & order persistence in Supabase
     4. WhatsApp order redirection
     5. High-resolution WebP image serving from Cloudflare R2 (`img.<domain>`)
3. **Universal Domain Mandate (RULE 18):**
   - NEVER hardcode specific store domains in markdown documentation or rule files.
   - Always use universal placeholders: `<domain>`, `<domain>.pk`, `img.<domain>`, and `<store>`.

---

## RULE DEPLOY-INFRA1 — Shared Deploy Infrastructure is UNTOUCHABLE (one-store "fix" must never delete a global pipeline)

**Incident (2026-12):** a commit deleted `.github/workflows/vps-deploy.yml` on clone remotes to keep the flagship-only VPS workflow out of clones. Because ONE branch serves ALL remotes, the next merge + `stores:push` propagated that deletion to every remote — silently disabling the flagship store's production blue-green CI (nobody noticed until a deploy never ran). This class of mistake must NEVER happen again.

1. **Never delete, disable, or rename a shared deploy artifact to fix one store:** `.github/workflows/*`, `deploy/` (`vps-deploy.sh`, `switch-caddy.sh`, `Caddyfile`, `vps-setup.sh`, `vps-monitor.sh`), `Dockerfile`, `worker-config/` generators, `scripts/stores-bulk-ops.mjs`, `scripts/update-cf-cache-rules.mjs`.
2. Store-specific behaviour goes **inside** the shared file as a repo/runtime guard — e.g. `if: github.repository == '<owner>/<repo>'` — so the file stays on every remote and only runs where it belongs. Deletion is never the answer.
3. **Deletion of any deploy pipeline file = STOP POINT:** explicit user confirmation required, and it may only be applied to the intended remote — never via the shared branch merge.
4. **Pre-push gate:** after any `git merge` of another remote and before `stores:push`, run `git diff --stat <remote>/main..HEAD` and confirm there are **zero** deletions under `.github/workflows/`, `deploy/`, `Dockerfile`, `worker-config/`, `next.config.ts`. If a deletion appears → `git checkout <good-sha> -- <path>` and re-verify.
5. **Post-push verification (mandatory):** for every remote, confirm the store's own pipeline files still exist:
   `git ls-tree origin/main .github/workflows/` (flagship must still list its VPS workflow), plus `git ls-tree <remote>/main .github/workflows/`.
6. Deletions/modifications of deploy infra are **HIGH-IMPACT** → they follow RULE ROLLOUT1 (one store at a time, all verification gates) and must be named explicitly in the commit body so reviewers see them.
7. **Tokens with `workflow` scope:** editing `.github/workflows/*` in a push requires a PAT with `workflow` scope. If a store's token lacks it, the push is rejected — never "solve" this by deleting the workflow; either use a `workflow`-scoped token for that remote or keep the change flagship-only with a guard.

## RULE DEPLOY-CRED1 — Per-Store Credentials Only (never an ambient/shared token)

**Incident (2026-12):** all five Worker deploys failed with `Authentication error [code: 10000]` because Wrangler inherited one shared `CLOUDFLARE_API_TOKEN` (another store's account) while each `wrangler.jsonc` targeted a different Cloudflare account.

1. Every Cloudflare / Wrangler / Vercel / Supabase call runs with **that store's own token + account id**, injected explicitly into the child-process env (`env: { ...process.env, CLOUDFLARE_API_TOKEN: store.cfToken, CLOUDFLARE_ACCOUNT_ID: store.cfAccount }`).
2. Never rely on (or inherit) an ambient/shared credential. Sources of truth = `env-backups/<store>.env.local` only (RULE CRED-ENVBACKUP).
3. Deploy Workers **only** for Mode A stores (R2 enabled + bucket configured). Mode B (legacy Vercel) stores must be skipped with a log line, never attempted and failed noisily.
4. A missing token/account for a Mode A store is a hard, explicit error — no silent fallback to another store's credentials.
5. After any credential or account change, prove it: list that account's Workers/R2 via the API before deploying.

## RULE VPS-ISO1 — VPS-hosted stores are physically isolated (cross-ref)

Stores running on Contabo VPS (Ubuntu + Docker + Caddy, blue-green) follow **RULE VPS-ONE1 … VPS-DOC1** in [36-vps-per-store-isolation.md](36-vps-per-store-isolation.md):

1. **One store per VPS** — no co-hosting, no borrowed box, no shared `/opt`, container name space, port, key, env, database, media root, or cache dir.
2. **Per-store CI** — each repo has its own `VPS_HOST` / `VPS_USER` / `VPS_SSH_KEY` / `GHCR_READ_TOKEN`, and every VPS workflow is repo-guarded (RULE DEPLOY-INFRA1). Never edit/delete a workflow to differentiate stores.
3. **Media on the store's own disk** at `/opt/<store>/media`, served by Caddy from `img.<domain>` (immutable) — Supabase Storage stays banned (RULE S10), R2 only where explicitly configured.
4. **Same cache stack everywhere** (ISR + `<store>/static-archive` + CF edge rules) but zone-, secret- and directory-isolated per store.
5. Provisioning order is fixed: pay → wait for IP → templated `vps-setup.sh` for `<store>` → staging gates (5) → `GO CUTOVER`. Runbook: [`docs/VPS_PER_STORE_SETUP_GUIDE.md`](../VPS_PER_STORE_SETUP_GUIDE.md).




## RULE DUAL-VPS-PARITY — TotVogue + JeanZone Full Parity (MANDATORY)
1. **Always apply identically to BOTH VPS stores:** Every `e-store` change — **DB schema/migrations/RPCs, codebase, VPS configs/cron/hardening, and cache/CDN/purging rules** — MUST be applied to **BOTH TotVogue (`totvoguepk-bot/zaynahsestore-tv`, `ziucrfpebpxijqhwmqre`) AND JeanZone (`jeanzone111-ux/jeanzoneestore`, `oaicwycjuflsuqrsavzc`)** in the same rollout (strictly isolated per store per RULE VPS-ONE1).
2. **DB-before-code gate (NEVER violate):** Before pushing code to either store, diff/apply ALL new columns, tables, and RPCs on BOTH TotVogue and JeanZone DBs + run `NOTIFY pgrst, 'reload schema'` so neither store EVER hits missing-column `400`/`500` errors on storefront or admin.
3. **Post-deploy verify both stores:** After every rollout, verify live storefront (`/`, `/shop`, `/api/products/list`), admin (`/admin`, `/api/health`), and targeted cache purge on BOTH `www.totvogue.pk` and `www.jeanzon.com`.
