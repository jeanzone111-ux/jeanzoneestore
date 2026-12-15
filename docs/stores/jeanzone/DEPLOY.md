# jeanzone — deploy

| Item | Value |
|---|---|
| Target | VPS (Contabo) |
| Repository | jeanzone111-ux/jeanzoneestore |
| Workflow | `.github/workflows/jeanzone-vps-deploy.yml` (repo-guarded) |
| VPS host | 169.58.16.139 |
| VPS user | deploy (port 22) |
| App dir | /opt/jeanzone |
| Blue / green ports | 3001 / 3002 |
| Staging host | vps.jeanzon.com |
| Live host | www.jeanzon.com |
| Smoke host | https://vps.jeanzon.com |

## Pipeline

1. Push to the store's own repo/branch → workflow builds the Docker image → pushes to GHCR under **that repo's** namespace.
2. Workflow SSHes in with **this store's** key and runs `/opt/jeanzone/vps-deploy.sh <image:tag>`.
3. Script: pull → start idle colour → `/api/health?deep=1` → smoke (`/`, `/shop`, `/api/search/catalog`) → switch Caddy → stop old colour → warm pages.
4. Rollback: `/opt/jeanzone/vps-rollback.sh` (uses `previous_image`), or pass an explicit image tag.
5. After a green deploy: `npm run stores:purge -- --store=jeanzone` (this zone + ISR only).

## Required repository secrets (this repo only)

`VPS_HOST`, `VPS_USER`, `VPS_PORT`, `VPS_SSH_KEY`, `GHCR_READ_TOKEN`, plus the `NEXT_PUBLIC_*` build args.
Never reuse another store's key or token.

## Verification gates

- [ ] `/api/health?deep=1` returns ok
- [ ] `/`, `/shop`, `/category/*` 200 and render this store's brand
- [ ] admin login works; admin is `no-store`/noindex
- [ ] checkout → order row lands in **this** Supabase project
- [ ] WhatsApp order link opens with this store's number
- [ ] media URL returns 200 from https://img.jeanzon.com
- [ ] cache purge reaches this zone only
