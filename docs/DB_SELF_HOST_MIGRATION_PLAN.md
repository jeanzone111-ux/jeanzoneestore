# DB Self-Host Migration Plan (Zero Extra Bill · Per-Store Isolation)

**Trigger:** Dec 2026 TotVogue Supabase project services (`db`, `rest`, `auth`) went UNHEALTHY platform-side → app `/api/health?deep=1` failed → deploy left zero containers → 502.
**Immediate hardening already applied (no DB cutover):** deploy never removes the old container before post-switch smoke passes; monitor cron auto-heals a missing/stopped container and auto-restarts an unhealthy Supabase project; daily `pg_dump` (public + auth schemas, 7-day retention) to `/opt/totvogue/backups/db`.

## Why self-host

- Removes third-party DB outage from the critical path and removes the separate Supabase bill.
- Same VPS already runs the app; Postgres + GoTrue (Auth) + PostgREST run in Docker next to the app container.

## Isolation rule (non-negotiable)

One store → one VPS → one Postgres instance + one `.env` + one backup dir. Never share a DB, port, volume or bucket between stores.

## Target stack on the store VPS

| Service | Image | Port (localhost only) |
|---|---|---|
| Postgres 17 | `postgres:17-alpine` | `127.0.0.1:5433` |
| PostgREST | `postgrest/postgrest` | `127.0.0.1:3001` (behind app only) |
| GoTrue (Supabase Auth) | `supabase/gotrue` | `127.0.0.1:9999` |
| App | current standalone image | `127.0.0.1:3001/3002` |

Store `NEXT_PUBLIC_SUPABASE_URL` points to the local PostgREST/GoTrue gateway on the host (or a private Docker network alias); `SUPABASE_SERVICE_ROLE_KEY`/anon keys re-issued with the same JWT secret. `auth.uid()`/`is_admin()` RLS helpers are recreated to read the GoTrue JWT claims.

## Cutover steps (planned, needs approval because it touches the live DB path)

1. **Provision** Postgres 17 container + volume on the VPS; tune `shared_buffers`, WAL archive to `/opt/totvogue/backups/wal`.
2. **Restore** latest `/opt/totvogue/backups/db/db-*.sql.gz` into the local Postgres (`public` + `auth`; storage is R2 so no Supabase Storage data).
3. **Re-issue keys** (JWT anon + service role) with the same claim shape; verify RLS helpers (`is_admin()`, `auth.uid()`, RPC grants) against the self-hosted stack using `npm run security:verify`.
4. **Staging smoke** against the local stack first (home, /shop, product, /cart, /api/health?deep=1, /api/checkout with COD, admin login, reporting, coupon apply).
5. **Final sync**: take a fresh `pg_dump` → restore delta → switch app `.env` (`NEXT_PUBLIC_SUPABASE_URL`, keys, `DATABASE_URL`, `DIRECT_URL`) → redeploy via blue/green → run the 10 VPS gates + `db:verify`.
6. **Rollback** (<5 min): keep the Supabase URL/keys in `.env.bak`; restore `.env` and redeploy previous image. No data loss because writes after cutover are mirrored by a WAL/dual-write window or done in a low-traffic window.
7. **Post-cutover**: point the monitor DB check at local Postgres; retire Supabase project once 7 days of green health + clean backups.

## Risk controls

- Do cutover in a low-traffic window; no schema changes in the same release.
- Keep the existing daily pg_dump cron and add WAL/PITR once local Postgres is live.
- Never run cutover without a verified restore test on the VPS first.
