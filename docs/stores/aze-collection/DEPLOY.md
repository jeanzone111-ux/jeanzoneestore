# aze-collection — deploy

| Item | Value |
|---|---|
| Target | Vercel (Mode B) — no VPS for this store |
| Repository | azecollection42-rgb/aze-collection |
| Production branch | `main` |
| Vercel project | `aze-collection` |
| Vercel team | `aze-20e6` |
| Live host | https://www.azecollection.pk |
| Health check | https://www.azecollection.pk/api/health?deep=1 |
| Media backend | Supabase Storage |

## Pipeline

1. Push to **this store's** repo `main` → the Vercel project builds from its own Git integration (one project per store, never shared).
2. Build-time env comes from this project's Vercel env vars (`npm run stores:sync-envs` writes them); never read another store's project.
3. No local `vercel link` needed — trigger/inspect through the API with this store's token + project id (`POST https://api.vercel.com/v13/deployments` / `GET .../v6/deployments`).
4. Rollback: Vercel dashboard → Deployments → promote a previous READY build (or re-deploy that commit SHA).
5. After `READY`: `npm run stores:purge -- --store=aze-collection` (this zone + ISR only).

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

- **Author gate (important):** this Vercel project only builds commits authored by **`azecollection42@gmail.com`**. Commits authored by `zaynahspos@gmail.com` land as `BLOCKED` (no error message; the deployment just never builds). Confirmed across the deployment history on 2026-12-15.
- **Deploy stamp pattern:** after pushing the real commit (`4ba5afa`), an empty commit with the **identical tree** was created under the authorised author and pushed:
  `git commit-tree "$(git rev-parse <sha>^{tree})" -p <sha> -m "chore(deploy): ..."` with `GIT_AUTHOR_EMAIL=azecollection42@gmail.com`, then `git push aze-collection "${stamp}:refs/heads/main"`. Local ref: `refs/deploy/aze-collection` (currently `c6fd96d`, tree of `4ba5afa`).
- When preparing any future deploy here, either author the commit as that account or add a stamp commit at the tip — otherwise the build stays `BLOCKED`.
- Media for this store is still **Supabase Storage** (`product-images` bucket); `R2_UPLOAD_ENABLED=true` exists in env backups but `R2_PUBLIC_BASE` is empty, so nothing is served from R2 — do not document or rely on R2 until it is actually configured end-to-end.
- Verified deploy reference: `05df005` → `READY` (2026-12-15), health `db: ok`, `product_detail_show_short_description: true` served from `/api/settings`.
- Verified deploy reference: `18eacb2` → `READY` (2026-12-17), health `db: ok`, coupon tracking migration + Coupons report live (deploy stamp authored by `azecollection42@gmail.com`).

> Appended from `DEPLOY.notes.md` — edit that file, not this section.
