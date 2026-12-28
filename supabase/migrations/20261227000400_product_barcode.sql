-- 20261227000400_product_barcode.sql — product-level barcode (single barcode per product, not variant-wise)
alter table public.products add column if not exists barcode text;
create index if not exists idx_products_barcode on public.products(barcode);

-- Backfill legacy product barcode from existing variant barcode (POS propagated product barcode to all variants).
update public.products p
set barcode = sub.barcode
from (
  select distinct on (product_id) product_id, barcode
  from public.product_variants
  where barcode is not null and btrim(barcode) <> ''
  order by product_id, sort_order
) sub
where sub.product_id = p.id
  and (p.barcode is null or btrim(p.barcode) = '');

notify pgrst, 'reload schema';
