# 36 — VPS Per-Store Isolation (RULE VPS-*) — production servers, zero mixing

**Scope:** every store deployed on a Contabo VPS (Ubuntu 24.04 + Docker + Caddy, blue-green).
**Companion runbook:** [`docs/VPS_DEPLOY_MASTER.md`](../../VPS_DEPLOY_MASTER.md) — single entry point: agent protocol, rule index, 11-phase order (time → command → evidence), media decision, test set, failure map. Long form: [`docs/VPS_PER_STORE_SETUP_GUIDE.md`](../../VPS_PER_STORE_SETUP_GUIDE.md) — the step-by-step provisioning + deploy + storage + cache + backup guide.

> **Prime law of this file: one store = one VPS = one directory = one env file = one SSH key = one database = one media root.** Nothing is shared between stores. Ever. If a task cannot be completed without touching another store's server, STOP and ask.

---

## RULE VPS-ONE1 — One VPS per store (hard separation, never co-host by accident)

1. **Default:** each production store runs on its **own** Contabo VPS instance (own IPv4/IPv6, own root, own snapshots). Same Contabo *account* is fine and preferred (one invoice, one panel) — the **instances** must be separate.
2. **Never** put two stores in one VPS directory tree, one Docker network, one container name space, or one Caddy site block unless the user **explicitly** approves co-hosting in writing.
3. **Never** reuse another store's VPS "temporarily" (hotfix, preview, migration test). Temporary sharing becomes permanent and guarantees a mix-up.
4. A store's VPS identity lives ONLY in `env-backups/<store>.env.local` (`VPS_HOST`, `VPS_USER`, `VPS_PORT`, `VPS_SSH_KEY_PATH`, `VPS_APP_DIR`, `VPS_DOMAIN`, `VPS_MEDIA_DIR`). No store list, IP, or path is hardcoded in docs, scripts, or rules (RULE 18).
5. Watermark rule: every VPS belongs to exactly one store; a VPS with no `env-backups/<store>.env.local` entry is **unassigned** and may not receive traffic.

## RULE VPS-DIR1 — Per-store filesystem + container + port layout (identical shape, disjoint values)

| Item | Pattern | Example (illustrative) |
|---|---|---|
| App dir | `/opt/<store>/` | `/opt/<store>/` |
| Env file | `/opt/<store>/.env` (root:deploy, 0640) | — |
| Static archive | `/opt/<store>/static-archive/` | keeps old `_next/static` for open tabs |
| Media root | `/opt/<store>/media/` | uploaded images, WebP only |
| Media cache | `/opt/<store>/image-cache/` | derived/optimized variants |
| Active colour | `/opt/<store>/active_color` (`blue`\|`green`) | — |
| Containers | `<store>-blue`, `<store>-green` | never `totvogue-green` on another box |
| Ports | `3001` / `3002` bound to `127.0.0.1` only | ports may repeat **across** boxes, never **within** one |
| Caddy upstream | `/etc/caddy/<store>-app-proxy.caddy`, `/etc/caddy/<store>-static-proxy.caddy` | imported by the site block |
| Deploy lock | `/tmp/<store>-deploy.lock` | prevents concurrent deploys |

1. `<store>` is the lowercase slug used in `env-backups/<store>.env.local`.
2. All state is **inside** `/opt/<store>/`; nothing writable outside it except Docker + Caddy config.
3. Deleting `<store>` = delete that directory + its containers + its Caddy blocks. No other path may be affected (RULE DEPLOY-INFRA1 still forbids deleting shared repo files).

## RULE VPS-CRED1 — Credentials are per store, never ambient

1. **SSH:** one dedicated key pair per store (`~/.ssh/<store>_vps_ed25519`), public key installed for the `deploy` user on **that** box only. Never copy one store's private key to another store's config, CI secret, or shell history.
2. **`.env`:** each VPS has its own `/opt/<store>/.env`. No symlinks to another store's env, no shared "common.env" that carries secrets.
3. **CI:** each GitHub repository stores its own `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_PORT`, `GHCR_READ_TOKEN`. Repo-guard every VPS workflow (`if: github.repository == '<owner>/<repo>'`) so a clone can never deploy to the flagship's box.
4. **Database / Supabase:** one Supabase project per store. Never point store A's VPS at store B's Supabase URL/keys.
5. **Cloudflare:** per-store API token + zone (RULE DEPLOY-CRED1). Inject explicitly into the child process/CI step; never rely on an ambient token.
6. Rotating a key = update that store's `env-backups/<store>.env.local` + its GitHub secret + the box's `authorized_keys` in the same session.

## RULE VPS-STORAGE1 — Media lives on the store's own VPS disk and is served from `img.<domain>`

1. Uploads go to `/opt/<store>/media/<bucket>/<yyyymm>/<file>.webp` on that store's VPS, mounted into the app container read-write. **Supabase Storage is not used** (RULE S10 stays in force: 0% Supabase Storage in VPS mode).
2. Public URL shape: `https://img.<domain>/<bucket>/<yyyymm>/<file>.webp`, served by **Caddy `file_server`** (not by Next.js) with `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, and `Access-Control-Allow-Origin` per brand.
3. Format policy is unchanged (RULE S11): WebP, ≤ 80 KB for cards, no silent fallback to another backend. If the media root is unavailable, the upload **fails loudly** — it never writes to Supabase.
4. The media root is the only backup-critical store state besides the database: nightly snapshot + `rsync` of `/opt/<store>/media/` to storage off the box.
5. Existing Supabase-hosted URLs must be migrated (dual-write → copy → URL rewrite → verify), never re-pointed by guessing paths. Migration steps live in the guide (§7).
6. Cross-store media is forbidden: store A's VPS may not read, proxy, or mirror store B's media root.

## RULE VPS-CACHE1 — Same cache architecture everywhere, isolated per store

1. Every VPS store runs the flagship cache stack: Next.js ISR + on-disk Next cache (`/app/.next/cache`), `<store>/static-archive` fallback for `_next/static`, Caddy `encode zstd gzip`, Cloudflare edge cache rules (HTML 30 days by design, RULE CF-MANDATORY), Supabase DB triggers → `https://<domain>/api/revalidate`.
2. Targets after a blue-green switch: HTML TTFB < 400 ms from edge, `x-nextjs-cache: HIT` on storefront pages, `img.<domain>` responses `cf-cache-status: HIT`.
3. Cache keys, `REVALIDATE_SECRET`, purge endpoints and Cloudflare zones are **per store**. A purge call for store A must never reach store B's domain or zone.
4. Cache dirs, image-cache dirs, and nginx/Caddy cache zones are per store (`/opt/<store>/…`). Never share a cache directory between boxes or stores.
5. Any cache-rule or ISR change is HIGH-IMPACT → RULE ROLLOUT1 (one store at a time, 5 verification gates).

## RULE VPS-MIX0 — Zero mix-up: mandatory pre-flight before touching any VPS

Run this checklist **every** time, before the first command of any VPS task:

1. `--store=<store>` (or the task's store) is explicit; open `env-backups/<store>.env.local` and read `VPS_HOST`, `VPS_APP_DIR`, `VPS_DOMAIN`.
2. SSH fingerprint/IP printed by the connection matches that file — never assume "the only VPS in the panel".
3. `docker ps --format '{{.Names}} {{.Ports}}'` shows only that store's containers.
4. `cat /opt/<store>/active_color` exists (proves you are in the right app dir).
5. Any command containing a domain, bucket, container name, or path is double-checked against `<store>`.
6. If two stores would be affected, or the IP/dir does not match — **abort**, report, do nothing else.

## RULE VPS-PROVISION1 — Provisioning is sequential and evidence-based

1. Order → payment → provisioning email is a **wait state**. Never start partial setup, never assume an IP, never reuse another store's box "until it arrives".
2. Required inputs before first login: order ID, public IP, region, root password (or cloud-init key), and the store slug. Until the instance appears in `Compute → VPS → All instances`, the task is blocked (not "in progress").
3. Cloud VPS provisioning is typically **~30 minutes** (up to **3 hours** exceptional); dedicated servers **48 h** on working days. Nothing to do but wait for the email.
4. First login = `deploy/vps-setup.sh <deploy-pubkey>` shape (Docker + Caddy + UFW + fail2ban + 2 G swap + `deploy` user). It must be **templated for `<store>`** before running — the shipped copies are flagship-hardcoded.
5. After setup: verification gates (guide §10) must pass on the staging hostname before DNS cutover. Cutover = `GO CUTOVER` approval.
6. Rollback is `<store>/vps-rollback.sh <previous-image-sha> <smoke_host>` — per store, no shared script state.

## RULE VPS-DOC1 — Docs stay true

1. Every new store VPS, port change, media-root change, or cache change updates **both** this rule file's table (if shape changed) and `docs/VPS_PER_STORE_SETUP_GUIDE.md` (inventory matrix + commands) in the same task.
2. `docs/AGENT-LOG.md` gets one line per VPS change. Secrets never appear in any doc — only key **names** and file paths.
3. `env-backups/<store>.env.local` is the canonical registry (RULE CRED-ENVBACKUP). Adding a store without that file is forbidden.

---

## RULE ISO-ALL1 — STRICT isolation across EVERY deployment target (VPS · Worker · Vercel)

A store may be hosted on **one** of three targets. Whichever it is, the store owns its own everything — mixing is a production incident, not a style issue.

| Target | Runtime | Media | Cache | Deploy credential | Isolation unit |
|---|---|---|---|---|---|
| **VPS** (Contabo, Mode S5-VPS) | Docker `<store>-blue/green` on its own host | `/opt/<store>/media` → `img.<domain>` (Caddy) | ISR + `<store>/static-archive` + CF zone rules | own SSH key + own GHCR token | one host + `/opt/<store>` |
| **Worker** (Mode A, Cloudflare) | `<store>-worker` on that store's CF account | R2 bucket `<store>-images` only | CF cache rules on that zone | own CF API token + account id | one CF account + worker name |
| **Vercel** (Mode B, legacy) | own Vercel project | Supabase `product-images` bucket | Vercel edge + CF | own Vercel token/project | one project id |

### Never shared between stores (hard failures)

`VPS_HOST` · `VPS_IPV6_SUBNET` · `VPS_APP_DIR` (`/opt/<store>`) · `VPS_MEDIA_DIR` · `VPS_SSH_KEY_PATH` · `VPS_DOMAIN` · `DATABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL` / project ref · service-role key · media bucket (`R2_IMAGES_BUCKET`, Supabase bucket names) · R2 key pair + endpoint · **`REVALIDATE_SECRET`** · `CLOUDFLARE_ZONE_ID` · `VERCEL_PROJECT_NAME` · `GITHUB_REPO` · `NEXT_PUBLIC_SITE_URL` · ports inside one host · container names · cache dirs · deploy lock files.

### Allowed to match (account-level, still reviewed)

`VPS_CUSTOMER_ID` (one Contabo account, separate instances) · `CF_ACCOUNT_ID` (one CF account, separate zones/workers) · `R2_ACCOUNT_ID` · `GEMINI_API_KEY` (if billing is shared by choice) · `META_ACCESS_TOKEN` (only if a single business manager is intended). Tokens that grant **write** access (`CLOUDFLARE_API_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`) must be scoped per project where the provider supports it, and are always a warning when shared.

1. **One target per store, recorded in `env-backups/<store>.env.local`.** A store never straddles two targets for the same artifact (e.g. images on R2 *and* VPS disk, or two Workers).
2. **Changing target = planned migration** (`pending register` in the VPS guide), never a hotfix.
3. **A "fix" for one store may not edit another store's env, DNS record, bucket, zone rule, workflow secret, or directory.** If the shared repo is involved, it is a repo-guard/flag change (RULE DEPLOY-INFRA1), not a deletion.
4. **Verifier is part of the definition of done:** `npm run isolation:verify` (add `--strict` to fail on account-level warnings too) must be green before any multi-store push/deploy, and after adding a store.
5. **Rotation runbook (per store, same session):** generate a new value → update `env-backups/<store>.env.local` → update the live runtime (VPS `.env` / Vercel env / Worker secret) → update the **caller** (Supabase DB trigger/webhook) → redeploy/purge → verify one revalidation lands. Never rotate two stores at once.
6. **Known gap (open):** `REVALIDATE_SECRET` is currently identical across all five stores (`npm run isolation:verify` reports it). Closing it = one store at a time: new secret → VPS/Vercel env → Supabase trigger/webhook → verify purge. Tracked in the guide's pending-work register.

---

## RULE PER-STORE-DOCS1 — every store owns its own guide, storage, cache & deploy (HARD)

Each store is a **separate product**, not a folder inside another product. Its operations knowledge lives in its **own** files, and its storage/cache/deploy are **its own** resources.

### 1. One guide per store — `docs/stores/<store>/`
Every store in `env-backups/*.env.local` must have a directory (auto-generated, then hand-edited as facts change):

| File | Holds |
|---|---|
| `docs/stores/<store>/README.md` | identity: domain(s), region, app dir, ports, media base, deploy target, which platform it runs on |
| `docs/stores/<store>/DEPLOY.md` | its deploy target (VPS or Vercel), repo, workflow/project, ports, smoke host, rollback, PAT/author-gate notes |
| `docs/stores/<store>/STORAGE.md` | its media backend (VPS disk root / R2 bucket / Supabase bucket), public base, upload path |
| `docs/stores/<store>/CACHE.md` | its CF zone + rule summary, ISR revalidate, purge secret **location** (never the value) |
| `docs/stores/<store>/SECRETS.md` | **where** each credential comes from (panel path), never the value |
| `docs/stores/<store>/<FILE>.notes.md` | hand-written, store-specific facts — auto-appended to `<FILE>.md` under "Store-specific notes" |

Regenerate the skeleton from the store's own env:
`npm run stores:docs` → `scripts/gen-store-docs.mjs` (never overwrites a file you edited by hand; use `--force` deliberately).

> **Where do hand-notes go?** Into `<FILE>.notes.md`, **never** straight into the generated `<FILE>.md` — the generator picks the fragment up on every run, including `--force`, so regeneration can never delete store-specific knowledge. `DEPLOY.md` is template-aware: VPS stores get the blue-green/Caddy/rollback pipeline, Vercel stores get the project/build-trigger/rollback + PAT & author-gate pipeline.

### 2. Never borrow another store's facts
- A command, path, port, bucket, zone, SSH key, GHCR token, database, workflow secret, or `.env` value from store A may **never** appear in store B's guide, env, script, or deploy.
- Copying a runbook is allowed only as a *structure*; every value is re-derived from that store's own panels and recorded in that store's `env-backups/<store>.env.local`.
- Shared generic procedure = `docs/VPS_PER_STORE_SETUP_GUIDE.md` (one file, `<store>` placeholders). Shared procedure is fine; shared **values** are not.
- Cross-store change to the shared codebase = repo-guard/flag change (RULE DEPLOY-INFRA1). Never edit another store's env, DNS, bucket, rule, workflow secret, or directory to "fix" this one.

### 3. Separate by default, on every target
| Concern | Per store, always separate |
|---|---|
| Storage | VPS disk `/opt/<store>/media` (served `img.<domain>`) **or** its own R2 bucket — never both, never another store's |
| Cache | its own CF zone + rules; purge reaches only its URLs/tags; own cache dirs (`/opt/<store>/{static-archive,image-cache}`) |
| Deploy | own repo, own workflow file, own GHCR image tag space, own SSH key, own ports/containers on its own host |
| Data | own Supabase project/DB, own service-role key, own `REVALIDATE_SECRET`, own cron/webhook |
| Docs | the four files above, plus its own AGENT-LOG section |

### 4. Enforcement (part of Definition of Done)
- `npm run isolation:verify` must be green **and** must report no missing `docs/stores/<store>/README.md`.
- Any PR/task that touches a store's infra updates **that store's** docs in the same task; a generic doc update alone is not enough.
- If a rule conflict appears between a store guide and this file, **this file wins**, then the store guide is corrected.

---

## RULE ISO-HARD1 — Zero mix-up, enforced by fingerprint (HARD, every store)

**Deep operational guide: [docs/VPS_DEPLOY_RULES.md](../VPS_DEPLOY_RULES.md)** — golden clone order (cert → proxy → smoke → firewall), 10 gates with evidence commands, prohibitions, symptom→cause→fix matrix. Run `npm run vps:gates -- --store=<store> --ssh` before declaring any store live.

A store is a **closed set**. Nothing of it may appear in another store, ever — not in DNS, not in a Worker bundle, not in a database row, not in an image URL, not in a settings string.

**One store = these values, and never two stores with the same value:**

| Dimension | Unique per store | Failure mode if mixed |
|---|---|---|
| Compute | `VPS_HOST`, `VPS_APP_DIR`, ports | one store's code served on another's domain |
| Database | `SUPABASE_PROJECT_REF` / `NEXT_PUBLIC_SUPABASE_URL` | orders/stock/customers written to the wrong store |
| Storage | `R2_IMAGES_BUCKET`, `VPS_MEDIA_DIR`, `MEDIA_PUBLIC_BASE` | product images break or leak across stores |
| Cache | `NEXT_INC_CACHE_R2_BUCKET`, per-store CF cache rules | stale HTML of store A served on store B |
| Edge | `CLOUDFLARE_ZONE_ID`, Worker script name/route, Worker bindings | wrong brand served on the domain (real incident: `totvogue` Worker was built from the JeanZon source and served JeanZon on `totvogue.pk`) |
| Counts/reporting | `page_views`, `orders`, analytics rows, `store_settings` | revenue/traffic totals attributed to wrong store |

**Hard checks (all must be green before "done"):**
1. `node scripts/verify-store-fingerprint.mjs` → PASS (`npm run isolation:fingerprint`). It fails on shared VPS/DB/zone/bucket/dir, on a homepage serving another store's brand/host/DB-ref, and on a Worker bundle containing another store's DB or host.
2. A Worker script name/route is **only** allowed to be deployed from that store's own env file. Before routing, grep the deployed bundle for the store's own `SUPABASE_PROJECT_REF` — if the foreign ref is present, the deploy is wrong: **delete the script, never route it**.
3. Product/media rows must reference that store's own storage (`img.<its-domain>` / its own bucket). A foreign Supabase storage URL in a product row is a **CRITICAL** isolation failure (RULE S12) — migrate the asset, don't ship it.
4. Store-scoped text settings (`social_feeds_subtitle`, `site_name`, footers, OG copy) must carry that store's own handle/domain, never the parent store's.
5. Cross-store copy is allowed only as an explicit, reviewed migration; never as a live URL reference.

> Incident note (2026-12-15): `totvogue.pk` served JeanZon content because a Cloudflare Worker built from the JeanZon source was routed to `www.totvogue.pk/*`. Origin (Docker/Caddy) was correct the whole time; the edge was mixed. Fix = delete routes + delete the mixed Worker, then purge cache and re-verify brand + `/shop` + product page.

## RULE VPS-GATE1 — Deploy/Go-Live gates (mandatory, every store, every clone)

No store is "live" until all 10 gates are **verified with evidence** (command output, not assumption). These gates exist because a live store was found serving with origin IP exposed, password SSH open, and no edge cache.

| Gate | Requirement | Verify (must pass) |
|---|---|---|
| G1 | **Cloudflare proxy ON** for every public hostname: apex, `www`, `img`, `api` | `dig +short @<zone-ns> A <host>` returns Cloudflare IPs (104.x/172.x/188.x), never the VPS IP |
| G2 | **Origin IP unreachable** from the internet (only CF ranges may reach 80/443) | `nc -z <vps-ip> 443` → timeout/refused |
| G3 | **SSL = Full (Strict)** + valid origin cert per hostname; `min_tls_version ≥ 1.2`; `always_use_https = on` | CF settings API values + `curl --resolve <host>:443:<vps-ip> https://<host>/` succeeds **without** `-k` |
| G4 | **SSH key-only**: `passwordauthentication no`, `permitrootlogin prohibit-password`, fail2ban active | `sshd -T \| grep -E '^(passwordauthentication\|permitrootlogin)'` + `fail2ban-client status sshd` |
| G5 | **UFW CF-only** for 80/443 (CF IPv4 + IPv6 ranges), SSH port kept open | `ufw status \| grep -c '80,443'` ≥ 20 and no `ALLOW Anywhere` on 80/443 |
| G6 | **Storefront smoke** — 6 paths green after proxy change | `/`, `/shop`, `/admin`(3xx), `/robots.txt`, `/sitemap.xml`, `/api/health` |
| G7 | **Edge cache HIT** on HTML + media (2nd request) | `cf-cache-status: HIT` on `/` and on an `img.<domain>` asset |
| G8 | **No accidental caching of the API host** — `api.<domain>` (Supabase proxy) must be `BY PASS` | cache rule `bypass-api-host` present **first** in the cache ruleset + `cf-cache-status: BYPASS` on `/rest/v1/*` |
| G9 | **Stack leak closed** — no `x-powered-by`, no version banners; staging host (`vps.<domain>`) never indexable | `curl -sI https://<domain>/ \| grep -i x-powered-by` → empty; `/robots.txt` on staging disallows |
| G10 | **First request warm** — cold TTFB recorded; after 2 requests HTML must be edge HIT and TTFB < 800 ms from PK | `curl -w '%{time_starttransfer}'` before/after |

**Never** flip proxy ON before G3 is verified (origin cert must be valid for that exact hostname, else 526). **Never** lock UFW before G1 passes (site goes dark). Order: G3 → G1 → G6 → G5 → G2 → G7/G8 → G4 → G10.

> Evidence to paste in the task/AGENT-LOG: DNS answer, `cf-cache-status` header, `ufw status` count, `sshd -T` output, and TTFB before/after.

## Per-store inventory (fill on provisioning; one row per store, never merged)

The live table lives in `docs/VPS_PER_STORE_SETUP_GUIDE.md` §2 (one row per store, never merged). Do not duplicate it here — duplicated inventories drift and cause mix-ups.

> Hardcoded IPs/domains do not belong in this file — keep them in `env-backups/` and in the guide's example table only as `<placeholders>`.

## RULE VPS-PERF1 — Storefront byte budget (HARD, every VPS store)

VPS origin is fast; the page is slow because of **bytes**, not PHP/Node. Every VPS store must pass this gate after deploy:

| Gate | Target | Evidence command |
|---|---|---|
| P1 Card/media images resized at edge | card image **≤ 25 KB** | `curl -sI 'https://img.<domain>/cdn-cgi/image/width=400,quality=70,format=auto/<path>.webp'` → `200` `cf-cache-status: HIT` |
| P2 No eager cross-route RSC prefetch | 0 × full-catalog RSC on first paint | DevTools/Network: no `?_rsc=` > 50 KB before first interaction |
| P3 HTML gzip | **≤ 200 KB** (catalog routes ≤ 130 KB ideal) | `curl --compressed -o /dev/null -w '%{size_download}'` |
| P4 Lighthouse mobile | LCP < 2.5 s, TBT < 500 ms, total < 1.5 MB | `npx lighthouse <url> --form-factor=mobile --only-categories=performance` |

Rules:
1. **R2/`img.<domain>` never resizes by itself.** Use Cloudflare Image Resizing (`/cdn-cgi/image/width=W,quality=Q,format=auto/<origin path>`) through the ONE helper `lib/utils/imageUrl.ts`; never build `/cdn-cgi/image/` URLs by hand.
2. **Opt-in per store** via `NEXT_PUBLIC_CF_IMAGE_RESIZE=true` — enabled only after that store's own zone answers P1 `200`. A zone without Transform returns `404`, which would break every card image. Never flip it globally.
3. **Never set `prefetch={true}`** on a `<Link>` whose route ships the product catalog (`/`, `/shop`, `/wishlist`, `/category/*`). Use `usePrefetchOnIntent()` (hover/focus/touch) instead — RULE F1 stays intact, first paint stays cheap.
4. **Third-party tags are deferred**, never on the critical path (GTM/Pixel after the page is interactive).
5. Any new section/component that ships product data must state its byte cost in the PR/task note; a home page may not exceed the P3 ceiling.

## Definition of done for any VPS task

- [ ] Store slug explicit and `env-backups/<store>.env.local` read before any command
- [ ] No path, container, port, key, bucket, zone, or secret from another store is referenced
- [ ] `tsc --noEmit` = 0 errors and the build gate (`npm run check:setup`) passes for code changes
- [ ] Deploy passes: health `?deep=1`, storefront smoke, admin login, checkout → order row, media 200 from `img.<domain>`
- [ ] Cache verified: HTML HIT, media HIT, purge reaches only this store
- [ ] `docs/AGENT-LOG.md` updated; guide + this file updated if the shape changed
