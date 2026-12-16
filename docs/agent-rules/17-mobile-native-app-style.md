> **Canonical UI law:** `AGENTS.md` → "STRICT UI RULES". Native-app feel = instant <0.1s press feedback, loader on the tapped control + disabled, success/error feedback, instant navigation with progress/skeleton, safe-area respect, reduced-motion support, zero `backdrop-blur`, and bars never covering inputs when the keyboard is open. Run `npm run ui:check`.

# 17 — Mobile Card / Native App Style Rules

## Visual style (modern native-app feel)
- Rounded corners: consistent scale `rounded-xl`/`rounded-2xl` — sharp corners banned.
- Soft, elevation-based shadows — not harsh borders (`shadow-sm`/`shadow-md` scale).
- Card padding: `p-4` mobile, `p-5`/`p-6` desktop — no hardcoded values.
- Bottom sheet / drawer pattern for mobile actions (not full modal on small screens).
- Sticky bottom nav / action bar on mobile (cart, checkout, save).
- Pull-to-refresh where relevant (order list, product list).
- Micro-interactions: tap scale (`active:scale-95`), smooth transitions (150–200ms).

## Card component rules
- One `BaseCard` component — `ProductCard`, `OrderCard`, `StatCard` all extend it.
- Consistent card anatomy: image/icon top → title → meta/subtext → action row bottom.
- Swipe actions on mobile cards (edit/delete) — same gesture pattern everywhere.

## Responsive rules
- Mobile-first build: design mobile layout first, then add `sm:`/`md:`/`lg:` breakpoints.
- Grid: mobile = 1–2 col, tablet = 2–3 col, desktop = 3–4 col — consistent across store/admin.
- Touch targets minimum 44px height (buttons, icons, chips).
- Responsive font scale (`text-sm` mobile → `text-base` desktop) via a single typography scale, never per-page overrides.

## Anti-patterns
- ❌ Different card style on store vs. admin without reason.
- ❌ Desktop-first design squeezed onto mobile.
- ❌ Every page has its own bottom-sheet/modal pattern.
- ❌ Inconsistent corner-radius/shadow across cards.

## RULE M1 — Breakpoints
```
Default (mobile): 375px+
sm: 640px+   ← tablet portrait
md: 768px+   ← tablet landscape
lg: 1024px+  ← desktop
xl: 1280px+  ← wide desktop
```

## RULE M2 — Sticky cart bar
Always visible on mobile when cart has items:
```tsx
<div className="fixed bottom-0 left-0 right-0 z-50 md:hidden">
  <CartBar />
</div>
```

## RULE M3 — Touch gestures
- Product images: swipeable gallery (embla-carousel).
- Cart sheet: swipe down to close.
- Category filter: horizontal scroll, no wrap.

## RULE M4 — Touch-first scrollable overlays (v1.0.8)
All overlays, popups, filters, search-suggestion pools, and mobile drawer menus must scroll naturally from the top down:
- `overscroll-contain`, `touch-pan-y` enabled, no nested scroll containers hijacking touch gestures.
- **Scrolling smoothness**: all scrollable modal lists/cards/tables/dropdowns declare `overscroll-contain touch-pan-y` + inline `style={{ WebkitOverflowScrolling: 'touch' }}` for native momentum scrolling on iOS Safari/WebKit.

## RULE M5 — Desktop/mobile jitter prevention
CPU-heavy blur styles (`backdrop-blur-sm`, `backdrop-blur-xs`) on modals/filter overlays are forbidden — only high-contrast solid options (`bg-black/60`). GPU acceleration triggers `will-change-transform` + `transform-gpu` are mandatory on scrollable layers.

## RULE M6 — Single-Card Scroll Focus & Dynamic Proximity Algorithm
On touch/mobile catalog grids, exactly **one** card at a time holds `.is-in-focus` / `.active-card`
— the card nearest the mobile reading band. That focused card plays its hover image (2nd image /
zoom / slide etc.) AND spawns the quick-action icons (wishlist / quick-view / cart). This is the
Shopify-style behavior the store owner requires.

Implementation is the ONE shared coordinator `lib/hooks/useMobileCardFocus.ts`
(`MobileCardFocusManager` — a rAF-coalesced IntersectionObserver singleton). Do not hand-roll a
second scroll/focus mechanism (RULE SSOT1).
- **Dynamic Bounding Box**: read dimensions via `el.getBoundingClientRect()` every eval — never
  hardcode heights. Works with all theme aspect ratios (`square`, `3/4`, natural, compact).
- **Sweet-Spot Distance**: weighted Euclidean distance from card center to the mobile focal target
  (`window.innerHeight * 0.45`, `targetX = lastTouchX`); vertical weight 1.4.
- **18% Hysteresis Lock**: active card keeps focus until a neighbor is >18% closer
  (`effectiveDist = active ? dist * 0.82 : dist`) → no left/right flicker.
- **Direct Tap Override**: tapping a card locks focus for 750ms (`manualLockUntil`) so micro-scroll
  inertia doesn't dismiss it.
- **Action Icons**: hidden by default on touch; spawn on `.active-card` with hardware-accelerated
  `translate3d(0,0,0)`, `will-change: transform, opacity`, staggered delays (see `customCss.tsx`).
- **Navigation (Shopify single-tap)**: transparent full-card overlay `Link` at `z-[1]` → tap anywhere
  on the tile (image included) navigates directly to the product; title `Link` at `z-[2]`; action
  icons at `z-[25]` win over the overlay so their taps fire their own action, never navigate.
- **Desktop** (`@media (hover: hover) and (pointer: fine)`): pure CSS `:hover` drives the same reveal.
- The admin customizer preview toggles `.is-in-focus`/`.active-card` explicitly (deliberate
  simulation, allowed).
- Full guide: `docs/UI_RULES.md` §10 (RULE UI-CARD-INTERACTION) + `lib/hooks/useMobileCardFocus.ts`.

---

## RULE M7 — Scroll Snap-Back Prevention (MANDATORY)
**Problem fixed:** `#admin-main-content` was missing `overscroll-behavior-y: none` — macOS/iOS rubber-band bounce made scroll snap back at page edges, feeling like "koi kheench raha ho."

**Rules:**
1. Every primary scroll container (admin main, store page, drawer) MUST declare `overscroll-y-none` (Tailwind) OR `overscroll-behavior-y: none` (CSS).
2. In `globals.css`, `#admin-main-content` always has `overscroll-behavior-y: none`.
3. For store-side scrollable containers, use `overscroll-contain` (allows parent chain scroll, but no bounce).
4. NEVER use `overscroll-behavior: auto` (browser default) on any primary scroll container.

```tsx
// ✅ Correct — admin main content
<main id="admin-main-content" className="... overflow-y-auto overscroll-y-none">

// ✅ Correct — modal inner scroll
<div className="flex-1 overflow-y-auto overscroll-contain">

// ❌ Wrong — no overscroll rule = rubber-band bounce
<main className="overflow-y-auto">
```

---

## RULE M8 — No Global DOM Scroll Mutation (MANDATORY)
**Problem fixed:** `ReviewDetailSheet` was setting `document.documentElement.style.overscrollBehaviorY = 'contain'` on the `<html>` element. When the component unmounted abnormally (fast route change), the cleanup never ran → scroll stuck globally forever.

**Rules:**
1. **NEVER** mutate `document.documentElement.style.*` for scroll/overflow control in any component.
2. **NEVER** set `document.body.style.overflow = 'auto'` in cleanup — use `''` (empty string) to restore browser default.
3. Use the shared `lib/hooks/useBodyScrollLock.ts` hook for all body scroll locking — it reference-counts locks so they clean up safely.
4. If a component must lock scroll directly (legacy), ALWAYS restore to `''` not `'auto'` in the `useEffect` cleanup.

```ts
// ✅ Correct cleanup
useEffect(() => {
  document.body.style.overflow = 'hidden';
  return () => { document.body.style.overflow = ''; }; // '' = browser default
}, []);

// ❌ Wrong — 'auto' overrides other scroll managers
return () => { document.body.style.overflow = 'auto'; };

// ❌ Never — pollutes the root <html> element globally
document.documentElement.style.overscrollBehaviorY = 'contain';
```

---

## RULE M9 — Admin Sticky Action Bars (MANDATORY)
**Problem fixed:** Action bars (`ProductSaveBar`, `SettingsSaveBar`, `InventorySaveBar`) were floating 200px+ high up on mobile ("kafi upper h", "stil ziada upper h") because parent containers had `pb-36` padding traps, mobile bottom nav was `h-16`, and sticky offset was `bottom-16` / `bottom-4rem` adding double padding.

**Rules:**
1. Mobile bottom nav bar is standard `h-14` (56px = 3.5rem).
2. All admin sticky action bars MUST use:
   `sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 left-0 right-0 z-30`
3. **NEVER** add excessive bottom padding (`pb-36`, `pb-24`) to parent `<form>` or page containers — sticky elements are bound to their parent container; large parent padding pushes sticky bars into mid-air!
4. Keep action bar compact: `py-2 sm:py-2.5 px-3 sm:px-6`, sleek buttons `min-h-[36px] sm:min-h-[38px]`, and clean **fully opaque** background (`bg-white dark:bg-[#16162a] border-t border-gray-200/90 dark:border-gray-800 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] rounded-t-xl`).

```tsx
// ✅ Correct — well-aligned sticky action bar directly above mobile bottom nav
<div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 left-0 right-0 z-30 bg-white dark:bg-[#16162a] border-t border-gray-200/90 dark:border-gray-800 px-3 sm:px-6 py-2 sm:py-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] rounded-t-xl transition-all">
  {/* action bar content */}
</div>

// ❌ Wrong — parent has pb-36 which traps sticky element 144px above the bottom
<form className="space-y-4 pb-36">
  <ProductSaveBar className="sticky bottom-16" />
</form>
```

---

## RULE M10 — backdrop-blur Banned on Scroll-Adjacent Elements (MANDATORY)
**Problem fixed:** `backdrop-blur-xl` on `AdminHeader` and `backdrop-blur-md` on `ProductSaveBar` + `AdminMobileBottomBar` caused the GPU to repaint the ENTIRE page on every scroll pixel → visible flicker, fade-in/out of content, lag.

**Rules:**
1. **NEVER** use `backdrop-blur-*` on any element that is `fixed`, `sticky`, or sits adjacent to a scrollable container.
2. Use **fully opaque backgrounds** instead: `bg-white` / `dark:bg-[#16162a]` (no low-alpha `/95`–`/99` surfaces on bottom bars — content behind must not bleed through).
3. `backdrop-blur` is ONLY permitted on full-screen modal overlays (`fixed inset-0`) where no scrollable content is behind it.
4. Also banned: `transition-all` and `transition-colors` on form card wrappers — these trigger on every parent re-render during scroll. Use targeted transitions on interactive elements only (`transition-colors` on buttons is fine).
5. `animate-pulse` / `animate-bounce` on elements inside scroll containers = constant GPU animation layers. Move them to isolated absolutely-positioned elements or remove.

```tsx
// ✅ Correct — solid, no blur
<header className="fixed ... bg-white dark:bg-[#0c0c16] border-b border-gray-200">

// ❌ Wrong — full repaint every scroll frame
<header className="fixed ... bg-white/90 backdrop-blur-xl">

// ✅ OK — full screen modal overlay (nothing scrollable behind it)
<div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[1000]">
```


---

## RULE M10b — Zero backdrop-blur, app-wide (ENFORCED 2026-10)
RULE M10 extended to the WHOLE project (admin + storefront), not just AdminHeader/save bars. **No `backdrop-blur-*` class may exist anywhere** — it was removed from all 24 files / 36 occurrences (modals, overlays, sticky bars, nav dropdowns, mobile bottom nav, cart bar, product-card action chips, traffic map chrome, recent-buyer ticker, etc.) because the GPU repaints the whole page on every scroll frame → the "janky scroll + blur flicker" bug. All those elements already carry a solid/opacity background (`bg-black/60`, `bg-white/95`, `bg-[#1a1a2e]`), so the blur added cost with no visual necessity.
- Verify before finishing any UI task: `grep -rn "backdrop-blur" app components` MUST return **0**.
- Use solid/opacity backgrounds instead. Never re-introduce `backdrop-blur` even on full-screen overlays — the opacity background already provides the contrast.

## RULE AUIX1 — Admin UI/UX + Responsive checklist (MANDATORY on every new/edited admin page)
Breakpoints to test: 320 · 360 · 390 · 768 · 1024 · 1280 · 1440 · 1920+.
- No horizontal page overflow at any width; wide screens use a sensible max-width (no stretched/empty layouts).
- No fixed pixel widths on inputs; use `min-w-0` on flex/grid children; grids collapse 4 → 2 → 1.
- Tables: horizontal scroll with sticky first column on tablet; card-list layout on mobile.
- Sticky bars (save bars, tab bars) never cover content: add bottom padding / safe-area insets (`pb-36 sm:pb-20`, `env(safe-area-inset-*)`).
- Modals/drawers: bottom-sheet on mobile, centered on desktop, scrollable body with `flex-1 min-h-0 overflow-y-auto overscroll-contain`, fixed header/footer, no cut content (RULE UI-POPUP-SCROLL + shared `useBodyScrollLock`).
- Touch targets ≥ 44px; inputs 16px to avoid iOS zoom; safe-area support; use `dvh` not `vh`.
- Loading skeletons (no blank/zero flashes); clear empty + error states with retry.
- ONE design system: same spacing scale, radius, shadows, font sizes, button/input heights, badge colors, card style, icon size. Extract shared components; remove one-off styles (RULE SSOT1 / rule 15).
- No `backdrop-blur` (RULE M10b); no `transition-all` on scroll-adjacent card wrappers; no `animate-*` inside scroll containers.
- Accessibility: WCAG AA contrast, keyboard nav, aria-labels on icon-only buttons.
- Cache/revalidate after saves via `lib/revalidate.ts`; Purge Cache reflects on live store.
- Every new/edited admin page MUST pass this checklist before the task is considered done.

## RULE M11 — Opaque Bottom Bars & Contrast-Safe Mobile Nav (MANDATORY)
1. **Opaque bar surfaces only:** bottom nav, sticky checkout/action bars, cookie banner and admin save bars use `bg-white dark:bg-[#16162a]` (fully solid) — never `bg-white/95..99`, never `bg-[#16162a]/9x`, never `backdrop-blur`. Low-alpha values either fail to generate or let scrolled content visibly bleed through the bar.
2. **Contrast-safe active nav tokens:** `components/common/ThemeStyleRegistry.tsx` computes `--mobile-nav-bg`, `--mobile-nav-active-bg` and `--mobile-nav-active-ink` from the store palette, checking 4.5:1 contrast against the nav surface and falling back to theme ink when the store primary is unreadable. `components/common/MobileBottomNav.tsx` MUST consume these variables for background, active icon container tint, active label ink and active pip — never hardcode `--color-primary` for active nav state.
3. **Forced-transparent rule stays narrow:** the nav transparency override targets label spans only (`a > span:not(.nav-count-badge)` etc.) so active tint pills and count badges are not erased.
4. **Shared product title:** cart / checkout success / order result / account order lines / shop list cards use `components/common/ProductTitle.tsx` (`ProductTitle` with `titleLineLimit`), which applies `getSharedTitleClampClass`; keep price columns `shrink-0`. No one-off `line-clamp-*` product names on money surfaces.

## PRODUCT TAP FEEDBACK (cross-reference — RULE F1b)
A tap on a product card must produce visible motion within one frame (dim + spinner via
`components/store/product-card/ProductOpenOverlay.tsx`) and must never wait on a cold RSC
roundtrip (intent + settle prefetch via `components/store/product-card/hooks/useProductOpenIntent.ts`).
Full rule: [03-frontend-nextjs-react.md](03-frontend-nextjs-react.md) RULE F1b.
