> **Canonical UI law:** `AGENTS.md` → "STRICT UI RULES". Shared primitives are mandatory (RULE SSOT-UI1): use the canonical `Button`/loader/modal/header/toast primitive, extend it if needed, never fork. Every async control shows busy on itself, disables while busy, prevents double-submit, and reports success/error. Run `npm run ui:check`.

# 15 — Shared Components / UI Modules (SHARED_MODULES_RULE, STRICTLY ENFORCED)

Any new page/feature in `/admin` or `/store` MUST reuse these shared modules. If a pattern doesn't exist yet, build it inside the shared directory first (`components/admin/shared/`, `components/store/shared/`, `components/common/`), then consume it — NEVER build inline, page-local UI/logic for anything conceptually reusable.

## Golden rule
- Naya page banane se pehle existing components check karo — naya mat banao.
- Ek hi type ka UI element = ek hi component, poore app mein reuse.

## 🚫 Absolutely forbidden practices
- `window.confirm()` / native `alert()` → BANNED. Use `AdminConfirmDialog` / `useConfirm`.
- Inline `<input>` for search/filter → BANNED. Use `AdminSearchInput` (admin) or `SearchBar` (store).
- Inline `<svg>` / direct `lucide-react` imports on pages → BANNED. Import from `@/components/common/Icons`.
- Inline `<button>` blocks for Prev/Next pagination → BANNED. Use `PaginationFooter`.
- Hardcoded `<table>` headers with no responsive mobile fallback → BANNED.
- Custom "No data found" `<div className="text-gray-500">` → BANNED. Use `EmptyState`.

## ✅ Mandatory component map
| Component/Feature | Required Module | Path |
|---|---|---|
| Icons | Central registry only | `@/components/common/Icons` |
| Search bar (Admin) | `AdminSearchInput` | `@/components/admin/shared/AdminSearchInput` |
| Search bar (Store) | `SearchBar` | `@/components/store/SearchBar` |
| Product search engine (ALL product search) | `product-search` SSOT (`rankProducts`, `useProductSearch`, `searchProductsServer`, `ProductSearchModal`) | `@/lib/services/product-search` |
| Pagination (admin lists) | `PaginationFooter` | `@/components/admin/PaginationFooter` |
| Date filters | `AdminDateFilter` | `@/components/admin/shared/AdminDateFilter` (backed by `lib/utils/dateFilters.ts`) |
| Confirmation dialogs | `useConfirm` / `AdminConfirmProvider` (raw `window.confirm()` forbidden) | `@/components/admin/shared/AdminConfirmProvider` |
| Reorder / drag-move list | `SortableList` + `useReorder` + `useLongPress` | `@/components/common/reorder` · `@/lib/hooks/useReorder` · `@/lib/hooks/useLongPress` |
| Reorder "Move" modal (Top/Up/Down/Bottom/position) | `ReorderMoveModal` | `@/components/common/reorder` |
| Rich text editor (WYSIWYG) | `RichTextEditor` (ONLY editor; no second WYSIWYG/tiptap) | `@/components/admin/RichTextEditor` |
| Media picker / image selector | `MediaSelectorModal` + `MediaField` (customizer URL field) | `@/components/admin/MediaSelectorModal` · `@/components/admin/customizer/shared/MediaField` |
| Media library | `MediaManager` | `@/components/admin/MediaManager` |
| Image preview (zoom) | `ImagePreviewModal` | `@/components/admin/ImagePreviewModal` |
| Modal scroll lock (every popup/sheet) | `useBodyScrollLock` | `@/lib/hooks/useBodyScrollLock` |
| Portal (render above chrome) | `Portal` | `@/components/common/Portal` |
| Empty states | `EmptyState` | `@/components/common/EmptyState` |
| Loading states | `LoadingSkeleton` variants | `@/components/common/LoadingSkeleton` |
| Admin page headers | `AdminPageHeader` | `@/components/admin/shared/AdminPageHeader` |
| Admin cards/panels | `AdminCard` | `@/components/admin/shared/AdminCard` |
| Admin bulk actions | `AdminBulkActionBar` | `@/components/admin/shared/AdminBulkActionBar` |
| Admin toolbars | `AdminToolbar` | `@/components/admin/shared/AdminToolbar` |
| Store navbar | `Navbar` + `store-navbar/*` (NOT the dead `common/navbar/`) | `@/components/common/Navbar` |
| Store navbar search modal | `NavbarSearchModal` | `@/components/common/store-navbar/NavbarSearchModal` |
| Mobile bottom nav | `MobileBottomNav` | `@/components/common/MobileBottomNav` |
| Footer | `Footer` + `store-footer/*` | `@/components/common/Footer` |
| Nav progress bar | `NavigationProgress` | `@/components/common/NavigationProgress` |
| Storefront category filter | `CategoryFilter` (canonical) | `@/components/store/CategoryFilter` |
| Shop page filters | `ShopPageSidebar` (price/color/size/material/sort live here) | `@/components/store/shop-page/ShopPageSidebar` |
| Tab management | `useAdminTab.ts` pattern | `lib/hooks/useAdminTab` |
| Catalog grid columns (customizer) | `ResponsiveGridColumnsControl` (ONLY columns control) | `@/components/admin/customizer/shared/ResponsiveGridColumnsControl` |
| Catalog grid gap (customizer) | `GridGapControl` + `getGridGapClass` (ONLY gap control) | `@/components/admin/customizer/shared/GridGapControl` · `@/lib/utils/responsiveGrid` |
| Catalog grid product limit (customizer) | `GridLimitControl` (ONLY limit slider) | `@/components/admin/customizer/shared/GridLimitControl` |
| Catalog bottom actions (view-all/load-more/infinite) | `BottomGridActions` (ONLY bottom-actions block) | `@/components/admin/customizer/sections/product-grid/BottomGridActions` |

## RULE SHARED-MODAL1 — One shared implementation per primitive, EVERYWHERE (STRICT)
> Jab bhi koi reusable UI primitive 2+ jagah chahiye, uska **exactly ONE shared component** hoga; har jagah wahi import ho. Dusra version / copy-paste variant banana BANNED (RULE SSOT1).

Applies to ALL of these — never fork, never re-implement inline:
- **Drag / reorder + Move modal** → `SortableList` / `useReorder` / `useLongPress` / `ReorderMoveModal`. Har reorderable list (category products, customizer sections, manual product list, collections, variants, banners, FAQ, nav items, shipping/payment methods, future lists) inhi ko use kare. Rule detail: [30-sorting-reordering.md](30-sorting-reordering.md).
- **Search + ranking + pagination** → `lib/services/product-search` SSOT (`rankProducts` in-memory, `useProductSearch` client, `searchProductsServer` server, `ProductSearchModal` UI). Koi inline `products.filter(p => p.name.includes(q))` nahi. Rule detail: [29-product-search-pagination.md](29-product-search-pagination.md).
- **Pagination** → admin lists `PaginationFooter`; storefront load-more/infinite-scroll ek shared sentinel pattern (RULE C11, [08-caching-isr-ssr.md](08-caching-isr-ssr.md)). Naya list bina shared pagination ke merge na ho.
- **Rich text / WYSIWYG editor** → sirf `RichTextEditor`. Dusra editor ya `contentEditable` block inline mat banao; kisi aur jagah rich text chahiye to isi ko import karo.
- **Media / image selector + preview** → `MediaSelectorModal` (picker), `MediaField` (customizer URL field), `MediaManager` (library), `ImagePreviewModal` (zoom). Naya inline `<input type=file>` + custom picker BANNED.
- **Any modal / dialog / drawer / bottom-sheet** → MUST use `useBodyScrollLock` + render through `Portal` (document.body, correct z-index) + shared scroll pattern (`flex-1 min-h-0 overflow-y-auto overscroll-contain`, `docs/UI_RULES.md` §9). Destructive confirms → `useConfirm` (never `window.confirm`).
- **Navigation** → `Navbar` + `store-navbar/*`, `MobileBottomNav`, `Footer`, `NavigationProgress`. The old `components/common/navbar/` folder is DEAD — never import or extend it (use `store-navbar/`).
- **Icons** → ONLY `@/components/common/Icons`. Inline `<svg>` ya direct `lucide-react` import BANNED. Naya icon chahiye → `Icons.tsx` me ek line add karo.
- **Catalog & grid layout controls (columns + gap)** → customizer side `ResponsiveGridColumnsControl` + `GridGapControl`; storefront side `getResponsiveGridClasses()` + `getGridGapClass()` (`lib/utils/responsiveGrid.ts`). Har catalog/product/collection grid (shop, home featured, tabbed, flash sale, collections/category grid, PDP related, PDP recently viewed) inhi ko use kare. Ad-hoc column selects, inline segmented gap controls, ya hardcoded `grid-cols-*`/`gap-*` on a product grid BANNED. Exact limit respect karo — full-row tak round-up mat karo. Rule detail: RULE DS24 ([14-design-system.md](14-design-system.md)) + RULE SSOT-CATALOG-LAYOUTS ([27-single-source-of-truth.md](27-single-source-of-truth.md)).

**Enforcement:** naya feature banane se pehle is table + RULE SSOT1 ke "Before writing ANY new code" pre-check se guzro. Agar yahan primitive listed hai → import karo, naya mat banao. Agar genuinely naya shared primitive chahiye → `components/common/` ya `components/admin/shared/` me banao, phir is table me ek row add karo (RULE IDX1).



## ✅ Mandatory utility map
- Reordering arrays / drag & drop → `import { arrayMove } from '@/lib/utils/arrayMove'`
- Formatting price/currency → `import { formatPrice } from '@/lib/utils/whatsapp'`
- Date math / ISO strings / time-ago → `import { timeAgo, getStartISO, getEndISO } from '@/lib/utils/dateFilters'`
- Storage URLs / image parsing → `import { isOwnStorageUrl, processImageUrl } from '@/lib/services/storage'`

## Folder structure (mandatory)
```
/components
  /ui          → base atoms (list below)
  /layout      → Header, Sidebar, Footer, PageWrapper, Container
  /shared      → reusable business components (ProductCard, OrderRow, StatCard)
  /forms       → form-specific composites (SearchForm, FilterForm, CheckoutForm)
  /store       → store-only composites
  /admin       → admin-only composites
```

## Design tokens (single source of truth)
Colors, spacing, radius, shadow, font-size — defined ONLY in `tailwind.config` / `theme.ts`. Hardcoded values (`#3b82f6`, `padding:13px`) are banned everywhere. Every new UI element uses an existing token.

## Complete shared component list (`/components/ui/`)
**Navigation & structure**: Navbar/TopBar, Sidebar (collapsible), Breadcrumb, Tabs, Pagination, BottomNav (mobile)
**Inputs & forms**: Button (primary/secondary/outline/ghost/danger/icon-button), Input (text/number/password/with-icon), SearchBar (debounce, clear icon, suggestions dropdown), Select/Dropdown, MultiSelect, Checkbox, RadioGroup, Switch/Toggle, Textarea, DatePicker/DateRangePicker, FileUpload/ImageUpload (drag-drop), FormField wrapper (label + error + hint, consistent everywhere)
**Data display**: Card (base + ProductCard/StatCard/OrderCard variants), Table (sortable, paginated, row-select), List (drag-reorder), Badge, Chip/Tag (removable/filter/category), Avatar, Tooltip, StatWidget, EmptyState, Skeleton/Loader (page/card/table variants)
**Icons**: single `Icon` wrapper (lucide-react based) — no mixed icon libraries; size scale `sm/md/lg`, no hardcoded px
**Feedback & overlay**: Modal/Dialog, Drawer (side panel — mobile filters, cart), Toast/Notification, ConfirmDialog (destructive actions), ProgressBar, Spinner
**Drag & interaction**: DragHandle + SortableList (dnd-kit based), Draggable Card (kanban/order board), Swipeable row (mobile delete/edit)
**E-commerce/POS specific**: ProductCard (grid + list), CartItem row, QuantityStepper (+/-), PriceTag (discount strike-through), StockBadge (in/low/out-of-stock), OrderStatusBadge, PaymentMethodIcon set, CategoryChip/FilterChip bar

## Consistency checklist (agent runs on EVERY new page)
1. Same `PageWrapper`/layout used?
2. Same Button/Input/Card/Chip component used (not a new one)?
3. Spacing/typography scale matches other pages?
4. Same loading/error/empty-state pattern?
5. New pattern needed → check 2–3 existing pages first.
6. **MANDATORY**: any admin page showing a product/image thumbnail follows `docs/UI_PERFORMANCE_GUIDE.md` (`TableThumbnail` click → Modal, `getOptimizedImageUrl()`, URL-driven sort/filter, page-load performance standards — applies to storefront components too).
7. **Supabase stored images compressed** (WebP ≤100KB, URL-preserving): run `scripts/convert-images-webp.mjs` + follow `docs/SUPABASE_IMAGE_CONVERTER.md` (TEST_LIMIT → full run → verify). Never curl/raw-fetch upload — always `supabase-js` `upload(..., { upsert: true })`.
8. **New store setup — push brand content everywhere (MANDATORY)**: follow `docs/NEW_PROJECT_SETUP_GUIDE.md` §3.3b — ask the user first (brand name, business type, tagline, product order), then run `node scripts/seed-brand.mjs` to push everywhere (store_settings, ai_settings, seo_meta, categories sort_order). Never assume/hardcode brand values.

## Anti-patterns (never do)
- ❌ Every page has its own custom Button/Card
- ❌ Different card design per page for the same data
- ❌ Mixed icon libraries (lucide, heroicons, raw svg)
- ❌ Copy-paste + modify instead of extending the original component
- ❌ Drag-drop implemented per-page with a different library/logic each time

## Enforcement
- Before building new UI, agent checks: "kya ye `/components/ui/` mein already hai?"
- Maintain `COMPONENTS.md` — list of all shared components + their use-case.

## Modularity — one file per modal/tab (RULE O1)
Full detail: [23-code-architecture-modularity.md](23-code-architecture-modularity.md).

## RULE UI-ROW1 — One shared Customizer section-row (fixed controls)
Verified 2026-10. The single shared row is `components/admin/customizer-editor/sidebar/SectionStackRow.tsx`.
- **Every** customizer list (Home sections, Shop sections, Product Details blocks, Product Cards blocks, and any future list) MUST use `SectionStackRow`. No bespoke row markup per tab.
- **Fixed control order & layout:** `[Title + type label (flex-1 truncate)] … [Up ▲] [Down ▼] [Eye hide/show] [⋮ menu]`. Same icon set (`@/components/common/Icons`), same `h-7 w-7` buttons, same hover/active/disabled styles, aria-labels, 44px touch targets on mobile.
- **Hide = Eye icon** (`Eye`/`EyeOff`), toggles draft visibility; hidden rows dim + show "(Hidden)". **No drag grips** — reorder is up/down arrows only (`moveItemInArray`); first-row Up disabled, last-row Down disabled with identical disabled style.
- **⋮ menu:** Rename, Duplicate, Delete. Core/locked blocks (e.g. Product-Detail blocks) pass `lockActions` + `hideMenu` to keep move + hide while hiding rename/delete.
- Moving/hiding updates the preview immediately from the draft and selects the moved row. Works at 320–1920px with no clipped icons.
- Every new or edited customizer list MUST reuse this component.
