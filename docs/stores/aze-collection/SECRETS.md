# aze-collection — credentials (where they come from, never the values)

> Values live only in `env-backups/aze-collection.env.local` (chmod 600, gitignored).
> Never paste a value here, in a doc, in a commit, or in chat.

| Credential | Source | Present |
|---|---|---|
| VPS root password | Contabo email → panel Reset password (SSH-Key tab avoids passwords) | removed (key auth) |
| Store SSH key | `node scripts/gen-ssh-key.mjs --out ~/.ssh/aze-collection_vps_ed25519` | no |
| Contabo customer/order id | Contabo panel header / order email | no |
| Cloudflare API token | CF → My Profile → API Tokens | yes |
| Cloudflare zone id | CF zone Overview sidebar | yes |
| Supabase URL + keys | Supabase → Project → Settings → API | yes |
| GitHub PAT (repo + workflow) | GitHub → Settings → Developer settings → Tokens | yes |
| GHCR read token | GitHub PAT with read:packages | repo secret |
| REVALIDATE_SECRET | `openssl rand -hex 32` (unique per store) | yes |
| WhatsApp / brand settings | admin panel → store settings (not env) | runtime |

## Rotation

One store at a time: new value → `env-backups/aze-collection.env.local` → live runtime (`_not set_/.env` or provider env) → caller (Supabase trigger/webhook) → deploy/purge → verify. Never rotate two stores in the same window.
