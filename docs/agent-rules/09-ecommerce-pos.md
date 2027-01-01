# 09 — E-commerce / POS Specific Rules

- Stock/inventory changes must be atomic + logged (no double-sell).
- Payment flow (JazzCash/EasyPaisa): graceful fallback, silent fail is banned.
- Order/sale data must never be lost — offline queue/sync retry.
- PKR pricing format must be consistent across POS and storefront.

## Multi-project reference table
> **Source of truth = `env-backups/*.env.local`**. Scan that folder before any multi-store operation. Full details + RULE CRED-ENVBACKUP: [26-project-reference-table.md](26-project-reference-table.md).

| Project | Supabase Ref | Cloudflare Zone ID | Site URL |
|---------|-------------|------------|----------|
| TotVogue | ziucrfpebpxijqhwmqre | e4aceeacdc4f6a1677e92823df1651fd | www.totvogue.pk |
| Zaynahs | unfdpfmjqljbjydgsccr | 10d964449186f64d7896f8dcac4e5eff | www.zaynahs.pk |
| MiniMahal | mgwkcumurrllhpjvfezz | 6acd493022cd0f2d5a9c290088b5327a | www.minimahal.com |
| LittleMister | ljknmwianiswkalifueb | 063a3d5c72d44b3654aa60b17ed94863 | www.littlemister.pk |
| Lobo | kixsxgyfiovtaxsuflfy | 645e99188d3241324e154045a4c9a8db | www.lobo.pk |
| JeanZon | oaicwycjuflsuqrsavzc | 67de36682ea50da46689771df9943806 | www.jeanzon.com |
| Aze Collection | fyeeokmjtfhrndwsajoa | 9b728d7b86943285f37c743d1ad5d485 | www.azecollection.pk |


(Full credential map: [26-project-reference-table.md](26-project-reference-table.md).)

## No customer accounts (also see RULE A2 in autonomy/architecture context)
Customers do NOT register or log in. Cart is stored in `localStorage` via Zustand `persist`. Orders go via WhatsApp only — see [10-whatsapp-order-flow.md](10-whatsapp-order-flow.md).

## RULE E1 — Inventory must be deducted exactly once & auto-restored (STRICT)

Migration `20261023000000_stock_deduction_on_order_creation.sql` added
`orders.stock_deducted_at` and `public.deduct_stock_for_order(uuid)`.

- **Automatic Deduction on Order Creation**:
  - Deduction happens **once** per order (idempotent marker `stock_deducted_at`), inside the order-creation
    path via `public.deduct_stock_for_order(order_id)`.
  - Runs automatically unless `AUTO_DEDUCT_STOCK='false'`. Both Cloudflare Workers (`vars.AUTO_DEDUCT_STOCK="true"`) and Vercel environments enforce auto deduction.
  - Variant stock and product roll-up stock are decremented atomically, clamped at 0.
- **Stock Restoration on Cancel, Refund, and Return**:
  - `restoreStockOnCancel()` / `restore_stock_on_cancel()` automatically restores stock whenever an order status changes to `cancelled`, `refunded`, or `returned` (`CANCELLATION_STATUSES`).
  - Restores items only if the order was actually deducted (`stock_deducted_at IS NOT NULL`).
  - If a cancelled/returned order is re-opened (un-cancelled), stock is automatically re-deducted.
- Failures must never block checkout: the call is awaited with a try/catch boundary, logged, and tracked in the order timeline logs.

## RULE E2 — Multi-Platform Catalog Sync & Data Feed Architecture (Meta, TikTok, Google)
Applies universally across all current stores (TotVogue, Zaynahs, MiniMahal, LittleMister, Lobo) and ALL future clones:

1. **Zero Hardcoded Domains (Complete Clone & Domain Independence)**:
   - Every store/clone operates its own independent catalog feed and sync endpoints (`/api/meta/catalog.xml`, `/catalog.xml`, `/api/meta-sync/bulk`).
   - Domain resolution is STRICTLY dynamic via `getSiteUrl(settings)` (server-side) and `window.location.origin` (client-side). Hardcoding any store domain (e.g. totvogue.pk, zaynahs.pk) in catalog feeds or mappers is strictly forbidden.
   - Each clone feeds its own separate Meta / TikTok Commerce Manager catalog.

2. **Variant Clustering vs Standalone Products (Duplicate ID Invariant)**:
   - **Products with Variants**: Only active variants are emitted as catalog items (`id = variant.id`, `item_group_id = parent.id`). The parent product itself MUST NEVER be emitted as a standalone item alongside its variants.
   - **Simple Products (No Variants)**: Emitted with `id = product.id` and `item_group_id` MUST be completely omitted.
   - Violation causes Meta's fatal `"18 products have duplicate product and group IDs"` clustering error.

3. **Dual-Sync Strategy (Real-time Graph API + Scheduled Feed URL)**:
   - **Instant Layer**: Admin CRUD actions (save, update, delete) trigger immediate Graph API sync and cache revalidations within 2-3 seconds.
   - **Self-Healing Layer**: Standard RSS 2.0 / Google & Meta compliant XML Data Feed (`/api/meta/catalog.xml`) is scheduled hourly in Meta Commerce Manager. It auto-heals any missed items, price updates, stock changes, and deleted items without manual intervention.
   - Batch `DELETE` calls to Meta Graph API MUST include `{ data: { id: retailer_id } }`.

4. **Extensibility for Future Platforms (TikTok, Google Merchant, Pinterest)**:
   - All catalog mappers and feed generators live in modular folders (`lib/meta/`, `lib/catalog-feeds/`).
   - TikTok Catalog and Google Merchant feeds MUST reuse the same single source of truth product mapping logic to ensure price, inventory, and variant clustering consistency across all ad platforms.

5. **Self-Reconciling Ghost Variant & Stale Image Purge Invariant**:
   - In Meta Graph API, when variants are updated, regenerated, or an article image is replaced, Meta NEVER deletes old variants automatically.
   - `syncProductToMeta` MUST query existing Meta items under `retailer_product_group_id` and explicitly emit `DELETE` for any ghost variant IDs or legacy standalone parent IDs that no longer exist in the current DB product.
   - Every store and clone MUST register its `/api/meta/catalog.xml` Data Feed in Meta Commerce Manager (`update_type: REPLACE`, interval: `HOURLY`) to ensure the catalog continuously self-heals and prevents ghost variants or wrong images from lingering.

## RULE E3 — Trashed Data Isolation & Reporting Integrity (STRICT)
1. **Zero Trash Leakage in Reporting & Dashboards**:
   - Trashed orders (soft-deleted with `deleted_at IS NOT NULL` or `status = 'trash' | 'deleted'`) must **never** appear or be counted anywhere across Admin Dashboard, Financial/Sales Reporting, Live Feeds, Revenue Charts, Top Products, Status Breakdown, or Payment Ledgers.
   - All queries, filters, and calculation utilities (`getOrders()`, `filterOrders()`, `computeMetrics()`, `ReportingDashboard.tsx`, `DashboardClient.tsx`) must strictly filter out `deleted_at` and `trash`/`deleted` status rows defense-in-depth.
2. **Revenue Calculation Purity**:
   - Sales, revenue, profit, and AOV calculations must strictly exclude cancelled, refunded (`status = 'cancelled' | 'refunded'` OR `payment_status = 'refunded'`), and trashed orders.
3. **Customer History & Public Tracking Defense**:
   - Customer profile order lists (`getCustomerOrders()`, `getOrdersByCustomerId()`), lifetime customer spend (`getAdminCustomers()`), social proof ticker (`getRecentBuyersPublic()`), and guest order tracking (`trackOrder()`) must strictly exclude trashed and cancelled/refunded orders so public trackers and customer metrics are never corrupted.

## RULE E4 — Meta Sync Strict Opt-In & Zero Webhook Loop Guard (PERMANENT)
> **Post-mortem (2026-11-21 / 2026-12-02):** MiniMahal had `store_settings.meta_sync_enabled = false` and blank `META_CATALOG_ID` / `META_ACCESS_TOKEN`, yet logged **225,046 errors** (`Meta Catalog ID or Access Token is missing`) in 2.5 days and exhausted Vercel Hobby Fluid CPU (6h 37m, pausing the account for 30 days). Audit also found spurious Meta error logs on disabled clone stores (`jeanzone`, `zaynahs`, `aze-collection`).

1. **Settings Gate FIRST (Before Env Checks, Queries, API Calls, or DB Writes):**
   - Every Meta sync entrypoint (`syncProductToMeta`, `bulkSyncProductsToMeta`, `syncProductIdToMeta`, `bulkSyncProductIdsToMeta`, `triggerMetaFeedUpload`, `/api/meta-sync/bulk`, `/api/meta-sync/delete`) MUST check `process.env.DISABLE_META_SYNC === 'true'` and `settings.meta_sync_enabled === true` **BEFORE** checking `META_CATALOG_ID` / `META_ACCESS_TOKEN`, querying products, calling Graph API, or writing to `meta_sync_log` / `products`.
   - When `meta_sync_enabled` is `false` in DB settings, missing Meta credentials MUST NEVER write `meta_sync_status = 'error'` to `products` or insert `'error'` rows into `meta_sync_log`.
   - When admin updates `store_settings`, `invalidateMetaSettingsCache()` clears the short in-memory cache immediately.

2. **ZERO External Sync / DB Writes Inside `/api/revalidate` Webhooks:**
   - `/api/revalidate` is fired by PostgreSQL triggers on table mutations (`products`, `product_variants`, etc.).
   - Calling `syncProductToMeta` (or writing `meta_sync_status`, `meta_sync_error`, `updated_at` back to `products`) inside `/api/revalidate` creates an infinite self-triggering loop (`UPDATE products → DB trigger → /api/revalidate → UPDATE products → DB trigger → ...`) and is strictly **BANNED**.
   - Real-time Meta sync runs exclusively on explicit admin actions (`lib/services/products/actions.ts`, `trash.ts`, `/api/meta-sync/*`), never from DB webhooks.

3. **Deep-Compare Loop Guard on Meta Status Columns:**
   - As defense-in-depth, `/api/revalidate` ignores `products` `UPDATE` payloads where only `META_ONLY_COLUMNS` (`meta_sync_status`, `meta_sync_error`, `meta_last_synced_at`, `updated_at`) changed, using `JSON.stringify` deep comparison for objects/arrays (never reference `!==`, which fails on `tags` / JSON columns).



## RULE E5 — Shared cart links (identities only, live re-read, never silent replace)
1. A shared cart link (`/cart?share=<token>`) may carry **only** `product_id` + `variant_id` + `modifier_ids[]` + `quantity`. Prices, discounts, customer data and PII must never travel in the link (token codec: `lib/cart/share-token.ts`).
2. On open, the cart is rebuilt server-side against the **live** catalog (`app/api/cart/restore/route.ts` + `getProductsByIds`): current price, flash-sale discount, current stock, inactive/deleted products skipped and reported. Never trust the link for money or availability.
3. Replacing a non-empty cart always asks first (toast action "Replace"); an empty cart is filled directly. A shared link must never wipe a visitor's own cart without consent.
4. Both endpoints are rate-limited (`checkRateLimit`, RULE ABUSE2), `no-store`, and clamp: ≤50 lines, qty ≤99, token ≤8 KB, malformed → empty.
5. One token format for every client — encoding lives in the API, not in components.

## RULE E6 — Smart sticky action bar (both cart steps)
1. ONE component owns it: `components/store/cart-container/StickyCheckoutBar.tsx`, used twice —
   **cart step** (`label="Checkout"`, secondary colour, navigates) and **checkout step**
   (`label="Confirm Order"`, primary colour, submits via `form="cart-checkout-form"`). Never fork a second bar.
2. It must sit at `bottom: var(--offset-cart-bar)` so it stays exactly one layer above the mobile bottom nav and clear of `env(safe-area-inset-bottom)`.
3. It appears **only** when the in-page CTA (`#cart-primary-checkout` / `#checkout-confirm-order`) has scrolled out of view (`IntersectionObserver`) — two identical CTAs must never be visible at once. Missing target → bar shows immediately.
4. The confirm variant MUST submit the existing form via the native `form` attribute — never duplicate `handleOrderSubmit`, never re-implement validation. `loading` disables it and shows "Processing…", so a double submit is impossible.
5. Colours come from theme variables (`var(--secondary)`/`var(--accent)` for cart, `var(--color-primary)` for confirm), never hardcoded hex — clones inherit their palette automatically.
6. `z-[var(--z-sticky-cta)]`, 44px targets, `active:scale-95`, and each step reserves `pb-28`/`pb-32` so the bar never covers content.
7. Any new storefront sticky CTA follows the same offset/z-index tokens (RULE DS1) — no ad-hoc `bottom-0` bars.

## RULE E7 — Shared wishlist links (merge, never replace)
1. A shared wishlist link (`/wishlist?share=<token>`) may carry **only product ids** (`lib/wishlist/share-token.ts`). Names, prices, images, stock and customer data are always re-read from the live catalog on open — never travel in the link.
2. Opening a link **merges** into the visitor's own wishlist (union, de-duplicated). Wishlist is additive, so replacing is banned — nothing of the visitor's list may ever be lost. Cart is the opposite case (RULE E5: ask before replacing).
3. Only products that are still sellable (active, not deleted, not trashed) are merged; the rest are counted and reported once ("N items no longer available"). Restore path: `app/api/wishlist/restore/route.ts` + `getProductsByIds`.
4. Caps: ≤100 ids, 8 KB token, malformed → empty. Both endpoints are rate-limited (`checkRateLimit`, RULE ABUSE2) and `no-store`.
5. One share UI + one codec for every list: `components/common/ShareLinkButton.tsx` (native share sheet → clipboard fallback) and `lib/share/token.ts` (base64url core). `ShareCartButton` is a thin wrapper — never fork a second share flow.

## RULE E8 — Coupon validation, authoritative order pricing & discount tracking (STRICT)
1. **One discount math engine:** `lib/pricing/discounts.ts` (`computeVolumeDiscount`, `computeCouponDiscount`, `computeOrderDiscountBreakdown`, `computeFinalTotal`, `extractCouponCodeFromNotes`) is the only source for volume/coupon discount math — cart UI and server order creation both call it; never duplicate the formulas.
2. **Server is the pricing authority:** `lib/services/orders/create.ts` recomputes the subtotal from cart lines, fetches `getSettings()` for live volume-discount rules, re-validates the submitted coupon (`discountCode`, legacy fallback from notes) against live `coupons` via `supabaseAdmin` (`active = true`, `min_cart_amount` enforced), recomputes volume + coupon discounts and final total, and overrides any client-submitted `subtotal`/`total`/`discountAmount`. Invalid/expired coupons throw a user-facing error and block the order.
3. **Persisted split:** orders store `discount_code`, `coupon_id` (FK to `coupons(id) ON DELETE SET NULL`), `coupon_discount_amount`, `volume_discount_amount`; `discount_amount = coupon_discount_amount + volume_discount_amount`. Migration: `supabase/migrations/20261217000000_order_coupon_tracking.sql`. Older orders default to `0` (columns NOT NULL DEFAULT 0); never backfill by guessing from notes.
4. **Reporting:** Admin Reporting's **Coupons** tab derives coupon usage (orders, coupon discount, volume discount, total discount, revenue) from non-cancelled/refunded orders using the persisted fields, never by re-parsing notes. Trashed orders stay excluded (RULE E3).

> **POS sync cache rule:** sync endpoints must use targeted batch revalidation only (`revalidateSyncBatch`), never full-site/layout purge — see RULE C21 in [08-caching-isr-ssr.md](08-caching-isr-ssr.md).


## RULE E9 — Store ↔ POS Authoritative Sync Operations Matrix & Flow-Tree Lock (MANDATORY)

### 1. Recommended vs Forbidden Paths
- **Master Rule:** E-store Admin is the **single source of truth** for Store-synced products (name, title, slug, description, price, compare price, cost, SKU, barcode, variants, images, stock, restock, adjust, archive/delete).
- **POS Rule:** Store-synced products (`product.storeSlug` set) are **100% Read-Only in POS** across the ENTIRE flow tree (header `Edit`, modal, `Restock`, `Adjust`, inline `Min Stock`, `VariantsBuilder`, table enable/disable, delete, bulk delete, `BatchStockInSystem`, `Purchase Order`). ONLY **POS Sale / Return / Refund / Void / Sale Edit** move their stock.
- **Forbidden (NOT recommended):** Direct raw SQL edits in Supabase Table Editor for routine stock/catalog changes — they bypass audit trail, actor name, order/ledger references, shared-pool validation, atomic bundles, and retry outbox.
- **Agent Rule:** When an owner asks an AI agent to change stock/price/name/image/variant, the agent MUST use **E-store official server actions / API / RPC (`apply_variant_stock_set` + `pushStockDelta` / `sendCatalogEvents` / `store-sync`)** — NEVER bare SQL `UPDATE` without syncing POS.

### 2. Full Operations Sync Matrix (Bundle-Wise Atomic, Zero Leakage)

| Operation | Where It Runs | Direction | Mechanism & Guarantees |
|---|---|---|---|
| **Name / Title / Description / Tags / SKU / Barcode / Category** | E-store Admin only | Store → POS | `sendCatalogEvents` (`after()`) → `store-sync action='catalog'` (`catalog_product_upsert`) + `pos_sync_outbox` retry. POS locked. |
| **Price / Compare Price / Cost** | E-store Admin only | Store → POS | Same atomic catalog event; never overwrites POS stock on conflict. |
| **Variants (add / edit / delete / size / color / swatch)** | E-store Admin only | Store → POS | `catalog_variant_upsert` / delete + `channel_catalog_map` variant-level mapping. |
| **Images / Gallery / Variant Images** | E-store Admin only | Store → POS | `image_register` (content-addressed SHA-256 copy into POS storage). |
| **In-Stock / Manual Stock Edit / Restock / Adjust** | E-store Admin only | Store → POS | `apply_variant_stock_set` (pool-aware) + atomic `stock_delta` bundle push via `after()`. POS `Restock`/`Adjust`/`BatchStockIn`/`PO` locked for `storeSlug` items. |
| **Online Order Created** | E-store checkout / admin | Store → POS | Deducts `-qty` atomically (pool-aware) + pushes **1 single-transaction `stock_bundle`** (`apply_store_stock_bundle`) with deterministic `operation_id`. |
| **Online Order Cancelled / Returned / Trashed** | E-store Admin | Store → POS | Restores `+qty` once (`stock_deducted_at` guard) + pushes atomic `stock_bundle`. |
| **Online Order Full Refund / Partial Refund** | E-store Admin | Store → POS | Full refund restores all lines via `restoreStockOnCancel`; partial line-item refund uses `restorePartialRefundStock(orderId, returnedItems)` (or `partialRefundItems` in `updateOrderDetails`) → restores ONLY returned lines atomically as a single `stock_bundle` (`+qty`). |
| **Online Order Edit / Un-Cancel** | E-store Admin | Store → POS | `adjustStockOnOrderEdit` computes exact signed `±delta` per variant; un-cancel uses `deductStockOnOrder` (never raw negative `restore_stock_on_cancel`). |
| **POS Sale / Sale Out** | POS Counter (online or offline→online) | POS → Store | Ledger insert triggers `0081` `pg_net` → resolves canonical `store_product_id`/`store_variant_id` via `channel_catalog_map` → `POST /api/sync/stock` (`apply_variant_stock_delta`) + pool siblings equalized. |
| **POS Return / Full Refund / Partial Refund / Void** | POS Counter | POS → Store | Restores exact `+qty` per line to `inventory_ledger` → `0081` server trigger pushes `+delta` to Store + pool siblings equalized + targeted `product-<slug>` cache purge. |
| **POS Sale/Movement Timeline** | POS Product Detail + Stock Timeline | Shared Classifier | `pos/src/lib/services/inventory/movementChannel.ts` classifies every ledger row as **`Online Store`** (`Online Sale`, `Online Cancel / Refund`, `Online Partial Refund`, `Online Order Edit`, `Online Order Trashed`, `Online Order Restored`, `Online Admin Adjustment`), **`Pool Sync`** (`Shared Pool Sync`), or **`POS`** (`POS Sale`, `POS Return`, `Sale Edited`, `Sale Deleted / Reversal`, `Restock / Purchase`). Online rows never masquerade as POS sales or trigger fake deleted-invoice errors. |
| **POS-Only Products (no `storeSlug`)** | POS only | Local/POS only | Full `Edit`, `Restock`, `Adjust`, `PO`, `Delete` remain active; never pushed to Store. |

### 3. Bundle-Wise Atomicity, Service-Layer Locks & Flow-Tree Rules
- **Bundle-Wise Only:** Multi-item Store → POS deltas go through `apply_store_stock_bundle` backed by `bundle_operations` — either ALL lines succeed or ALL roll back (zero partial deduction). Failed pushes queue in `pos_sync_outbox` (`event_type='stock_bundle'`).
- **Defense-in-Depth Locks on POS:** Every Store-synced item (`product.storeSlug` set) is blocked at **3 layers**: UI (`ProductDetailHeader`, `ProductModalMain`, `ProductOverviewView`, `ProductVariants`, `InventoryTable`), Handlers (`detailSave`, `detailRestock`, `detailAdjustment`, `useProductsListHandlers`, `BatchStockInSystem`, `usePurchaseOrder`, `usePurchaseOrderFormHandlers`), **AND Service Layer** (`productsService.update / delete / bulkDelete / bulkUpdate / adjustStock`).
- **Shared Stock Pools:** Every linked variant sharing `stock_pool_id` stays equal on BOTH Store (`variant_stock_pools`) and POS (`POOL_SYNC` in `0081`).
- **Real Health Check:** `GET /api/sync/push-all` & POS `StoreSyncConnection` read `get_pos_stock_health()` (`driftedPools`, `stockMismatches`, `pendingOutbox`) — never fake green count-only status.
- **Complete Flow-Tree Lock Rule:** Any future lock, permission, sync, or guard MUST be grepped and enforced across **UI + handler + bulk/batch/PO + service + API + DB RPC**.
- **100% Independence when OFF:** If POS sync is disabled or unconfigured, both apps work independently with zero blocking or errors.

### 4. Store ↔ POS Agent Playbook (Read Before Every Stock/Catalog Task)
Whenever the owner asks an agent to update **any** product, variant, image, price, stock, restock, order, cancel, refund, partial refund, return, void, or trash:
1. **Never** run raw SQL `UPDATE products` / `UPDATE product_variants` for stock or catalog changes — always go through E-store Admin server actions / `apply_variant_stock_set` + `pushOrderStockDeltaToPos` + `sendCatalogEvents` (and verify POS `channel_catalog_map` + `get_pos_stock_health()`).
2. **Always** treat `E-store` as the single master for `storeSlug` products; **never** unlock or run manual `Edit`/`Restock`/`Adjust`/`PO`/`Delete` on POS for Store-synced products.
3. **Partial refund / return:** pass only the returned line items to `restorePartialRefundStock(orderId, returnedItems)` (or `partialRefundItems` in `updateOrderDetails`).
4. **Trash / restore order:** always check `shouldRestoreStock(orderSnap.status, 'cancelled')` so `cancelled`, `refunded`, AND `returned` orders never double-restore or get wrongly re-deducted.
5. **After any change:** verify `get_pos_stock_health()` reports `drifted_pools: 0`, check `pos_sync_outbox` has no stuck failed rows, and confirm the POS Movement History / Stock Timeline shows the exact `Online Store` vs `POS` vs `Pool Sync` badge.
6. **Deploy parity:** Apply every `e-store` change identically to BOTH **TotVogue** (`totvoguepk-bot/zaynahsestore-tv`) AND **JeanZone** (`jeanzone111-ux/jeanzoneestore`), and push `pos` ONLY to `shoaibzaynah/totvogue-pos`.
