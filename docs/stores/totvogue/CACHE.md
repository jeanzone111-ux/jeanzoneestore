# totvogue — cache

| Item | Value |
|---|---|
| Platform cache | VPS (Contabo) + Cloudflare edge |
| Cloudflare zone | e4aceeacdc4f6a1677e92823df1651fd |
| Static archive | /opt/totvogue/static-archive |
| Image cache dir | /opt/totvogue/image-cache |
| Revalidate endpoint | `/api/revalidate` (secret header) |
| Purge secret | stored in `env-backups/totvogue.env.local` → `REVALIDATE_SECRET` (**must be unique to this store**) |
| CF purge skip | `true` |

## Rules

1. Purge only this zone's tags/URLs; a purge that touches another store's zone is an incident.
2. ISR + tag revalidation must land within one request after a write (RULE C12).
3. Checkout/order writes never purge (RULE C15).
4. `html-pages` rule TTL is 30 days by design; do not "tune" it per store without measuring.
5. Verify with a HIT → edit → purge → MISS → HIT cycle on this store only.
