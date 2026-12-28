-- Additive: server-only pairing config for POS <-> e-store sync.
-- Accessed only via supabaseAdmin (service_role); never exposed to anon/authenticated.
create table if not exists public.pos_sync_config (
  id              integer primary key check (id = 1),
  pos_sync_url    text,
  pos_sync_secret text,
  estore_secret   text,
  enabled         boolean not null default false,
  updated_at      timestamptz not null default now()
);

insert into public.pos_sync_config (id, enabled)
values (1, false)
on conflict (id) do nothing;

alter table public.pos_sync_config enable row level security;
revoke all on table public.pos_sync_config from public, anon, authenticated;
grant all on table public.pos_sync_config to service_role;
