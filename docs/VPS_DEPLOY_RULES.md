# VPS Deploy Rules — One Store, One Closed Set (deep operational guide)

> Enforcement rules: [36-vps-per-store-isolation.md](agent-rules/36-vps-per-store-isolation.md) (`ISO-HARD1`, `VPS-GATE1`, `VPS-ONE1`…).
> This file is the **how**: exact sequence, exact commands, exact evidence. If the two ever disagree, rule 36 wins and this file is corrected.

---

## 1. The principle

A store is a **closed set**. Every dimension below belongs to exactly one store and must never be reused by another:

| Dimension | Canonical key(s) in `env-backups/<store>.env.local` | What breaks if shared |
|---|---|---|
| Compute | `VPS_HOST`, `VPS_APP_DIR`, `VPS_APP_PORT_BLUE/GREEN` | one store's code served on another's domain |
| Database | `SUPABASE_PROJECT_REF`, `NEXT_PUBLIC_SUPABASE_URL` | orders/stock/customers written to the wrong store |
| Storage | `R2_IMAGES_BUCKET`, `MEDIA_ROOT`, `MEDIA_PUBLIC_BASE` | broken or leaked product images |
| Cache | `NEXT_INC_CACHE_R2_BUCKET`, per-zone CF cache rules | stale HTML of store A served on store B |
| Edge | `CLOUDFLARE_ZONE_ID`, Worker script + routes + bindings | wrong **brand** served on the domain |
| Counts/metrics | `page_views`, `orders`, analytics, `store_settings` | revenue/traffic attributed to the wrong store |

**Rule of thumb:** if you cannot answer "which store does this value belong to?" before typing a command, stop — that is exactly how mix-ups happen.

---

## 2. Golden sequence for a new clone (never reorder)

```bash
# 0. Intake — one store at a time, confirm target host & intended mode
#    (Standard: CF Workers + Supabase DB/Auth only + R2 media, or Legacy Vercel)

# 1. Credentials live in ONE place, per store
env-backups/<store>.env.local      # zone id, CF token, VPS key path, DB ref, buckets

# 2. Provision the VPS (own server, own /opt/<store>, own key, own DB)
npm run isolation:verify -- --store=<store>   # pre-flight: nothing borrowed

# 3. Schema + admin + brand  → idempotent clone setup
npm run clone:setup -- --store=<store> --deploy --yes

# 4. TLS at origin BEFORE any proxy change
#    Caddy auto-TLS or CF Origin Cert must be valid for apex, www, img, api
curl --resolve www.<domain>:443:<vps-ip> https://www.<domain>/ -o /dev/null   # NO -k flag

# 5. Only then flip Cloudflare proxy ON (apex, www, img, api)
#    then purge cache, then verify brand + cache HIT

# 6. Lock the origin (firewall + SSH) — after proxy works, never before
#    80/443 = Cloudflare ranges only; SSH key-only + fail2ban

# 7. Run the gates (section 3) — paste the output in the task/AGENT-LOG

# 8. Isolation proof
npm run isolation:fingerprint
```

**Why this order:** cert → proxy → smoke → firewall. Firewall first = site dark. Proxy first = 526 errors and mixed caches.

---

## 3. The 10 go-live gates (evidence required)

Run: `npm run vps:gates -- --store=<store> --ssh`

| Gate | Passes when | Evidence |
|---|---|---|
| G1 proxy ON | apex/www/img resolve to Cloudflare IPs | `dig +short @1.1.1.1 A <host>` |
| G2 origin hidden | VPS `:80` and `:443` unreachable from internet | `nc -z <vps-ip> 443` → timeout |
| G3 TLS | `ssl=strict`, `min_tls_version=1.2`, `always_use_https=on`, origin cert valid per host | CF settings API + curl without `-k` |
| G4 SSH | `passwordauthentication no`, `permitrootlogin prohibit-password`, fail2ban active | `sshd -T \| grep -E '^(passwordauthentication\|permitrootlogin)'` |
| G5 firewall | ≥ 20 CF ranges on 80/443, no `ALLOW Anywhere` on 80/443 | `ufw status \| grep -c '80,443'` |
| G6 smoke | `/`, `/shop`, `/admin` (3xx), `/robots.txt`, `/sitemap.xml`, `/api/health` all good | one curl per path |
| G7 cache | `cf-cache-status: HIT` on HTML **and** on an `img.<domain>` asset | 2nd request headers |
| G8 api bypass | `api.<domain>` (Supabase proxy) returns `cf-cache-status: BYPASS` | cache rule `bypass-api-host` first in ruleset |
| G9 no leak | no `x-powered-by`, staging host not indexable | `curl -sI` |
| G10 speed | homepage TTFB < 1000 ms from PK | `curl -w '%{time_starttransfer}'` |

Plus **ISO-HARD1 worker ownership**: either no Worker routes, or every script must be built from that store's own env. A Worker bundle containing another store's `SUPABASE_PROJECT_REF` is a **deploy abort**.

---

## 4. Hard prohibitions (never, no exceptions)

1. **Never** route a Worker built from another store's source. Grep the bundle for the foreign DB ref first; if present → delete the script, do not route.
2. **Never** keep a stale mixed Worker "for later" — it is a live landmine.
3. **Never** proxy a hostname before its origin cert is valid for that exact name.
4. **Never** `ufw enable` before Cloudflare ranges are allowed (lockout / dark site).
5. **Never** reuse a Supabase storage URL from another store in product rows (RULE S12) — migrate the asset.
6. **Never** copy `store_settings` rows across stores (footers, social handles, OG copy carry the old brand).
7. **Never** share SSH keys, CF tokens, buckets, cache prefixes, DB refs, ports or `/opt/<store>` dirs.
8. **Never** touch a second store inside the same deploy step for big changes (RULE ROLLOUT1: one store at a time, verified).
9. **Never** declare "done" from a 200 status alone — brand, DB ref and cache state must be proven.

---

## 5. Symptom → cause → fix matrix (real incidents)

| Symptom | Real cause | Fix |
|---|---|---|
| Store shows **another brand's** homepage, `/shop` is correct | mixed Worker routed to `www.*` (bundle had other store's DB) | delete routes → delete mixed script → purge cache → verify title/brand |
| Same HTML brand after purge, origin correct when curled from VPS | CF served cached object | `purge_everything` for that zone only, then re-check `cf-cache-status` |
| `cf-cache-status: MISS` forever on HTML | origin sending `s-maxage=2` (stale ISR) / `no-store` | warm once, verify origin `cache-control`, check cache rule match |
| All paths 403 with `cf-mitigated: challenge` | WAF/Bot Fight challenge | Security Level medium, disable challenge for normal traffic |
| Site timeout after proxy change | DNS TTL still handing out old origin IP (now firewalled) | wait TTL (≤300s), flush local cache, verify authoritative NS answer |
| `526 Invalid SSL` | origin cert missing for that hostname | issue cert (Caddy auto-TLS / CF Origin Cert) before proxy |
| `cf-cache-status: HIT` on Supabase API | no `bypass-api-host` rule | add `cache:false` rule for `api.<domain>` first |

---

## 6. Verification commands (copy-paste)

```bash
# per store
node scripts/verify-vps-gates.mjs --store=<store> --ssh
node scripts/verify-store-fingerprint.mjs              # all stores
npm run isolation:verify                              # repo-level isolation
npm run check:setup                                   # migrations/env/docs sync gate

# quick live fingerprint
curl -s https://www.<domain>/ | grep -oE '<title>[^<]*'            # own brand only
curl -sI https://www.<domain>/ | grep -iE 'cf-cache-status|age:'
curl -sI https://<vps-ip>/ -k --max-time 6                         # must timeout (G2)
```

---

## 7. Definition of done (VPS task)

- [ ] `--store=<slug>` explicit; that store's env read first
- [ ] No value from another store referenced anywhere
- [ ] All 12 gate lines green, output pasted
- [ ] `npm run isolation:fingerprint` PASS
- [ ] Checkout → order row in **that** DB; media 200 from **that** `img.<domain>`
- [ ] `docs/AGENT-LOG.md` + `docs/stores/<store>/` updated in the same task
