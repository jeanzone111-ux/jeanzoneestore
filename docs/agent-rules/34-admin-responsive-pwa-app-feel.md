# 34 — RULE PWA1: Admin Responsive PWA & Native Phone App UI System (MANDATORY)

> **Scope**: Strictly enforced on ALL Admin Dashboards, Management Portals, POS Systems, Courier Manager, and Internal Tools across all clone stores (`/admin/*`, POS, standalone manager apps).
> **Canonical UI law:** `AGENTS.md` → "STRICT UI RULES" applies in full to /admin, POS and PWA: every clickable has instant press feedback, every async control loader+disabled+outcome, shared primitives only, fast save with visible status, zero one-off buttons, zero `backdrop-blur`. Run `npm run ui:check`.
> Read this before ANY UI, layout, page, popup, navigation, or styling work on the admin side.

---

## 1. Golden Rules (Non-Negotiable)
1. **Phone and desktop are built TOGETHER in the same component** — Never ship one without the other.
2. **A UI task never changes business logic, APIs, database, auth, routes, or stored data**.
3. **If a UI change needs a logic change, STOP and ask**.
4. **Never remove any existing feature, field, filter, or action** — If something cannot fit on mobile screen, move it to a sub-sheet or "More" drawer; do NOT delete it.
5. **Zero Data Loss & Inventory Verification**: Before touching any screen, list every action, tab, and filter. Nothing may disappear.

---

## 2. Breakpoints & Layout Architecture
* **Under 860px (< 860px): Native Mobile App UI (`touch-first`)**
* **860px and Above (≥ 860px): Desktop Dashboard UI (`keyboard/mouse`)**
* Switch layout with CSS and responsive components. Never build two separate apps and never use iframes.

---

## 3. Phone Layout Hierarchy (< 860px)
```
+-----------------------------------+  Top safe area (notch, Dynamic Island)
| Compact Header / Back Bar (Sticky)|  44px min height, back button on pushed screens
| Large Screen / Section Title      |  Text-xl/2xl, clear hierarchy
| Content Area (Lists, Cards)       |  Scrolls inside screen with smooth momentum
+-----------------------------------+
| Bottom Tab Bar (Max 5 Tabs)       |  Fixed, above home indicator (safe-area-inset-bottom)
+-----------------------------------+  Bottom safe area
```
1. **Navigation**: Bottom Tab Bar (Maximum 5 items). Extra items go under a dedicated "More" screen/sheet. No collapsible sidebar on phone.
2. **Header**: Sticky, respects the notch (`pt-[env(safe-area-inset-top)]`). Back button appears only on drill-down / pushed screens.
3. **Footer**: Hidden on phone in admin. Status bars collapse into simple top indicators.
4. **Content Padding**: Bottom padding of content MUST clear the bottom tab bar plus the home indicator (`pb-24` minimum).
5. **Landscape**: Left and right safe areas (`env(safe-area-inset-left)`, `env(safe-area-inset-right)`) respected.

---

## 4. Desktop Layout Hierarchy (≥ 860px)
* **Sidebar**: Collapsible left sidebar with smart scrollbar.
* **Top Bar**: Sticky header with breadcrumbs, quick search, theme toggle, and user profile.
* **Content**: Centered content container (`max-w-[1280px]` or `max-w-[1440px]`), dense data presentation.
* **Tables**: Sticky header tables with horizontal card scroll for dense columns, stat strips, right-side detail drawer.

---

## 5. Component Transformation Matrix (Desktop ➔ Mobile Phone)

| Desktop Element (≥ 860px) | Mobile Phone Native Equivalent (< 860px) | Implementation Standard |
| :--- | :--- | :--- |
| **Wide Data Table** | **Grouped Card List** | Each row becomes a high-density touch card showing key fields + status dot. Tap card to open full details. |
| **Centered Modal Dialog** | **Native Bottom Sheet** | Slides up from bottom (`max-h-[92dvh]`), drag handle at top, inner scrolling, fixed bottom action buttons. |
| **Side Detail Drawer** | **Full / Half Bottom Sheet** | Replaces slide-over drawer with smooth bottom sheet or full-screen pushed sheet. |
| **Inline Filter Toolbar** | **Filter Sheet Button + Modal** | Single "Filters (N active)" button opening a bottom sheet with grouped chips and sliders. |
| **Hover Actions / Menus** | **Always-Visible / Tap Actions** | Touch has no hover: Action icons, swipe-to-reveal, or 3-dots `More` menu. |
| **Toast Notifications (Top-Right)**| **Full-Width Top Banner / Pill** | Floats below notch (`top-safe`), full-width centered pill with haptic-like animation. |

---

## 6. Sizing, Touch & Keyboard Rules (All Phones)
1. **Dynamic Viewport Height**: Always use `100dvh` or `min-h-[100dvh]`, NEVER a fixed `100vh` (avoids address bar jump).
2. **Touch Targets**: Minimum `44px × 44px` for all interactive elements, buttons, icons, and checkboxes.
3. **Form Inputs**: Minimum `16px` font size (`text-base sm:text-sm`) to strictly prevent iOS Safari auto-zoom on input focus.
4. **No Horizontal Page Overflow**: The root layout has `overflow-x-hidden`. Wide data scrolls strictly inside its own container/card.
5. **Typography**: Text truncates with clean ellipsis (`truncate`). Numbers and prices use tabular figures (`font-mono` or `tabular-nums`).
6. **Virtual Keyboard Handling**: When keyboard opens, the focused input field and primary submit button stay visible (`overscroll-contain`, scroll-into-view).
7. **Hardware Support**: Tested and verified on small Android (360px), iPhone SE (375px), iPhone Pro/Max (390px/430px), foldables, and iPad.

---

## 7. PWA Essentials & Native App Feel
* **Viewport**: Covers full screen including notch (`viewport-fit=cover`).
* **Theme Color**: Meta `theme-color` configured for both light (`#ffffff`) and dark (`#0f0f1b`).
* **Installable**: Clean manifest, high-res PWA icons, `display: standalone`.
* **Reduced Motion**: Respect `prefers-reduced-motion: reduce` by replacing sliding animations with subtle opacity fades.

---

## 8. Design Language & Aesthetics (Admin/POS)
* **Palette**: One clean primary accent color. All other surfaces neutral gray/slate.
* **Status Indicators**: Status displayed as a **small colored dot (6px–8px) + plain text** (e.g., `● Shipped`, `● Delivered`, `● Pending`). No rainbow boxes or glowing tinted backgrounds.
* **Validation**: Warnings use soft muted background on the affected field only.
* **Radii & Grid**: 8px spacing grid. Cards use `rounded-xl` (12px–14px), bottom sheets use `rounded-t-[20px]`.
* **Tokens Only**: Light and dark mode driven entirely by semantic color tokens (`bg-surface`, `text-primary`, `border-subtle`). Zero arbitrary hex values.

---

## 9. Verification & "Definition of Done" Checklist
Before completing any UI change in Admin/POS:
- [ ] **Inventory Check**: Every tab, button, filter, and action from desktop exists on mobile.
- [ ] **Notch & Home Bar**: Content does not overlap top notch or bottom iOS home swipe indicator.
- [ ] **Tab Bar Clearance**: Page bottom has padding so bottom navigation never covers content or buttons.
- [ ] **Keyboard Test**: Opening keyboard on input fields does not break layout or hide submit button.
- [ ] **Theme Check**: Light mode and dark mode tested and contrast verified.
- [ ] **Zero Console Errors**: Clean runtime, zero unhandled exceptions.

---

## 10. Admin Orders Log & Detail Standards (RULE PWA2 — MANDATORY)
1. **Single Eye Icon Standard & Aligned Items Count**:
   - In Orders Log table (`OrderLogTable.tsx`) and mobile cards, render strictly **ONE eye icon (`<Eye className="w-3.5 h-3.5" />`) per order row/card**.
   - The eye icon belongs strictly in the **Items column/cell** next to the compact item count on a single line (`{count} item{count !== 1 ? 's' : ''} 👁️`).
   - Outside in the table, strictly show items count; NEVER render `(pcs)` outside in the table cell to prevent horizontal misalignment.
   - NEVER duplicate eye icons in the Order Number column (`TV-XXXX`) or inside mobile card headers. Clicking the row or order number navigates to full Order Detail; clicking the eye opens the Quick View modal.
2. **Compact Smart-Fit Item Titles & Grouped Badges**:
   - In Order Detail Canvas, Quick View modal, and Order Editor, product titles must be compact and smart-fit (`text-[12.5px] sm:text-[13px] font-bold text-gray-900 dark:text-white leading-snug line-clamp-1 sm:line-clamp-2`). Never render unconstrained 4+ line bloated titles.
   - Variant chips (`Size: 3-4y`, Color), quantity (`Qty: 1`), and unit pricing must be grouped into a single horizontal inline flex row with compact pills (`text-[10.5px] font-semibold`), never stacking 5–6 vertical lines per item.
3. **Realistic Orders Filtering & SSOT Fulfillment**:
   - Tab filters (`All`, `Unfulfilled`, `Unpaid`, `Open`, `Archived`) must filter at the Supabase database level so `count` and pagination are 100% accurate.
   - Single Source of Truth (`orderLogUtils.ts`): use `isOrderFulfilled(order)` and `isOrderUnfulfilled(order)`. Orders with status `shipped`, `out_for_delivery`, or `delivered` (or `fulfillment_status === 'fulfilled'`) are Fulfilled and must NEVER appear in the `Unfulfilled` tab or display an Unfulfilled badge.
   - Date filter options use standard Shopify ranges (`Today`, `Yesterday`, `Last 7 Days`, `Last 30 Days`, `Custom Range`), avoiding redundant or unindexed all-time filters.
4. **Shopify Polaris Style Order Quick View Modal**:
   - **Maximized Products Scroll Area**: The articles ordered list is the hero of the modal and takes primary vertical space (up to 380px–420px), displaying 5–6 products simultaneously with smooth internal scroll (`[scrollbar-width:thin]`).
   - **Smart Compact Metadata Strip**: Customer name, phone, delivery address, payment method, customer note (if present), and financial totals are consolidated into a sleek, unified, compact summary strip (~70px–90px) that NEVER gets cut off or pushed behind the footer.
   - **Stable Non-Jumping Dimensions**: Modal container height is strictly stable (`sm:!h-[670px]` desktop, `!h-[92dvh]` mobile) across navigation, keeping Next/Previous switcher buttons (`[ ← N of M → ]`) and Close button (`✕`) at the exact same screen coordinates.
5. **Direct Product Editor Link & External Icon Standard**:
   - Every ordered line item in Order Detail Canvas (`OrderDetailCanvas.tsx`) and Order Quick View Modal (`OrderQuickViewModal.tsx`) MUST render its product title as plain text (so it can be freely selected/copied without accidental navigation).
   - Accompany the title with a clean, dedicated external link icon (`<ExternalLink className="w-3.5 h-3.5" />`) that serves as the ONLY clickable link to open `/admin/products/[product_id]` in a new tab (`target="_blank" rel="noopener noreferrer"`). Admin merchants must never be forced to copy IDs or manually search the catalog to inspect or edit a product appearing in an order, while title clicks remain non-redirecting.

---

## 11. Orders & Abandoned Carts Detail UI Parity (RULE PWA3 — MANDATORY SSOT)
1. **Single Shared UI Standard Across Orders & Abandoned Carts**:
   - Admin **Orders** and **Abandoned Carts** detail views (`OrderDetailCanvas`, `OrderCustomerCard`, `AbandonedCartDetailCanvas`) MUST always share the exact same layout, semantic field color-coding, Copy controls, timeline/notes editing, and quick actions via shared SSOT components (`StructuredNotesList`, `AdminCustomerInfoBody`).
   - Never add a Copy button, highlight, badge, or field layout to only one of them — any Customer, Notes, Address, Timeline, or Item display improvement MUST apply identically to both Orders and Abandoned Carts via the shared component.

---

## 12. Universal PWA Pull-to-Refresh Standard — Storefront + Admin (RULE PWA4 — MANDATORY SSOT)
1. **One shared gesture + tray everywhere (`PullToRefresh`)**:
   - Every touch/PWA surface — **all storefront pages** (`app/(store)/layout.tsx`) and **all admin pages/tabs** (`app/admin/AdminClientLayout.tsx`) — uses the SAME shared `components/common/PullToRefresh.tsx` component and `lib/utils/pullRefresh.ts` registry (`usePullToRefresh(handler)`, `triggerPullRefresh()`). Never hand-roll per-page touch-pull handlers, never fork an admin-only copy.
   - At top scroll (`scrollTop <= 1` / `window.scrollY <= 1`) a downward pull reveals the shared floating pill (`Pull to refresh` → `Release to refresh` → `Refreshing...`). Trigger is measured on **real finger travel** (`TRIGGER_TRAVEL_PX = 50` after a 10px dead zone), not the damped visual height, so copy and firing always agree.
   - The pill renders through the shared `Portal` (`components/common/Portal.tsx`) into `document.body` — fixed at the top with safe-area padding (`--z-pull-refresh: 110`) — so it can never be clipped/covered by admin inner-scroll containers or sticky headers. It is **fully visible** while pulling or refreshing (`translateY(0)`, opacity 1) and hidden off-screen (`translateY(calc(-100% - 8px))`) otherwise. Never add a low-progress fade that makes it appear missing. It never shifts layout. Minimum visual spin (`450ms`) + safety timeout (`10s`) prevent flicker or hangs.
   - Touch listeners attach at `document` level (`touchstart` passive, `touchmove` non-passive, `touchend`/`touchcancel` passive) so touches inside nested scroll ancestors still register. In admin the gesture is scoped to `#admin-main-content` **plus** the top `header` (a pull starting on the header is valid); sidebar/bottom-nav touches are ignored. Targets may be any `Element` (SVG icons included). Never treat `.cursor-grab` as an ignore target — tab/filter rows use it and pulls from the top filter row must work.
   - `html` and `body` both set `overscroll-behavior-y: none` in `app/globals.css` so Android Chrome's native pull-to-refresh never steals the gesture from the shared pill.
2. **Mount + refresh behavior (content-only, never a full reload):**
   - **Storefront:** mounted once in `app/(store)/layout.tsx` with no scroll ref (window-scrolling). Release runs registered `usePullToRefresh` handlers + `router.refresh()` so the current route's server data refreshes while nav/cart/bottom-bar stay mounted and scroll position is preserved.
   - **Admin:** mounted once in `app/admin/AdminClientLayout.tsx` on `<main id="admin-main-content">` with `onRefresh={handlePullRefresh}` = `notifyAdminCountsChanged()` → `await triggerPullRefresh()` → `router.refresh()` → **if no page subscribed, bump a key to remount the page subtree** (client `useEffect` fetches otherwise don't rerun). Never change the `triggerPullRefresh()` boolean return contract.
   - Client-fetched views (admin Orders/Customers/Reviews/Messages/Leads/Abandoned Carts, storefront client-fetched tabs) register silent refetch callbacks via the shared `usePullToRefresh(handler)` hook so active filters/tabs reload without blank skeletons. A spinning pill without real refetch (cache invalidation + fresh API/server render) is a bug — e.g. Orders tab invalidates the orders SWR cache and refetches `/api/admin/orders` with `cache: 'no-store'`.
3. **Gesture conflict & safety guards:**
   - MUST NOT activate when scrolled down, inside open modals/drawers/dialogs (`[role="dialog"]`, `[aria-modal="true"]`, `.modal-overlay`), inside nested scrolled containers, on horizontal swipes (tabs/carousels), or inside text inputs / drag handles (`data-no-ptr` opt-out exists).
   - Works for both window scroll (storefront) and inner scroll container (admin `#admin-main-content`).
   - Specifically must NOT ignore `.cursor-grab` elements (Orders tab filter rows) nor SVG child targets.

## 13. Never-Stuck Actions & Shared Action Menu (RULE PWA5 — MANDATORY SSOT)

**Symptom this rule exists to kill (real report):** "kuch time use ke baad koi button kaam nahi karta, aur kahin loading animation bhi nahi aati." Root cause: a pending flag that drives `pointer-events-none` / `disabled` was cleared only on the request's *happy path*. One hung fetch on a slow connection, or a superseded navigation whose callback early-returned, left the screen permanently non-interactive with no visible feedback.

1. **No pending flag may block the UI without a watchdog.**
   - Any state that makes a region non-interactive (`pointer-events-none`, `disabled`, full-screen overlay) MUST be reset by a `finally` block **and** by a timeout watchdog (order detail: `NAV_WATCHDOG_MS = 10s`).
   - Any request that can leave such a flag ON MUST be abortable: `AbortController` + explicit timeout (`NAV_FETCH_TIMEOUT_MS = 7s` for adjacent-order loads, `12s` for `Orders Log` list fetch). NEVER `await fetch()` unbounded before a UI-locking flag is cleared.
   - Cleared in a `finally`, never only on success. Reference implementation: `components/admin/order-detail/hooks/useOrderDetailState.ts`.
2. **Every pending state must be visible.**
   - A blocking/pending action MUST show motion within one frame: the thin progress bar under the Order Detail header, table skeleton rows, or a spinner inside the tapped control. Silent pending = a bug (RULE DS27).
3. **ONE shared "More actions" menu — `components/admin/shared/ActionMenu.tsx`.**
   - Never hand-roll an `absolute` dropdown with its own `fixed inset-0` backdrop. Absolute menus get clipped by the sticky admin header and drift off-screen at 320–390px (the "More options adhoora dikhta hai" report).
   - `ActionMenu` renders through the shared overlay system (RULE MODAL1): bottom sheet on phones, centered dialog on sm+, 44px minimum row height (RULE PWA1), scrollable when long, safe-area padded, always closes on tap **before** running the action.
   - Menu items are declared once as a typed array (`ActionMenuItem[]`) and shared by every breakpoint; conditional rows use `false | null` entries, never duplicated menu markup.
4. **Decorative thumbnails carry no duplicate text.**
   - A product thumbnail sitting next to its visible product title is decorative → `alt=""` and **no** `title` attribute equal to the visible name. Duplicating the name in `alt`/`title` made copied text and screen readers repeat every product twice (RULE PWA2 item titles stay single-source).
