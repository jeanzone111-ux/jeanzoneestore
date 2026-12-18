- **PAT scope:** the repo token for `dispacher-zaynahspos/zaynahs.pk` currently has **`repo` only** — no `workflow` scope. Any push whose tree touches `.github/workflows/*` is rejected by GitHub:
  `refusing to allow a Personal Access Token to create or update workflow ... without 'workflow' scope`.
- **Workaround in use (2026-12-15):** build the commit with the workflows excluded and push the object without checking it out:
  `git read-tree <base>` → `git update-index` for every non-`.github/workflows` path from `git diff --name-status <base> HEAD` → `git write-tree` → `git commit-tree` → `git push <remote> "${sha}:refs/heads/main"` (zsh needs braces). Pushed refs are tracked locally as `refs/deploy/zaynahs`.
- **Permanent fix:** add `workflow` scope to that PAT (GitHub → Settings → Developer settings → Tokens). After that, plain `npm run stores:push` works for this store again.
- The VPS workflows in this repo are repo-guarded (`if: github.repository == '<other repo>'`), so a missing `vps-deploy.yml` update never blocks a build here.
- Verified deploy reference: `93a7ad8` → `READY` (2026-12-15), health `db: ok`, `product_detail_show_short_description: true` served from `/api/settings`.
- Verified deploy reference: `b57d853` → `READY` (2026-12-17), health `db: ok`, coupon tracking migration + Coupons report live.
- Verified deploy reference: `87006fb` → `READY` (2026-12-17), admin single-flight loading states release (filtered tree, workflows excluded; source `bd436e6`), health `db: ok`, smoke `/`, `/shop`, `/cart`, `/admin/login` `200`, targeted purge + ISR revalidate ok.
- Verified deploy reference: `66a3f67` → `READY` (2026-12-18), shared pull-to-refresh + smooth order swap + tracking history default-expanded + own tracking link (filtered tree, workflows excluded; source `c16e3c0`), health `db: ok`, smoke `/`, `/shop`, `/cart`, `/track-order`, `/admin/login` `200`, targeted purge + ISR revalidate ok.
