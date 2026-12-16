# minimahal — deploy

| Item | Value |
|---|---|
| Target | Vercel (Mode B) — no VPS for this store |
| Repository | infominimahal-bit/mini-mahal-e-store |
| Production branch | `main` |
| Vercel project | `mini-mahal-e-store` |
| Vercel team | `zposdb1-3709s-projects` |
| Live host | https://www.minimahal.com |
| Health check | https://www.minimahal.com/api/health?deep=1 |
| Media backend | Supabase Storage |

## Pipeline

1. Push to **this store's** repo `main` → the Vercel project builds from its own Git integration (one project per store, never shared).
2. Build-time env comes from this project's Vercel env vars (`npm run stores:sync-envs` writes them); never read another store's project.
3. No local `vercel link` needed — trigger/inspect through the API with this store's token + project id (`POST https://api.vercel.com/v13/deployments` / `GET .../v6/deployments`).
4. Rollback: Vercel dashboard → Deployments → promote a previous READY build (or re-deploy that commit SHA).
5. After `READY`: `npm run stores:purge -- --store=minimahal` (this zone + ISR only).

## GitHub access requirements (this repo only)

- The repo PAT needs `repo` **and** `workflow` scope. A `repo`-only token is rejected as soon as a commit touches `.github/workflows/*` ("refusing to allow a Personal Access Token to create or update workflow").
- Workaround until the scope is added: push a tree that excludes `.github/workflows` (the workflows already exist on GitHub; the VPS ones are repo-guarded to their own store anyway).
- The Vercel account must be able to authorise builds for this repo; where the project has an author gate, an identical tree must be re-committed by an authorised author (see notes below).

## Verification gates

- [ ] Latest deployment is `READY` and serves commit `<sha>`
- [ ] `/api/health?deep=1` returns ok with `db: ok`
- [ ] `/`, `/shop`, `/category/*` 200 and render this store's brand
- [ ] admin login works; admin is `no-store`/noindex
- [ ] checkout → order row lands in **this** Supabase project
- [ ] WhatsApp order link opens with this store's number
- [ ] media URL returns 200 from the backend above
- [ ] cache purge reaches this zone only

## Store-specific notes

- **PAT scope:** the repo token for `infominimahal-bit/mini-mahal-e-store` currently has **`repo` only** — no `workflow` scope, so pushes touching `.github/workflows/*` are rejected. Same filtered-push workaround as `zaynahs` is in use (`refs/deploy/minimahal` tracks the pushed ref). Permanent fix: add `workflow` scope to the PAT, then `npm run stores:push` works normally.
- **Git link was missing:** this Vercel project (`prj_wYt7oDyLhQhWDyGNZxq11VXcCucv`, team `zposdb1-3709's projects`) had lost its Git integration, so pushes produced no builds. Re-linked on 2026-12-15 with
  `POST /v9/projects/<projectId>/link` `{ "type": "github", "repo": "infominimahal-bit/mini-mahal-e-store" }` (production branch `main`), then triggered a production build via `POST /v13/deployments` with `gitSource`. Future pushes now auto-deploy again.
- If builds silently stop appearing, check the project's `link` field first (`GET /v9/projects/<projectId>`) before suspecting the workflow or the token.
- Verified deploy reference: `ebd8745` → `READY` (2026-12-15), health `db: ok`, `product_detail_show_short_description: true` served from `/api/settings`.
- Verified deploy reference: `b504e26` → `READY` (2026-12-17), health `db: ok`, coupon tracking migration + Coupons report live.

> Appended from `DEPLOY.notes.md` — edit that file, not this section.
