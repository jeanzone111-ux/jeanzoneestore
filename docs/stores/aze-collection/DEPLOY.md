# aze-collection — deploy

| Item | Value |
|---|---|
| Target | Vercel (Mode B) |
| Repository | azecollection42-rgb/aze-collection |
| Workflow | `.github/workflows/vps-deploy.yml` (repo-guarded) |
| VPS host | _not set_ |
| VPS user | deploy (port 22) |
| App dir | _not set_ |
| Blue / green ports | — / — |
| Staging host | _not set_ |
| Live host | https://www.azecollection.pk |
| Smoke host | https://_not set_ |

## Pipeline

1. Push to the store's own repo/branch → workflow builds the Docker image → pushes to GHCR under **that repo's** namespace.
2. Workflow SSHes in with **this store's** key and runs `_not set_/vps-deploy.sh <image:tag>`.
3. Script: pull → start idle colour → `/api/health?deep=1` → smoke (`/`, `/shop`, `/api/search/catalog`) → switch Caddy → stop old colour → warm pages.
4. Rollback: `_not set_/vps-rollback.sh` (uses `previous_image`), or pass an explicit image tag.

## Required repository secrets (this repo only)

`VPS_HOST`, `VPS_USER`, `VPS_PORT`, `VPS_SSH_KEY`, `GHCR_READ_TOKEN`, plus the `NEXT_PUBLIC_*` build args.
Never reuse another store's key or token.

## Verification gates

- [ ] `/api/health?deep=1` returns ok
- [ ] `/`, `/shop`, `/category/*` 200 and render this store's brand
- [ ] admin login works; admin is `no-store`/noindex
- [ ] checkout → order row lands in **this** Supabase project
- [ ] WhatsApp order link opens with this store's number
- [ ] media URL returns 200 from _not set_
- [ ] cache purge reaches this zone only
