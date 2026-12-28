-- 20261227000100_pos_catalog_outbox.sql — server-only retry queue for e-store -> POS catalog sync
create table if not exists public.pos_sync_outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  operation_id uuid not null unique,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists idx_pos_sync_outbox_status on public.pos_sync_outbox(status, created_at);

alter table public.pos_sync_outbox enable row level security;
revoke all on table public.pos_sync_outbox from public, anon, authenticated;
grant all on table public.pos_sync_outbox to service_role;
