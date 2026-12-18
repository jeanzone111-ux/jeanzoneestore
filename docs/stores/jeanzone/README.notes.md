### Current status (2026-12-15)

| Item | State |
|---|---|
| VPS | Contabo `Cloud VPS 6 NVMe` · Ubuntu 24.04.5 · 6 vCPU / 11 GB / 96 GB · Docker 29 · Caddy 2.11 · UFW 22/80/443 · fail2ban · 2 GB swap |
| Filesystem | `/opt/jeanzone/{store.conf,vps-deploy.sh,vps-rollback.sh,scripts/switch-caddy.sh,static-archive,image-cache,media}` |
| DNS (this store's own zone) | `www.jeanzon.com` + `jeanzon.com` → VPS (DNS-only) · `vps.` / `img.` / `api.` → VPS (DNS-only) |
| TLS | Caddy + ZeroSSL RSA2048 per host; apex 301 → `www` |
| App | blue-green, live on **green (3002)**, commit `65076be`, health `deep=1` ok |
| Media | Supabase Storage → `/opt/jeanzone/media/product-images` (57 files) · DB URLs rewritten by `deploy/migrations/jeanzone/20261215_media_urls_supabase_to_vps.sql` · uploads now return `storage: "disk"` |
| Secret isolation | `REVALIDATE_SECRET` rotated to a jeanzone-only value (`npm run isolation:verify` no longer lists jeanzone) |
| Rollback | Vercel project `jeanzoneestore` untouched — revert the two DNS records to Vercel if the VPS fails; `vps-rollback.sh` for app versions |

- Verified deploy reference: `65076be` → Jeanzone VPS Deploy workflow success (2026-12-17), `/api/health?deep=1` ok with `db: ok`, media 200 on `img.jeanzon.com`.

- Verified deploy reference: `bd436e6` → Jeanzone VPS Deploy workflow success (2026-12-17, run `50132631504`), `/api/health?deep=1` reports commit `bd436e6` with `db: ok`, smoke `200` on `/`, `/shop`, `/cart`, `/admin/login`, targeted purge + ISR revalidate ok.

- Verified deploy reference: `c16e3c0` → Jeanzone VPS Deploy workflow success (2026-12-18, run `50279488299`), `/api/health?deep=1` reports commit `c16e3c0` with `db: ok`, smoke `200` on `/`, `/shop`, `/cart`, `/track-order`, `/admin/login`, targeted purge + ISR revalidate ok.

### Pending for this store

- [ ] Place one real test order end-to-end on the live domain (checkout → order row → WhatsApp link)
- [x] Daily `/opt/jeanzone/media` backup job → `/etc/cron.d/jeanzone-media-backup`, 03:15, 7-day retention in `/opt/jeanzone/backups`
- [ ] Daily DB backup: needs the project DB password (or Supabase automated backups) — `DATABASE_URL` still empty in this store's env
- [ ] Cloudflare edge rules only if this zone is switched to proxied (today it is deliberately DNS-only, same as the flagship)
- [ ] Google Search Console / sitemap submission for the new host
- Verified deploy reference: `1986ac0` → Jeanzone VPS Deploy workflow success (2026-12-18, run `50292073539`), `/api/health?deep=1` reports commit `1986ac0` with `db: ok`, smoke `200` on `/`, `/shop`, `/cart`, `/track-order`, `/admin/login`, targeted purge + ISR revalidate ok — filtered Orders prev/next, native Quick View header/swipe, visible working pull-to-refresh.
