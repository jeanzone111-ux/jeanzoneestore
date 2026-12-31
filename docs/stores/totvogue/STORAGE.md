# totvogue — storage

| Item | Value |
|---|---|
| Backend | VPS local disk (active while Cloudflare R2 returns `403 NotEntitled`; flip `R2_UPLOAD_ENABLED=true` after re-enabling R2) |
| Media root (disk) | `/opt/totvogue/media-disk` → `/var/lib/totvogue/media` |
| Public base | https://img.totvogue.pk |
| Bucket (object storage) | totvogue-images |
| Supabase Storage | **banned** for this store |
| Upload route | `app/api/upload-image` + `lib/uploadImageServer.ts` + `app/api/media/upload` + `app/api/cache-thumbnail` + `app/api/products/import/helpers` → VPS local disk (`MEDIA_ROOT`) when `R2_UPLOAD_ENABLED=false` |
| Edge resize | `NEXT_PUBLIC_CF_IMAGE_RESIZE=true` → `/cdn-cgi/image/width=W,quality=Q,format=auto/<img.totvogue.pk path>` (verified 2026-12-15: 86 KB original → 14 KB @ w=300, 20 KB @ w=400, `cf-cache-status: HIT`, `immutable` 1 yr) |

## Rules

1. **One backend only.** Cloudflare R2 is the single source; no silent fallback to another backend (RULE S10/S11).
2. WebP ≤80KB, max dimension per `lib/platform/imageOptimize`.
3. Disk mode layout: `<MEDIA_ROOT>/<bucket>/<yyyymm>/<file>.webp` → `https://img.totvogue.pk/<bucket>/<yyyymm>/<file>.webp`.
4. Files are immutable; replacing an image writes a new versioned key and re-points DB rows.
5. Never point this store at another store's bucket, media root or public base.
6. `NEXT_PUBLIC_CF_IMAGE_RESIZE` is **per store**: flip it only after this store's own zone answers `200` on `/cdn-cgi/image/width=300,quality=75,format=auto/https://img.<domain>/<file>.webp`. A zone without Transform returns `404` — enabling it there would break every card image.
