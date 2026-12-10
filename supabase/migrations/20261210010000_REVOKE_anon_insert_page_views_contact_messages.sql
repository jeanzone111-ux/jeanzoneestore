-- 2026-12-10 — SEC: lock public INSERT on tracking/contact tables
-- Reason: anon key is public; policies with with_check=true allowed direct
-- spam inserts bypassing app-level rate limits (/api/track, /api/contact).
-- Both writers already use the service-role client (supabaseAdmin), which
-- bypasses RLS — so revoking anon INSERT has zero impact on the app.
--
-- ROLLBACK (if ever needed):
--   grant insert on table public.page_views to anon;
--   grant insert on table public.contact_messages to anon;
--   drop policy if exists "no public insert page_views" on public.page_views;
--   drop policy if exists "no public insert contact_messages" on public.contact_messages;

drop policy if exists "Public insert page_views" on public.page_views;
drop policy if exists "Public insert contact_messages" on public.contact_messages;

alter table public.page_views      enable row level security;
alter table public.contact_messages enable row level security;

-- Explicit deny-all for anon/authenticated (service_role bypasses RLS).
create policy "no public insert page_views"
  on public.page_views for insert to anon, authenticated
  with check (false);

create policy "no public insert contact_messages"
  on public.contact_messages for insert to anon, authenticated
  with check (false);

revoke insert on table public.page_views from anon, authenticated;
revoke insert on table public.contact_messages from anon, authenticated;
