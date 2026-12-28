# 32 — Security: Public Data Lock (PII / secrets / admin escalation)

> **Status:** ENFORCED — added after the 2026-10-22 deep audit.
> **Automation:** `npm run security:lock` (`scripts/apply-security-lock.mjs`)
> **Migration:** `supabase/migrations/20261022000000_security_lock_public_pii.sql`
> **Example store in this document:** `zaynahs.pk` (never use another brand as the example)

This file is the single source of truth for how storefront data is exposed. It exists because
the live audit found that anyone holding the **public anon key** (it ships in every browser
bundle — that is by design) could read every order, every customer phone number, and the
`ai_model_credentials` / `smtp_app_password` columns straight from PostgREST.

**The anon key is PUBLIC. Treat it exactly like a public URL. RLS is the only wall.**

---

## SEC1 — RLS on every table, grants at the minimum (STRICT)

Every `public` table MUST have:

```sql
ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.<table> FROM anon, authenticated;
-- then grant ONLY what the specific role needs
```

`service_role` (server-only `supabaseAdmin`) bypasses RLS and is the default for all writes.
A missing policy is **deny** — that is the correct default. Never create a policy to "make it work"
without first asking: *which role, which rows, which columns?*

---

## SEC2 — PII tables are NEVER publicly readable (STRICT)

These tables hold customer data and MUST NOT have any `anon` SELECT policy or grant:

`orders`, `order_items`, `order_addresses`, `customers`, `abandoned_carts`,
`contact_messages`, `page_views`, `email_subscribers`, `whatsapp_subscribers`.

Public needs are served in exactly one of these three ways:

1. **Server component / server action** using `supabaseAdmin` (e.g. `getCustomerOrders()`,
   `getRecentBuyersPublic()`), scoped by the authenticated customer session.
2. **SECURITY DEFINER RPC** that returns only safe/masked fields.
3. **View** granted to `anon`, exposing only non-PII columns (e.g. `store_settings_public`).

❌ Never: `public select on orders using (true)` — this is what leaked `customer_phone`,
`customer_email` and the `access_token` that unlocks `/order/<token>`.

**Recent-buyers ticker example (zaynahs.pk):** the storefront used to read the whole
`orders` table with the anon client just to show "Ayesha from Lahore bought X". It now calls
`getRecentBuyersPublic()` (server action) which returns only `buyer_name` (masked: "Ayesha K."),
`city`, `product_id`, `created_at`. Same UI, zero PII exposure.

---

## SEC3 — `public.is_admin()` is the ONLY admin predicate (STRICT)

❌ BANNED in any policy: `auth.role() = 'authenticated'`.
Any visitor can self-signup and become `authenticated` → instant DB-level admin.

✅ REQUIRED:

```sql
public.is_admin()   -- TRUE only if app_metadata.role = 'admin'
                    -- OR the JWT email exists in public.admin_users
```

- `admin_users` is the DB allow-list, seeded from `NEXT_PUBLIC_ADMIN_EMAIL`
  by `npm run security:lock`.
- New admin = insert into `admin_users` **and** set `app_metadata.role = 'admin'`
  (belt & braces; the email check keeps existing sessions working with no lockout).
- `disable_signup` MUST stay `true` on every Supabase project.

---

## SEC4 — No `select('*')` with the anon client (STRICT)

RLS cannot hide a column. Grants do. When a table is publicly readable, list the public
columns explicitly:

```ts
// ✅ public reviews (zaynahs.pk) — email/phone are NOT granted to anon
const PUBLIC_REVIEW_COLUMNS =
  'id, product_id, customer_name, rating, comment, approved, hidden, is_manual, ' +
  'is_verified_purchase, screenshot_url, images, store_reply, is_featured, ' +
  'sort_order, helpful_count, created_at, deleted_at';

await staticSupabase.from('reviews').select(PUBLIC_REVIEW_COLUMNS);
```

❌ `staticSupabase.from('reviews').select('*')` — breaks the moment PII columns are revoked,
and silently leaks them before that.

---

## SEC5 — Secrets never leave the server (STRICT)

- `store_settings` secret columns: `smtp_app_password`, `postex_api_token`,
  `content_keys`, `vision_keys`, `ai_model_credentials`.
- Storefront/admin **client** code reads `store_settings_public` (view) only.
- Server code reads secrets through `lib/services/settings/server-secrets.ts` or `supabaseAdmin`.
- Saving goes through `updateSettings` → `encryptSecret` (`enc:v1:` envelope).
- If a secret was ever exposed (audit, log, public grant) → **rotate it**, revoking is not enough.

---

## SEC6 — Column revoke gotcha (this is why the earlier "fix" did nothing)

In Postgres, a **table-level** `GRANT SELECT` covers every column. A later
`REVOKE SELECT (secret_col)` is a **no-op** while the table grant exists.

Correct order:

```sql
REVOKE SELECT ON public.store_settings FROM anon;   -- 1. drop the table grant
GRANT SELECT (safe_col_1, safe_col_2) ON public.store_settings TO anon;  -- 2. re-grant safe columns only
```

For `store_settings` the correct answer is even simpler: **no anon grant at all** — the
`store_settings_public` view is the only public read path (views run with owner rights).

---

## SEC7 — New table / new feature checklist (MANDATORY)

Before merging any migration that adds a table or a public read:

1. `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL FROM anon, authenticated`.
2. Add only the policies the feature needs. Admin = `public.is_admin()`.
3. If the storefront needs data → server component/action (`supabaseAdmin`) or a masked view/RPC.
4. If a view is granted to `anon` → it must contain **zero** PII and **zero** secrets.
5. Add the table to `SUPER_MASTER_SCHEMA.sql` (RULE SYNC1) and run `npm run check:setup`.
6. Run `npm run security:verify` — every probe must say `CLOSED`.

---

## SEC8 — Verification (Definition of Done)

```bash
npm run security:verify          # read-only probes, all stores (fails on any open leak)
npm run security:lock            # apply (idempotent) to all env-backups stores
```

Expected output per store (zaynahs.pk example):

```
orders                 401 CLOSED
storeSettingsSecrets   401 CLOSED
reviewsPii             401 CLOSED
reviewsPublic          200 OK      <- public reviews must keep working
store_settings_public  200 OK      <- storefront settings must keep working
```

Manual spot-check (must be 401/403, never a JSON row):

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/orders?select=id" \
  -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY"
```

---

## SEC9 — Credentials hygiene (STRICT)

- `env-backups/*.env.local` is the canonical store registry — **never** commit it, never paste it.
- Never embed tokens in git remote URLs (`https://user:ghp_xxx@github.com/...`). Use SSH or the
  OS credential helper. Rotate any token that ever sat in `.git/config`.
- A leaked third-party key (Gemini, SMTP, PostEx, Meta) is rotated in the provider console by the
  owner — an agent can close the exposure but cannot mint a replacement key.

---

## Portable version

Kisi bhi doosre Supabase project ke liye step-by-step playbook:
[../SECURITY_RLS_AUDIT_PLAYBOOK.md](../SECURITY_RLS_AUDIT_PLAYBOOK.md)

## Cross-references

- [05-database-supabase.md](05-database-supabase.md) — RULE D13/D14/D15, schema sync (RULE SYNC1/2)
- [22-credentials-management.md](22-credentials-management.md) — env-backups, token handling
- [27-single-source-of-truth.md](27-single-source-of-truth.md) — `server-secrets.ts`, `is_admin()` SSOT
- [13-autonomy-boundaries.md](13-autonomy-boundaries.md) — live-DB changes need review + smoke test
- `docs/SECURITY_STORE_SETTINGS_SECRETS_PLAN.md` — original secret-hardening plan (Part 1/2)

---

## SEC10 — SECURITY DEFINER RPCs are service_role only (STRICT)

A `SECURITY DEFINER` function runs with the owner's rights and **bypasses RLS**. If
`anon` can `EXECUTE` it, the anon key can do whatever the function does.

Migration `20261024000000_harden_rpc_and_storage.sql` enforces:

```sql
REVOKE ALL ON FUNCTION public.<fn>() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.<fn>() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.<fn>() TO service_role;
```

Service-role only: `adjust_item_stock`, `restore_stock_on_cancel`,
`adjust_stock_on_order_edit`, `deduct_stock_for_order`, `get_traffic_stats`,
`increment_ai_usage`, `recompute_*`, `update_product_reviews_stats`,
`link_order_to_abandoned_cart`, `refresh_all_product_search_vectors`,
`generate_order_number`.

Exceptions:
- `public.is_admin()` → executable by `anon, authenticated` (used inside RLS policies).
- `public.reorder_category_products(...)` → `authenticated`, **plus** an internal
  `IF NOT public.is_admin() THEN RAISE EXCEPTION 'unauthorized'` guard (it is called from
  the admin UI, so the caller's JWT is available).

Verify:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$URL/rest/v1/rpc/adjust_item_stock" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"p_product_id":"00000000-0000-0000-0000-000000000000","p_variant_id":null,"p_delta":-9999}'
# expect 401/403 (42501 permission denied), never 200
```

---

## SEC11 — Storage: public READ, admin-only WRITE (STRICT)

Public product images must be readable by everyone (customers, OG tags, sitemaps) —
but **never writable**. A `Public Insert/Update/Delete` policy on `storage.objects`
lets any visitor overwrite or delete your catalog images with the anon key.

Required policies for the `product-images` bucket (migration `20261024000000`):

```sql
-- SELECT: TO public  USING (bucket_id = 'product-images')
-- INSERT/UPDATE/DELETE: TO authenticated
--   USING / WITH CHECK (bucket_id = 'product-images' AND public.is_admin())
```

Uploads in the app go through `/api/upload-image` (admin-only, service role), so the
storefront never needs a write policy. Removing public write policies breaks nothing.

Verify (must NOT be 200):

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST \
  "$URL/storage/v1/object/product-images/probe.txt" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "x-upsert: true" --data "x"
# expect 400/403
```

---

## SEC12 — Policies the pattern-rewrite misses

The `auth.role() = 'authenticated'` rewrite only catches policies whose **expression**
contains that text. Watch for `roles = {authenticated}` with `qual = true`
(e.g. `failed_order_attempts` "Admin all") — rewrite those to `public.is_admin()` too.

```sql
select tablename, policyname, roles::text, qual
from pg_policies
where schemaname='public' and roles::text like '%authenticated%' and coalesce(qual,'')='true';
```

---

## SEC13 — Definition of done: `npm run security:verify` is green on every store

`npm run security:verify` probes each store with **only the public anon key** (exactly
what an attacker has) and exits non-zero on any leak. Required output per store:

```
orders 401 CLOSED | storeSettingsSecrets 401 CLOSED | reviewsPii 401 CLOSED
reviewsPublic 200 OK | settingsView 200 OK | mediaLibrary 401 CLOSED
rpcAdjustStock 401 CLOSED | rpcTrafficStats 401 CLOSED | rpcReorder 401 CLOSED
storageWrite 400 CLOSED
```

A security change is **not** done until all 5 stores show `failed: 0`. Then smoke-test
the storefront (home / shop / product / reviews / cart / track = 200, a product image
= 200) so the lock never breaks a real customer.

---

## SEC14 — Server-side DB pricing & strict quantity integrity (STRICT)

- **Never trust client prices or totals** (`unit_price`, `total`, `shippingCost`). Every order in `lib/services/orders/create.ts` MUST re-price items from live DB `products` / `product_variants` (and active flash sale rules) via `lib/services/orders/priceCalc.ts`.
- **Positive integer quantities only:** reject `-1`, `0`, fractions, `NaN`, or `> 100` with HTTP 400 (`validateOrderQuantities`). Reject negative `shippingCost`.
- **Single coupon per order + limit checks:** reject multi-coupon payloads, expired coupons (`expires_at`), and exhausted coupons (`used_count >= max_uses`).

## SEC15 — Upload magic-byte & extension guard (STRICT)

- Every server-side file upload (`app/api/upload-image/route.ts`) MUST validate the file through `lib/security/uploadGuard.ts` BEFORE processing or saving: verify real magic bytes, reject executable/script/double extensions (`selfie.jpg.php`, `.svg`, `.html`, `.js`), and enforce max byte size.

## SEC16 — Customer password hashing & brute-force lockout (STRICT)

- Hash customer passwords with memory-hard `crypto.scryptSync` (`lib/utils/customer-auth.ts`, `scrypt:<salt>:<hash>`) and constant-time comparison (`crypto.timingSafeEqual`); transparently rehash legacy PBKDF2 hashes on login.
- Enforce per-account brute-force lockout in `lib/services/customers/auth.ts` (max 5 attempts / 15 min via shared `checkRateLimit`).

## SEC17 — Sanitize all rendered HTML (STRICT)

- Any CMS/description HTML rendered via `dangerouslySetInnerHTML` MUST pass through `lib/security/sanitizeHtml.ts` (strips `<script>`, `<iframe>`, `on*=` handlers, and `javascript:`/`vbscript:` URIs).

## SEC18 — Sonic-speed saves & targeted-only cache purge (STRICT)

- Never call `revalidatePath('/admin', 'layout')` inside Server Actions (it synchronously re-renders the entire `/admin` tree on every save).
- Product/category saves MUST purge ONLY the changed slug/category (never global `/`, `/shop`, `homepage`, or double 3.5s purges) and run Cloudflare edge purges + POS product sync non-blocking via `after()`.
- Automated security regression suite: `node --test __tests__/security/securityGuards.test.mjs` must stay green.
