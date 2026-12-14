-- Media URL migration: Supabase Storage → the store's OWN VPS disk
-- Store: jeanzone  ·  bucket: product-images  ·  target: https://img.jeanzon.com
--
-- PER-STORE MIGRATION (RULE PER-STORE-DOCS1): lives here, NOT in
-- `supabase/migrations/` (that folder is applied to every store).
-- Apply only to the jeanzon Supabase project.
--
-- Preconditions (verified before apply):
--   1. `node scripts/migrate-media-to-vps.mjs --store=jeanzone` copied every
--      object to /opt/jeanzone/media/product-images (57 files, 2.7 MB).
--   2. `node scripts/check-media-coverage.mjs --store=jeanzone` → 57/57 present.
--   3. https://img.jeanzon.com/product-images/<file> returns 200 from Caddy.
--
-- Tables that do not exist in this project (banners, collections, social_proof,
-- size_guides) are intentionally absent — nothing to migrate there.
--
-- Reversible: swap the two literals and re-run (paths/filenames are identical).
-- Idempotent: rewritten rows no longer match, so a re-run is a no-op.

BEGIN;

UPDATE public.media_library
   SET file_url = replace(file_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE file_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.product_images
   SET url = replace(url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.product_variants
   SET image_url = replace(image_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE image_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.categories
   SET image_url = replace(image_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE image_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.store_settings
   SET logo_url = replace(logo_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE logo_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.store_settings
   SET favicon_url = replace(favicon_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE favicon_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.store_settings
   SET banner_url = replace(banner_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE banner_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.reviews
   SET images = (SELECT array_agg(replace(img, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')) FROM unnest(images) AS img)
 WHERE array_to_string(images, ',') LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.order_items
   SET image_url = replace(image_url, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')
 WHERE image_url LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

-- JSONB columns (image lists / order snapshots). Safe: URLs never contain JSON quotes.
UPDATE public.homepage_sections
   SET content_data = replace(content_data::text, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')::jsonb
 WHERE content_data::text LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.orders
   SET items = replace(items::text, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')::jsonb
 WHERE items::text LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

UPDATE public.abandoned_carts
   SET items = replace(items::text, 'https://oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public', 'https://img.jeanzon.com')::jsonb
 WHERE items::text LIKE '%oaicwycjuflsuqrsavzc.supabase.co/storage/v1/object/public%';

COMMIT;
