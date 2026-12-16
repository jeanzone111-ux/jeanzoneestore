# zaynahs — deploy

| Item | Value |
|---|---|
| Target | Vercel (Mode B) — no VPS for this store |
| Repository | dispacher-zaynahspos/zaynahs.pk |
| Production branch | `main` |
| Vercel project | `zaynahs-pk` |
| Vercel team | `team_Y3Hq1M7v77yIvLqW5nrxTytd` |
| Live host | https://www.zaynahs.pk |
| Health check | https://www.zaynahs.pk/api/health?deep=1 |
| Media backend | Supabase Storage |

## Pipeline

1. Push to **this store's** repo `main` → the Vercel project builds from its own Git integration (one project per store, never shared).
2. Build-time env comes from this project's Vercel env vars (`npm run stores:sync-envs` writes them); never read another store's project.
3. No local `vercel link` needed — trigger/inspect through the API with this store's token + project id (`POST https://api.vercel.com/v13/deployments` / `GET .../v6/deployments`).
4. Rollback: Vercel dashboard → Deployments → promote a previous READY build (or re-deploy that commit SHA).
5. After `READY`: `npm run stores:purge -- --store=zaynahs` (this zone + ISR only).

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

- **PAT scope:** the repo token for `dispacher-zaynahspos/zaynahs.pk` currently has **`repo` only** — no `workflow` scope. Any push whose tree touches `.github/workflows/*` is rejected by GitHub:
  `refusing to allow a Personal Access Token to create or update workflow ... without 'workflow' scope`.
- **Workaround in use (2026-12-15):** build the commit with the workflows excluded and push the object without checking it out:
  `git read-tree <base>` → `git update-index` for every non-`.github/workflows` path from `git diff --name-status <base> HEAD` → `git write-tree` → `git commit-tree` → `git push <remote> "${sha}:refs/heads/main"` (zsh needs braces). Pushed refs are tracked locally as `refs/deploy/zaynahs`.
- **Permanent fix:** add `workflow` scope to that PAT (GitHub → Settings → Developer settings → Tokens). After that, plain `npm run stores:push` works for this store again.
- The VPS workflows in this repo are repo-guarded (`if: github.repository == '<other repo>'`), so a missing `vps-deploy.yml` update never blocks a build here.
- Verified deploy reference: `93a7ad8` → `READY` (2026-12-15), health `db: ok`, `product_detail_show_short_description: true` served from `/api/settings`.
- Verified deploy reference: `b57d853` → `READY` (2026-12-17), health `db: ok`, coupon tracking migration + Coupons report live.

> Appended from `DEPLOY.notes.md` — edit that file, not this section.
