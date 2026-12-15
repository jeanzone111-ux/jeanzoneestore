# Shared Cart Link + Smart Sticky Checkout

Two connected cart upgrades, same files, zero per-store hardcoding.
Works on **all 5 stores** (VPS + Vercel) and every future clone.

---

## 1. Shared cart link (`/cart?share=<token>`)

### What a visitor sees
1. On `/cart`, a **Share Cart** chip sits in the header (and a compact icon in the
   sticky bar). Tap → native share sheet on phones (`navigator.share`), clipboard
   copy on desktop ("Cart link copied — share it anywhere").
2. Whoever opens the link gets the exact same items — correct variant, correct
   modifiers, correct quantities — rebuilt from the **live catalog**.
3. Empty cart → items are added instantly (`Shared cart loaded — 3 items`).
   Non-empty cart → a toast asks `Replace your current cart?` with a **Replace**
   action, so a shared link can never silently wipe someone's own cart.
4. Sold-out / deleted / inactive items are never added; they are reported once
   ("Sold out: …" / "2 items no longer available").
5. The token is stripped from the URL right after the cart is applied
   (`router.replace('/cart')`), so refreshes and back-navigation don't re-apply it.

### Security / data rules (non-negotiable)
- The link carries **identities only**: `product_id`, `variant_id`,
  `modifier_ids[]`, `quantity`. **Never** prices, never customer data, never PII.
- Prices and stock are re-read server-side on open, so a shared link can never
  lock an old price or oversell. Flash-sale discounts are applied by the same
  mapper the storefront uses.
- Quantities are clamped to live stock; non-stock items (`is_service`,
  `is_preorder`) keep their quantity.
- Token is base64url JSON, max 50 distinct lines, max qty 99, 8 KB cap,
  malformed input decodes to `[]` (never throws).
- Both endpoints are rate-limited (`checkRateLimit`, RULE ABUSE2) and return
  `Cache-Control: no-store`.

### Files
| Purpose | File |
|---|---|
| Token codec + sanitising (SSOT) | `lib/cart/share-token.ts` |
| Create link (POST `{ lines } → { url, token }`) | `app/api/cart/share/route.ts` |
| Rebuild cart from live DB (GET `?token=`) | `app/api/cart/restore/route.ts` |
| Batch product fetch (1 query for N ids) | `lib/services/products/queries.ts` → `getProductsByIds` |
| Cart replace action | `lib/store/cartStore.ts` → `replaceItems` |
| Share button (native sheet → clipboard) | `components/store/cart-container/ShareCartButton.tsx` |
| Apply incoming token | `components/store/cart-container/hooks/useSharedCartRestore.ts` |

### Manual test
1. Add 2 items (one with a size/variant) → `/cart` → **Share Cart** → copy link.
2. Open the link in a private window → same items, same variants, same qty.
3. Open it again while that cart already has items → replace prompt appears.
4. Set a variant's stock to `0` in admin → open the link → that line is skipped
   and reported, the rest still load.

---

## 2. Smart sticky checkout bar

`components/store/cart-container/StickyCheckoutBar.tsx`, rendered by
`components/store/CartContainer.tsx` (cart step only).

- **App-style placement on phones:** `bottom: var(--offset-cart-bar)` = bottom-nav
  height + `env(safe-area-inset-bottom)` + gap → the bar always sits exactly one
  layer above the mobile bottom nav, never under the home indicator.
- **All devices:** floating pill, `max-w-md` on phones, `max-w-2xl` from `md` up,
  `z-[var(--z-sticky-cta)]` (below cart bar, nav and modals — no collisions).
- **Smart visibility:** an `IntersectionObserver` watches the in-page
  `#cart-primary-checkout` button. The bar only appears once that button has
  scrolled out of view, so two checkout CTAs are never visible at the same time.
- **Content:** item count + live total + share icon + `Checkout` (44px target,
  `active:scale-95`). Colours come from `var(--secondary)` / `var(--accent)`, so
  every store's theme applies automatically.
- The cart view reserves bottom space (`pb-28 md:pb-24`) so the bar never covers
  the last row of content.

### Customizer / theme notes
- No new settings: the bar follows the existing theme tokens.
- If a store hides the in-page CTA in future, the bar shows immediately
  (observer falls back to "always visible" when the target is missing).
