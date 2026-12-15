# aze-collection — cache

| Item | Value |
|---|---|
| Platform cache | Vercel (Mode B) + Cloudflare edge |
| Cloudflare zone | 9b728d7b86943285f37c743d1ad5d485 |
| Static archive | n/a — Vercel serverless (no disk archive) |
| Image cache dir | n/a — served by Supabase Storage |
| Revalidate endpoint | `/api/revalidate` (secret header) |
| Purge secret | stored in `env-backups/aze-collection.env.local` → `REVALIDATE_SECRET` (**must be unique to this store**) |
| CF purge skip | `false` |

## Rules

1. Purge only this zone's tags/URLs; a purge that touches another store's zone is an incident.
2. ISR + tag revalidation must land within one request after a write (RULE C12).
3. Checkout/order writes never purge (RULE C15).
4. `html-pages` rule TTL is 30 days by design; do not "tune" it per store without measuring.
5. Verify with a HIT → edit → purge → MISS → HIT cycle on this store only.
