-- 20261227000300_variant_barcode.sql — variant barcode shared parity (POS <-> e-store)
alter table public.product_variants add column if not exists barcode text;
create index if not exists idx_variants_barcode on public.product_variants(barcode);
