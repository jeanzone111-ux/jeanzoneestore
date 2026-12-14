# VPS Per-Store Setup Guide — Contabo Cloud VPS · Docker · Caddy · Blue-Green

**Rule of record:** [`docs/agent-rules/36-vps-per-store-isolation.md`](agent-rules/36-vps-per-store-isolation.md) (RULE VPS-ONE1 … VPS-DOC1).
**This guide is the runbook.** Rules say *what is forbidden*; this file says *what to type*.

> Golden rule: **one store → one VPS → one directory → one env file → one SSH key → one database → one media root.** No sharing, no "temporary" co-hosting, no borrowed keys.

---

## 1. What you need before starting (checklist)

### 1.1 From Contabo (per new server)

| Item | Where it comes from | Notes |
|---|---|---|
| Order ID | order confirmation page / email | e.g. `Order ID: 15829408` |
| Payment cleared | `my.contabo.com/pending_orders` | provisioning is **on hold** until paid |
| Instance name + IP | `Compute → VPS → All instances` | appears only after provisioning |
| Region | order page | India/Singapore ≈ 40–70 ms to Pakistan, UK ≈ 150 ms |
| Root password / cloud-init key | first email after provisioning | first login only |
| Snapshots | panel → instance → Snapshots | plan-dependent (2 on Cloud VPS 6) |

**Provisioning time:** VPS ≈ **30 minutes** (up to **3 h** exceptional) · Dedicated ≈ **48 h** (working days). Do nothing until the "your server is ready" email arrives.

### 1.2 Per-store values (must exist before any command)

| Key | Purpose |
|---|---|
| `<store>` slug | lowercase, matches `env-backups/<store>.env.local` |
| Primary + `www` domain, `img.<domain>`, optional `api.<domain>` | Caddy site blocks + DNS |
| Own Cloudflare zone + API token | DNS + cache rules + purge |
| Own Supabase project URL + anon + service role | database + auth |
| Own GitHub repo + PAT (`repo` + `workflow` scope) | deploy pipeline |
| Own deploy SSH key pair | `~/.ssh/<store>_vps_ed25519` |
| WhatsApp / store settings | seeded later from admin, not from docs |

Store the values **only** in `env-backups/<store>.env.local` (chmod 600). Never in docs, chat, or code.

### 1.3 Where each credential comes from (authoritative map)

| Credential | Where to get it | Scope / notes |
|---|---|---|
| **VPS root password** | Contabo **login email** ("password: as chosen by you during order process"); forgotten → panel **VPS → More → Reset password**, or VNC console | first login only — immediately replaced by the store's SSH key |
| **Root access without any password** (fastest, recommended) | panel → **Compute → VPS → <instance> → More → Reset password** → switch to the **`SSH-Key`** tab → paste the store's `VPS_DEPLOY_PUBKEY` → **Apply** | password-free cutover; `root` gets the key, then install it for `deploy` and set `PermitRootLogin prohibit-password` |
| **Store SSH key pair** | generated locally: `node scripts/gen-ssh-key.mjs --out ~/.ssh/<store>_vps_ed25519` (`ssh-keygen` fails in sandboxes without a passwd entry) | one key per store, pubkey → `/home/deploy/.ssh/authorized_keys` |
| **Contabo customer/order id** | order + login emails, panel header | registry only (`VPS_CUSTOMER_ID`, `VPS_ORDER_ID`) |
| **VPS IP / IPv6** | provisioning email + `Compute → VPS → All instances` | `VPS_HOST`, `VPS_IPV6_SUBNET` |
| **Cloudflare API token** | dash.cloudflare.com → My Profile → **API Tokens** → Create (Zone:Edit + Cache Purge for that zone) | one token per store where possible (`CLOUDFLARE_API_TOKEN`) |
| **Cloudflare zone id** | zone Overview → right sidebar **Zone ID** | `CLOUDFLARE_ZONE_ID` (must be unique per store) |
| **R2 credentials (Mode A only)** | R2 → **Manage R2 API Tokens** (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), bucket + public base | per-store bucket |
| **Supabase URL / anon / service-role** | project → Settings → **API** | per-store project; service-role stays server-side |
| **Supabase management token** | supabase.com/dashboard/account/tokens | optional, automation only |
| **GitHub PAT** | GitHub → Settings → Developer settings → **Personal access tokens** (`repo` + `workflow` for pipeline edits) | one repo per store |
| **Vercel token / project** | Vercel → Account Settings → **Tokens**; project → Settings → General for project name/id | Mode B only |
| **GHCR read token** | GitHub → PAT with `read:packages` (falls back to `GITHUB_TOKEN`) | stored as the repo's `GHCR_READ_TOKEN` secret |
| **`REVALIDATE_SECRET`** | generated per store (`openssl rand -hex 32`) | **must be unique per store**; caller = that store's Supabase trigger/webhook |
| **WhatsApp / Meta / Gemini** | Meta Business settings / Google AI Studio | share only if explicitly intended |

**Rule:** a value that exists in the panel of a *different* store is not a shortcut — it is a mix-up (RULE ISO-ALL1).

### 1.4 Complete env block (every store, same keys, different values)

Copy this block into `env-backups/<store>.env.local` and fill it from that store's own panels. `npm run isolation:verify` must be green afterwards.

```ini
# --- identity / host ---
VPS_PROVIDER=contabo
VPS_CUSTOMER_ID=            # account-level (may match across stores)
VPS_ORDER_ID=               # this instance's order
VPS_HOST=                   # this instance's IP
VPS_IPV6_SUBNET=            # this instance's /64
VPS_REGION=
VPS_USER=deploy
VPS_PORT=22
VPS_ADMIN_SSH_KEY_PATH=~/.ssh/<store>_vps_ed25519
VPS_SSH_KEY_PATH=~/.ssh/<store>_vps_ed25519
VPS_DEPLOY_PUBKEY="ssh-ed25519 AAAA… <store>-vps"
VPS_APP_DIR=/opt/<store>
VPS_DOMAIN=www.<domain>
VPS_STAGING_HOST=vps.<domain>
VPS_MEDIA_DIR=/opt/<store>/media
VPS_MEDIA_PUBLIC_BASE=https://img.<domain>
VPS_APP_PORT_BLUE=3001
VPS_APP_PORT_GREEN=3002

# --- media backend (VPS mode = disk, never Supabase/R2) ---
MEDIA_ROOT=/var/lib/<store>/media        # container path (host: /opt/<store>/media)
MEDIA_PUBLIC_BASE=https://img.<domain>
NEXT_PUBLIC_MEDIA_PUBLIC_BASE=https://img.<domain>
NEXT_OUTPUT_STANDALONE=true

# --- first login only (delete once the key works) ---
VPS_ROOT_PASSWORD=
```

Flagship differences are **values only** (UK host, `/opt/totvogue`, R2 enabled) — never structure. A store on Mode A (Worker) omits `MEDIA_*` and uses its own R2 bucket instead.


---

## 2. Per-store inventory matrix (keep this table honest)

| Store | VPS | Region | App dir | Ports | Media root | Container names | Domain set | Status |
|---|---|---|---|---|---|---|---|---|
| `totvogue` | see `env-backups/totvogue.env.local` | UK | `/opt/totvogue` | 3001/3002 | `/opt/totvogue/media` (R2 today) | `totvogue-blue/green` | `www.totvogue.pk`, `img.totvogue.pk` | live |
| `jeanzone` | see `env-backups/jeanzone.env.local` | hub-europe | `/opt/jeanzone` | 3001/3002 | `/opt/jeanzone/media` → `img.jeanzon.com` | `jeanzone-blue/green` | `www.jeanzon.com`, `img.jeanzon.com`, `api.jeanzon.com` | **live** (media on disk) |
| new store | _pending order_ | India/Singapore | `/opt/<store>` | 3001/3002 | `/opt/<store>/media` | `<store>-blue/green` | `<domain>`, `img.<domain>` | **payment pending** |

Ports may repeat **across** servers. They must never repeat **inside** one server (blue on 3001, green on 3002, bound to `127.0.0.1`).

> Never copy a host/IP/dir from one row into another. The authoritative values are always that store's `env-backups/<store>.env.local` (RULE ISO-ALL1).

> Right now (2026-12) **two** instances exist in the Contabo account (`totvogue` live, `jeanzone` provisioning) plus one older order (`15829408`) **awaiting payment** — until an order provisions, no work on that store may start (RULE VPS-PROVISION1). Same account ≠ same access: each instance has its own root password/key, and the flagship's credentials never open another box.

---

## 3. Step 1 — Provision & harden the box (once per store)

### 3.0 First access (pick ONE, in this order)

**A. Panel SSH-key reset — fastest, no password at all (recommended)**

1. Read the pubkey from the store's env: `grep '^VPS_DEPLOY_PUBKEY=' env-backups/<store>.env.local`
2. Contabo panel → **Compute → VPS** → the store's instance → **More ▼ → Reset password**
3. In the dialog switch to the **`SSH-Key`** tab (the `Password` tab rejects weak values with a red `✖` — that dialog does **not** validate the key tab)
4. Paste the **whole** `ssh-ed25519 AAAA… <comment>` line → **Apply**
5. Verify from here (never with the broken local `ssh` binary):
   `node scripts/vps-exec.mjs --store=<store> --root --cmd="whoami; uname -srm"`

**B. VNC console** — open the instance console, log in as `root`, then:

```sh
mkdir -p /root/.ssh && chmod 700 /root/.ssh
echo '<VPS_DEPLOY_PUBKEY>' >> /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys
```

**C. Password reset** — only if A/B are impossible: reset in the panel, put it in `VPS_ROOT_PASSWORD`, connect, then **delete that line** the moment the key works.

> The panel's account password (My Account → Access & Security) is **not** a server password and resetting it changes nothing on the box. A password that shows `✖` was never applied — do not keep retrying it.


Run as `root` on the **new** box only. The shipped `deploy/vps-setup.sh` is written for the flagship (`/opt/totvogue`, `totvogue-*` Caddy imports) — **template it for `<store>` first**, then run:

```bash
# 0) generate the store's own key (never reuse another store's key)
ssh-keygen -t ed25519 -C "<store>-vps" -f ~/.ssh/<store>_vps_ed25519 -N ""

# 1) first login with the root password from Contabo's email
ssh root@<ip>

# 2) read the store slug + pubkey, then run the templated setup
#    (Docker, Caddy, UFW 22/80/443, fail2ban, 2 GB swap, deploy user, dirs)
bash vps-setup.sh "$(cat ~/.ssh/<store>_vps_ed25519.pub)"
```

After it finishes, verify:

```bash
id deploy && docker --version && caddy version
ufw status | head -5            # 22, 80, 443 allowed
swapon --show                   # /swapfile 2G
ls -la /opt/<store>             # static-archive, media, image-cache
```

Harden SSH (password login off, root login key-only) **after** confirming the `deploy` key works:

```bash
ssh -i ~/.ssh/<store>_vps_ed25519 deploy@<ip> 'echo OK'
```

---

## 4. Step 2 — Directory + environment layout (per store)

```text
/opt/<store>/
├── .env                  # 0640 root:deploy — ALL secrets for this store only
├── active_color          # blue | green
├── static-archive/       # old _next/static chunks (open browser tabs keep working)
├── image-cache/          # derived/optimized media variants (1001:1001)
├── media/                # PUBLIC uploads, WebP only  (img.<domain> root)
│   └── <bucket>/<yyyymm>/<file>.webp
├── scripts/              # deploy/rollback/switch helpers for THIS store
├── vps-deploy.sh
├── vps-rollback.sh
└── switch-caddy.sh
```

`.env` key groups (names only — never commit values):

```text
NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_BRAND_NAME, NEXT_PUBLIC_SUPABASE_URL,
NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
REVALIDATE_SECRET, NEXT_PUBLIC_SUPABASE_PROXY_URL (optional),
MEDIA_ROOT=/var/lib/<store>/media, MEDIA_PUBLIC_BASE=https://img.<domain>,
MEDIA_MAX_UPLOAD_MB=12, R2_UPLOAD_ENABLED=false   # VPS mode: disk, not R2/Supabase
```

Rules for `.env`:

1. One file per store, per server. No symlinks, no shared "common.env".
2. `chmod 640`, owner `root:deploy`. Containers read it via `--env-file`.
3. Changing a secret = change it in `env-backups/<store>.env.local`, on the box, and in CI — same session.

---

## 5. Step 3 — Caddy site blocks (TLS, static, media, admin no-store)

The structure is identical for every store; only names change. Place these imports in `/etc/caddy/`:

```caddyfile
# /etc/caddy/<store>-app-proxy.caddy     — written by switch-caddy.sh
reverse_proxy 127.0.0.1:3001

# /etc/caddy/<store>-static-proxy.caddy  — active container, archive fallback
reverse_proxy 127.0.0.1:3001
```

Site block shape:

```caddyfile
<domain> {
    redir https://www.<domain>{uri} permanent
}

(<store>_app) {
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        X-Frame-Options "SAMEORIGIN"
        -Server
    }
    @admin path /admin /admin/* /api/admin/*
    header @admin {
        X-Robots-Tag "noindex, nofollow, noarchive, nosnippet"
        Cache-Control "no-store, no-cache, must-revalidate"
    }
    handle /_next/static/* {
        import /etc/caddy/<store>-static-proxy.caddy
    }
    handle {
        import /etc/caddy/<store>-app-proxy.caddy
    }
}

www.<domain> { import <store>_app }

# Media: served by Caddy directly from disk (never through Next.js)
img.<domain> {
    encode zstd gzip
    header {
        Cache-Control "public, max-age=31536000, immutable"
        Access-Control-Allow-Origin "*"
        X-Content-Type-Options "nosniff"
        -Server
    }
    root * /opt/<store>/media
    file_server
}
```

Notes:

- `acme_ca` + `key_type rsa2048` (as in the flagship Caddyfile) keeps older Android devices trusting HTTPS.
- Admin paths are `no-store` and `noindex` at the proxy layer too (defence in depth, RULE F6).
- If the store fronts Supabase through `api.<domain>`, add a `reverse_proxy https://<project>.supabase.co` block with `no-store` — per store, never shared.

---

## 6. Step 4 — Blue-green deploy pipeline (per repo, repo-guarded)

1. `Dockerfile` builds Next.js `standalone` output; image tagged with the commit SHA.
2. GitHub Actions workflow: repo-guarded (`if: github.repository == '<owner>/<repo>'`), builds + pushes `ghcr.io/<owner>/<repo>:<sha>` and `:latest`.
3. CI SSHes with **that store's** `VPS_SSH_KEY` to **that store's** `VPS_HOST` and runs `/opt/<store>/vps-deploy.sh <image> <smoke_host>`.
4. Deploy script contract (same for every store):
   - flock `/tmp/<store>-deploy.lock` → one deploy at a time
   - detect `active_color` → start the opposite container on 3001/3002
   - health loop on `/api/health?deep=1`
   - pre-switch smoke: `/`, `/shop`, `/api/search/catalog`
   - archive previous `_next/static` → `/opt/<store>/static-archive`
   - rewrite `/etc/caddy/<store>-app-proxy.caddy` → `caddy reload` (zero-downtime)
   - post-switch smoke on the public host; on failure revert the proxy and keep the old container
5. Rollback: `/opt/<store>/vps-rollback.sh <previous-image-sha> <smoke_host>`.
6. Never edit or delete a workflow to make one store behave differently — use the repo guard (RULE DEPLOY-INFRA1). Never carry one store's token to another repo (RULE DEPLOY-CRED1 / VPS-CRED1).

---

## 7. Step 5 — Media storage on the VPS (replaces Supabase Storage / R2)

### 7.1 Design

- Uploads land on the **store's own disk** at `/opt/<store>/media/<bucket>/<yyyymm>/<file>.webp`.
- The app container mounts it: `-v /opt/<store>/media:/var/lib/<store>/media:rw`.
- Public URL: `https://img.<domain>/<bucket>/<yyyymm>/<file>.webp` → Caddy `file_server` (1-year immutable). No Node, no S3, no Supabase Storage in the request path.
- Uploads still run through `/api/upload-image` for compression (Sharp → WebP ≤ 80 KB), then write to `MEDIA_ROOT`. If the write fails, return an error — **never** fall back to Supabase Storage (RULE S10/S11).

### 7.2 Migration from Supabase Storage (for a store already using buckets)

1. **Inventory first:** list every bucket/object referenced by DB (`products.images`, banners, categories, media library). Export a manifest `path → size → url`.
2. **Copy:** `supabase storage download` (service role) → `rsync` to `/opt/<store>/media/<bucket>/…` preserving folder structure.
3. **Verify:** file count + per-file byte equality; sample 20 URLs over HTTPS.
4. **Rewrite:** one atomic DB update replacing `…/storage/v1/object/public/product-images/` with `https://img.<domain>/product-images/` (single SQL per column, no row-by-row loop — RULE D21). Keep a backup table/snapshot first.
5. **Dual-write window:** uploads write to disk; reads resolve both old and new URLs during the transition.
6. **Purge + verify:** purge edge cache for affected URLs, then verify product cards, admin thumbnails, OG images, cart thumbnails, and WhatsApp message image links.
7. **Decommission:** only after a week of clean logs, revoke the old bucket writes. Never delete source objects until the snapshot is confirmed restorable.

### 7.3 Disk sizing

| Content | Rough footprint |
|---|---|
| 5,000 products × 4 images @ ~60 KB | ~1.2 GB |
| media cache variants (1.5×) | ~2 GB |
| Next `.next` + Docker images + static archive | ~8–12 GB |
| OS + logs | ~6 GB |

100 GB NVMe comfortably holds one store's media for years; monitor with `df -h /opt/<store>` and alert at 80%.

---

## 8. Step 6 — Cache architecture (identical to the flagship, isolated per store)

1. **Next ISR:** page `revalidate` values as configured; `/api/revalidate` triggers come from **this store's** Supabase DB triggers with **this store's** `REVALIDATE_SECRET`.
2. **Static chunks:** Caddy serves `/_next/static/*` from the active container with `/opt/<store>/static-archive` fallback so live tabs never 404 mid-deploy.
3. **Cloudflare:** the store's own zone runs the shared cache-rule generator (`scripts/lib/cf-cache-rules.js` → `html-pages` 30 days by design, images immutable, admin bypass). One rule source, per-zone application.
4. **On-disk Next cache:** container persists `.next/cache` for ISR/data cache; rebuilds warm it during the smoke phase.
5. **Targets:** storefront HTML `x-nextjs-cache: HIT`, TTFB < 400 ms at the edge, `img.<domain>` `cf-cache-status: HIT`, purge latency < 5 s.
6. **Isolation:** a purge for store A must use store A's domain + zone token. Cross-store purge is a production incident.

---

## 9. Step 7 — Backups, monitoring, ops

| Concern | Action |
|---|---|
| Snapshots | enable the plan's snapshots; take one **before** DNS cutover and before any media migration |
| Media backup | nightly `rsync -a --delete /opt/<store>/media/ <offsite>:/backups/<store>/media/` (+ weekly archive) |
| DB backup | Supabase PITR / daily dump per project |
| Logs | Docker json-file capped (20 MB × 5) — already in `daemon.json` |
| Monitoring | `/api/health?deep=1` polled externally; disk > 80 %, memory > 85 %, container restarts, Caddy 5xx |
| Alerts | one channel per store; alert text names the store so on-call never guesses the box |
| Rollback drill | run one rollback on the staging hostname after the first deploy |

---

## 10. Verification gates (must pass before DNS cutover / `GO CUTOVER`)

1. **Storefront SSR:** `/`, `/shop`, a category page, a product page → 200 + correct brand.
2. **Admin:** login works, settings mutation persists, admin responses are `no-store`.
3. **Checkout:** add to cart → city/phone validation → place order → row in `orders` + `order_items`, stock decremented.
4. **WhatsApp:** order message opens with correct items/total/address.
5. **Media:** uploaded image returns 200 from `img.<domain>` with `cache-control: immutable`, `cf-cache-status: HIT`.
6. **Cache:** HTML `x-nextjs-cache: HIT`, purge for this store succeeds and does not touch any other zone.
7. **Isolation proof:** `docker ps` shows only `<store>-blue/green`; `ls /opt` shows only expected dirs; no other store's key/secret/env is present on the box.

---

## 11. Troubleshooting matrix

| Symptom | Cause | Fix |
|---|---|---|
| Deploy job "Authentication error" from Cloudflare/Wrangler | ambient token from another store | inject `<store>` token explicitly (RULE DEPLOY-CRED1) |
| Deploy SSH "permission denied" | wrong key / wrong user / IP changed | re-check `env-backups/<store>.env.local`, re-add pubkey to `/home/deploy/.ssh/authorized_keys` |
| New container unhealthy, old still live | app crash / missing env | `docker logs <store>-<colour> --tail 100`, fix env, redeploy (old stays live) |
| Images 404 after deploy | media root not mounted, or URL host mismatch | check `-v /opt/<store>/media:…`, `MEDIA_PUBLIC_BASE`, Caddy `root` |
| Images 403/500 | permissions | `chown -R 1001:1001 /opt/<store>/media`, dirs `755` |
| Site 502 | both Caddy imports point at a stopped container | `cat /etc/caddy/<store>-app-proxy.caddy`, start the correct container, `caddy reload` |
| Cache serves stale HTML | purge did not run | check trigger → `/api/revalidate` with store's secret, then purge zone |
| Disk full | no cleanup of Docker images/archives | `docker image prune -af --filter "until=168h"`, trim `static-archive` to last 2 builds |
| Two stores on one box (found later) | planning mistake | plan a split: new VPS → clone dir shape → DNS cutover per store; never leave it shared |

---

## 12. Pending work register (update as work lands)

| Store | Item | State | Blocked on |
|---|---|---|---|
| jeanzone (`15829699`) | root access → key install → harden | **done** (key-only root, `deploy` user, sudo limited) | — |
| jeanzone | setup: Docker/Caddy/UFW/swap/deploy user + `/opt/jeanzone` | **done** | — |
| jeanzone | repo-guarded workflow + secrets (own SSH key + GHCR) | **done** (`.github/workflows/jeanzone-vps-deploy.yml`, 12 secrets) | — |
| jeanzone | media on disk `/opt/jeanzone/media` + `img.jeanzon.com` Caddy | **done** (57 files, 2.7 MB, HTTP 200) | — |
| jeanzone | Supabase Storage → VPS disk migration (7-step, guide §7) | **done** (files + DB URLs; uploads return `storage: "disk"`) | — |
| jeanzone | cache stack + CF rules on own zone + verification | **done** (ISR + Caddy static archive; zone stays DNS-only by design) | — |
| jeanzone | unique `REVALIDATE_SECRET` | **done** (rotated; `isolation:verify` clean for jeanzone) | — |
| jeanzone | live checkout test order + daily backup job | **pending** | user smoke test / backup target |
| **all stores** | `REVALIDATE_SECRET` unique per store (currently shared — `npm run isolation:verify` fails) | **open** | per-store rotation window (DB trigger + env + purge) |
| new store | payment → provisioning | **payment pending** | Contabo payment (`pending_orders`) |
| new store | setup: Docker/Caddy/UFW/swap/deploy user | waiting | server IP + first email |
| new store | repo workflow + secrets (repo-guarded) | waiting | server IP + own SSH key |
| new store | media root + `img.<domain>` Caddy block | waiting | DNS zone + server |
| new store | cache rules (own zone) + ISR verification | waiting | live host |

Each line closes only with evidence (command output / HTTP header / DB row), logged in `docs/AGENT-LOG.md`.

---

## 13. Copy-paste quick reference

```bash
# connect (per store)
ssh -i ~/.ssh/<store>_vps_ed25519 deploy@<ip>

# what is running (must only belong to this store)
docker ps --format '{{.Names}}\t{{.Ports}}\t{{.Status}}'
cat /opt/<store>/active_color

# deploy (normally via CI)
/opt/<store>/vps-deploy.sh ghcr.io/<owner>/<repo>:<sha> https://<domain>

# rollback
/opt/<store>/vps-rollback.sh ghcr.io/<owner>/<repo>:<previous-sha> https://<domain>

# verify live
curl -sI https://<domain>/ | grep -iE 'http/|cache-control|x-nextjs-cache'
curl -sI https://img.<domain>/<bucket>/<file>.webp | grep -iE 'http/|cache-control|cf-cache-status'
curl -fsS https://<domain>/api/health?deep=1

# disk / memory
df -h /opt/<store>; free -h
```
