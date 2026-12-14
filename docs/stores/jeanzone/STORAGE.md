# jeanzone — storage

| Item | Value |
|---|---|
| Backend | VPS local disk |
| Media root (disk) | /opt/jeanzone/media |
| Public base | https://img.jeanzon.com |
| Bucket (object storage) | jeanzon-images |
| Supabase Storage | **banned** for this store |
| Upload route | `app/api/upload-image` → VPS local disk |

## Rules

1. **One backend only.** VPS local disk is the single source; no silent fallback to another backend (RULE S10/S11).
2. WebP ≤80KB, max dimension per `lib/platform/imageOptimize`.
3. Disk mode layout: `<MEDIA_ROOT>/<bucket>/<yyyymm>/<file>.webp` → `https://img.jeanzon.com/<bucket>/<yyyymm>/<file>.webp`.
4. Files are immutable; replacing an image writes a new versioned key and re-points DB rows.
5. Never point this store at another store's bucket, media root or public base.
