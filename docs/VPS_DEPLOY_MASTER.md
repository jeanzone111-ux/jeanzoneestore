# VPS DEPLOY — MASTER RUNBOOK (all rules, all tests, in order)

> **Scope:** every store that runs on a Contabo VPS (Mode VPS). This file is the single entry point:
> it names the exact order, the exact command, the evidence, and the time for each step.
> It **never restates a rule body** — each rule lives in its atomic MD and is linked here (RULE IDX1).
> Canonical per-store facts stay in `env-backups/<store>.env.local` + `docs/stores/<store>/`.

---

## 0. Agent protocol (read this first)

| Situation | What the agent does |
|---|---|
| **EXISTING store** (`env-backups/<store>.env.local` + `docs/stores/<store>/` exist) | **Do not ask.** Read those two sources, detect the current state, run only the missing phase. |
| **NEW store / clone** (no `env-backups/<store>.env.local`) | **Ask first**, then follow `docs/CLONE_SETUP_INTAKE.md` → write `env-backups/<store>.env.local` → run this runbook. |
| Anything that touches a **live DB structurally** (drops, PK→UUID, RLS) | Ship a numbered `REVIEW_` migration, apply after review (RULE 15). |
| Multi-store push | One store at a time for big changes (RULE ROLLOUT1); routine fixes normal. |

Never copy a host / path / port / bucket / zone / key from another store (RULE ISO-ALL1, ISO-HARD1).
Target layout per store: one VPS → `/opt/<store>` → own `.env` → own SSH key → own DB → own media host → own CF zone.

---

## 1. Rule index (the ONLY rule sources)

| Area | File |
|---|---|
| Prime directives, dual-target (VPS/Worker/Vercel), S5 Supabase-Storage ban | `docs/agent-rules/00-prime-directives.md` |
| Root-cause discipline, scope, logging | `docs/agent-rules/01-core-operating-principles.md` |
| Build/runtime error auto-fix | `docs/agent-rules/02-error-detection-autofix.md` |
| Frontend / App Router / perf rules (incl. RULE F1) | `docs/agent-rules/03-frontend-nextjs-react.md` |
| API routes, rate limits, admin auth | `docs/agent-rules/04-backend-api-routes.md` |
| DB schema, RLS, migrations, bulk ops, live-DB drift gate | `docs/agent-rules/05-database-supabase.md` |
| Git/commit/branch/secrets | `docs/agent-rules/06-git-github.md` |
| Deploy, cache purge, quotas, bulk engine, creds | `docs/agent-rules/07-deployment-vercel-cloudflare.md` |
| ISR + edge caching (C1–C19) | `docs/agent-rules/08-caching-isr-ssr.md` |
| Stock/payments/cart rules (E1–E7) | `docs/agent-rules/09-ecommerce-pos.md` |
| Media/storage (S1–S12) | `docs/agent-rules/11-storage-images.md` |
| Security / public data lock (SEC1–SEC13) | `docs/agent-rules/32-security-public-data-lock.md` |
| **VPS isolation + storage + cache + gates + PERF** | `docs/agent-rules/36-vps-per-store-isolation.md` |
| Step-by-step provisioning (long form) | `docs/VPS_PER_STORE_SETUP_GUIDE.md` |
| Symptom → cause → fix matrix | `docs/VPS_DEPLOY_RULES.md` |
| New store intake (tokens, permissions) | `docs/CLONE_SETUP_INTAKE.md` |
| Per-store facts (deploy/storage/cache/secrets) | `docs/stores/<store>/{README,DEPLOY,STORAGE,CACHE,SECRETS}.md` |
| Every DB change, dated | `docs/SCHEMA_CHANGE_LOG.md` |

---

## 2. Phase plan (order is mandatory)

| # | Phase | Time | Command / action | Evidence |
|---|---|---|---|---|
| 1 | Contabo VPS + Ubuntu 24.04 | 15–20 min | `npm run vps:provision -- --store=<store>` | IP, hostname, key path written to `env-backups/<store>.env.local` |
| 2 | SSH hardening + UFW + swap + `deploy` user | 10 min | same script / guide §SSH | `sshd -T` (no password, no root), `ufw status` = 22/80/443 |
| 3 | DNS in **this store's own** CF zone | 5 min (+TTL) | A `@`+`www`+`vps`+`img` → VPS, **DNS-only** | `dig +short` shows the VPS IP |
| 4 | Caddy TLS | 5 min | `cd /opt/<store> && ./scripts/switch-caddy.sh` | `openssl s_client` → valid cert for that exact hostname |
| 5 | Docker + blue/green app | 15 min | `./vps-deploy.sh` (blue 3001 / green 3002) | `curl -s '?deep=1'` ok, version = commit |
| 6 | **DB (Supabase, this store's own project)** | 10–20 min | `npm run db:verify -- --store=<store>` → gaps only: `npm run db:sync`, `db:webhooks`, `db:admin`, `db:brand` | `db:verify` green, triggers present, admin login ok |
| 7 | **Security lock** | 5 min | `npm run security:lock` → `npm run security:verify` | SEC13 green |
| 8 | **Media** (choose ONE, §3) | 10 min | disk: `MEDIA_ROOT` + `img.<domain>`; R2: `R2_*` + worker | media URL `200` + `cf-cache-status: HIT` |
| 9 | CF cache rules | 10 min | `npm run stores:sync-cf` (or guide §Cache) | HTML `HIT`, `api.<domain>` = `BYPASS`, purge reaches **only** this zone |
| 10 | Gates + perf | 10 min | `npm run vps:gates -- --store=<store>`, `npm run isolation:verify`, `npm run isolation:fingerprint`, Lighthouse | §5 |
| 11 | Docs + log sync | 5 min | `npm run stores:docs`, update `docs/AGENT-LOG.md`, `docs/SCHEMA_CHANGE_LOG.md` if DB changed | `npm run stores:docs:check` green |

Total: **~1 h 45 min** for a clean store, **~25 min** for a redeploy of an existing one (phases 5, 8-check, 10, 11).

---

## 3. Media decision (one backend per store — never two)

| Backend | When | Rule |
|---|---|---|
| **VPS local disk** → `https://img.<domain>` | media already migrated, or no R2 account; Caddy serves it | VPS-STORAGE1; needs disk + backup cron |
| **Cloudflare R2** → `https://img.<domain>` | default for new stores; zero disk, free egress | S10/S11 + DUAL-TARGET Mode A |
| **Supabase Storage** | **banned** on VPS/Worker stores (legacy Vercel only) | RULE S5 / S10 |

Edge resize is **per store**: `NEXT_PUBLIC_CF_IMAGE_RESIZE=true` only after that zone answers
`200` on `/cdn-cgi/image/width=400,quality=70,format=auto/https://img.<domain>/<file>.webp` (RULE VPS-PERF1).

---

## 4. Deploy paths

| What changed | Deploy |
|---|---|
| App code | `./vps-deploy.sh` (blue/green, rollback `./vps-rollback.sh`) |
| Media only | upload through `app/api/upload-image` (R2) or write to `MEDIA_ROOT` (disk) — no app rebuild |
| DB schema | numbered migration → `npm run db:verify` (file-sync ≠ DB-sync, RULE SYNC4) |
| Cache rules | `npm run stores:sync-cf` → verify `cf-cache-status` per host |
| Env var only | update `env-backups/<store>.env.local` **and** `/opt/<store>/.env`, then rebuild (NEXT_PUBLIC_* are build-time) |

`NEXT_PUBLIC_*` change = full rebuild. Server-side secret change = restart only.

---

## 5. Mandatory test set (definition of done)

```bash
npx tsc --noEmit                      # 0 errors
npm run build                         # must compile
npm run check:setup                   # migrations ↔ master schema ↔ docs stay in sync
npm run db:verify -- --store=<store>   # live DB drift gate
npm run security:verify               # SEC13
npm run isolation:verify              # no cross-store value
npm run isolation:fingerprint         # no foreign brand/host/DB-ref
npm run vps:gates -- --store=<store>   # 10 go-live gates (cert→proxy→smoke→firewall→cache→API bypass)
npm run stores:docs:check             # per-store guides present & current
```

Perf gate (RULE VPS-PERF1) — after deploy, on the live domain:

```bash
curl --compressed -o /dev/null -w '%{size_download}\n' https://www.<domain>/        # ≤ 200 KB
curl -sI 'https://img.<domain>/cdn-cgi/image/width=400,quality=70,format=auto/<f>.webp' | grep -i cf-cache-status   # HIT
npx lighthouse https://www.<domain>/ --form-factor=mobile --only-categories=performance \
  --output=json --output-path=/tmp/lh.json --chrome-flags="--headless=new" --quiet          # LCP<2.5s TBT<500ms <1.5MB
```

Functional smoke: home → category → product → cart → checkout → **order row in DB** → stock deducted → cancel restores stock.

---

## 6. Failure quick-map

| Symptom | Cause | Fix |
|---|---|---|
| `526` / cert error | proxy ON before origin cert | turn proxy OFF, fix cert (phase 4), then ON |
| `403` challenge for bots, fine for users | CF bot fight mode | `npm run cf:protect:store -- --store=<store>` |
| HTML `cf-cache-status: DYNAMIC` | cache rule order / cookie | rule `html-pages` first, `api.<domain>` bypass first |
| Images huge / no resize | `/cdn-cgi/image` unsupported on zone | keep flag off, or enable Transform on that zone |
| Cross-store value found | copied env/zone/bucket | rotate the leaked key, re-run `isolation:verify` |
| DB file ≠ DB live | migration not applied | re-apply the owning migration, never hand-edit |

---

## 7. Non-negotiables

1. One store = one VPS = one `/opt/<store>` = one DB = one media host = one CF zone.
2. No rule body duplicated in this file — link, don't copy (RULE IDX1).
3. Every phase produces evidence in the task/`docs/AGENT-LOG.md`; no evidence = not done.
4. New store → ask intake first. Existing store → diagnose from `env-backups/` + `docs/stores/<store>/` and proceed.
