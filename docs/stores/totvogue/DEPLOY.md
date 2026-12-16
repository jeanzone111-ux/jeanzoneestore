# totvogue — deploy

| Item | Value |
|---|---|
| Target | VPS (Contabo) |
| Repository | totvoguepk-bot/zaynahsestore-tv |
| Workflow | `.github/workflows/vps-deploy.yml` (repo-guarded) |
| VPS host | 80.190.84.110 |
| VPS user | deploy (port 22) |
| App dir | /opt/totvogue |
| Blue / green ports | 3001 / 3002 |
| Staging host | vps.totvogue.pk |
| Live host | www.totvogue.pk |
| Smoke host | https://vps.totvogue.pk |

## Pipeline

1. Push to the store's own repo/branch → workflow builds the Docker image → pushes to GHCR under **that repo's** namespace.
2. Workflow SSHes in with **this store's** key and runs `/opt/totvogue/vps-deploy.sh <image:tag>`.
3. Script: pull → start idle colour → `/api/health?deep=1` → smoke (`/`, `/shop`, `/api/search/catalog`) → switch Caddy → stop old colour → warm pages.
4. Rollback: `/opt/totvogue/vps-rollback.sh` (uses `previous_image`), or pass an explicit image tag.
5. After a green deploy: `npm run stores:purge -- --store=totvogue` (this zone + ISR only).

## Required repository secrets (this repo only)

`VPS_HOST`, `VPS_USER`, `VPS_PORT`, `VPS_SSH_KEY`, `GHCR_READ_TOKEN`, plus the `NEXT_PUBLIC_*` build args.
Never reuse another store's key or token.

## Verification gates

- [ ] `/api/health?deep=1` returns ok
- [ ] `/`, `/shop`, `/category/*` 200 and render this store's brand
- [ ] admin login works; admin is `no-store`/noindex
- [ ] checkout → order row lands in **this** Supabase project
- [ ] WhatsApp order link opens with this store's number
- [ ] media URL returns 200 from https://img.totvogue.pk
- [ ] cache purge reaches this zone only

## Store-specific notes

- Verified deploy reference: `65076be` → TotVogue VPS Deploy workflow success (2026-12-17), blue/green active container `65076be`, `/api/health?deep=1` ok with `db: ok`, media 200 on `img.totvogue.pk`.
- Live production traffic is served by this store's own VPS (`/opt/totvogue`, blue/green 3001/3002) behind Cloudflare; no Cloudflare Worker route/script is attached to the zone (only `totvogue-media` R2 worker exists).

> Appended from `DEPLOY.notes.md` — edit that file, not this section.
