# totvogue — storage

| Item | Value |
|---|---|
| Backend | Cloudflare R2 |
| Media root (disk) | /opt/totvogue/media |
| Public base | https://img.totvogue.pk |
| Bucket (object storage) | totvogue-images |
| Supabase Storage | **banned** for this store |
| Upload route | `app/api/upload-image` → Cloudflare R2 |

## Rules

1. **One backend only.** Cloudflare R2 is the single source; no silent fallback to another backend (RULE S10/S11).
2. WebP ≤80KB, max dimension per `lib/platform/imageOptimize`.
3. Disk mode layout: `<MEDIA_ROOT>/<bucket>/<yyyymm>/<file>.webp` → `https://img.totvogue.pk/<bucket>/<yyyymm>/<file>.webp`.
4. Files are immutable; replacing an image writes a new versioned key and re-points DB rows.
5. Never point this store at another store's bucket, media root or public base.
