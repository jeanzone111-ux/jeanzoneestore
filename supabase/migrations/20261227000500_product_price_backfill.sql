-- 20261227000500_product_price_backfill.sql — parent product price must not stay 0 when active variants have prices
update public.products p
set price = sub.min_price,
    updated_at = now()
from (
  select product_id, min(price) as min_price
  from public.product_variants
  where active = true and price is not null and price > 0
  group by product_id
) sub
where sub.product_id = p.id
  and (p.price is null or p.price = 0)
  and sub.min_price > 0;

update public.products p
set compare_price = sub.min_compare,
    updated_at = now()
from (
  select product_id, min(compare_price) as min_compare
  from public.product_variants
  where active = true and compare_price is not null and compare_price > 0
  group by product_id
) sub
where sub.product_id = p.id
  and (p.compare_price is null or p.compare_price = 0)
  and sub.min_compare > 0;
