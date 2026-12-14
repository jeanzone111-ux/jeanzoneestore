# aze-collection — storage

| Item | Value |
|---|---|
| Backend | Supabase Storage |
| Media root (disk) | _not set_ |
| Public base | _not set_ |
| Bucket (object storage) | product-images |
| Supabase Storage | in use (legacy Mode B) |
| Upload route | `app/api/upload-image` → Supabase Storage |

## Rules

1. **One backend only.** Supabase Storage is the single source; no silent fallback to another backend (RULE S10/S11).
2. WebP ≤80KB, max dimension per `lib/platform/imageOptimize`.
3. Disk mode layout: `<MEDIA_ROOT>/<bucket>/<yyyymm>/<file>.webp` → `_not set_/<bucket>/<yyyymm>/<file>.webp`.
4. Files are immutable; replacing an image writes a new versioned key and re-points DB rows.
5. Never point this store at another store's bucket, media root or public base.
