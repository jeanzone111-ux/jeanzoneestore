-- 20261227000200_order_sync_fields.sql — POS-origin orders support (additive)
alter table public.orders add column if not exists channel text not null default 'online';
alter table public.orders add column if not exists pos_sale_id uuid;
alter table public.orders add column if not exists pos_invoice_number text;
alter table public.orders add column if not exists stock_deducted_at timestamptz;
create index if not exists idx_orders_channel on public.orders(channel);
create index if not exists idx_orders_pos_sale on public.orders(pos_sale_id);
