# PWA Installation Guide — Admin vs Storefront

## Overview

Is project mein do alag alag **dynamic manifests** hain — ek storefront ke liye aur ek admin dashboard ke liye. Jab user kisi bhi page par jata hai, to automatically sahi manifest inject ho jata hai jis se browser PWA install prompt dikha sakta hai.

---

## 1. Manifest Strategy (Do Alag Manifests)

| Feature | Storefront (`/manifest.json`) | Admin (`/admin-manifest.json`) |
|---|---|---|
| **File** | `app/manifest.json/route.ts` | `app/admin-manifest.json/route.ts` |
| **App ID** | `/` | `/admin` |
| **App Name** | `{brandName} - Online Store` | `{brandName} Admin` |
| **Short Name** | `{brandName}` | `{brandName} Admin` |
| **Start URL** | `/` | `/admin` |
| **Scope** | `/` (full site) | `/admin` (admin pages without trailing slash restriction) |
| **Display** | `standalone` | `standalone` |
| **BG Color** | `#1a1a2e` | `#0f0f1b` (darker) |
| **Theme Color** | `#1a1a2e` | `#1a1a2e` |

Dono manifests **fully dynamic** hain — icons, name, description settings table se aate hain, static JSON nahi hai.

---

## 2. Manifest Injection Kaise Hota Hai (Server Metadata + Client Fallback)

### Layer 1 — Server Metadata (`app/admin/layout.tsx`)

`app/admin/layout.tsx` Server Component hai jo Next.js metadata export karta hai:

```ts
export const metadata: Metadata = {
  manifest: '/admin-manifest.json',
  title: {
    template: '%s | Admin Console',
    default: 'Admin Console',
  },
};
```

- Next.js initial server HTML `<head>` mein directly `<link rel="manifest" href="/admin-manifest.json">` render karta hai.
- Is se browser PWA install scanner pehli hi request par `/admin-manifest.json` read karta hai aur Admin PWA install karta hai (storefront install nahi hoti).

### Layer 2 — Client-Side Fallback (`app/admin/AdminClientLayout.tsx`)

Client layout soft navigation ke waqt bhi ensure karta hai ke manifest link active rahe:

```ts
useEffect(() => {
  const existing = document.querySelector('link[rel="manifest"]');
  if (existing && existing.getAttribute('href') !== '/admin-manifest.json') {
    existing.setAttribute('href', '/admin-manifest.json');
    existing.id = 'admin-manifest';
  }
}, []);
```

**Kyun?** — Root layout non-React inline script hai (hydration se pehle chalta hai). Admin layout ka `useEffect` React hydration ke baad dubara ensure karta hai ke sahi manifest laga ho. Cleanup function admin se bahar nikalte wqt storefront manifest restore kar deta hai.

---

## 3. Service Worker Strategy (asset + image acceleration, HTML never cached)

**File:** `public/sw.js` · **Registered by:** `components/common/PwaServiceWorker.tsx` (production only)

```
static-v4 → /_next/static/*   cache-first (hashed filenames = immutable),
                               7-day ceiling so a poisoned entry self-heals
media-v4  → images             stale-while-revalidate, in-flight dedupe,
                               24h freshness cap (Date header), one background
                               refresh for stale, throttled LRU trim (max 120)
```

- **Never cached:** HTML documents, RSC payloads (`?_rsc` / `RSC: 1`), `/admin`, `/api`, non-GET.
  Price/stock freshness (RULE D12 / C9) and ISR/edge purges stay byte-for-byte live.
- **Navigations go to the network.** Only when the network is completely absent does the
  SW answer with a tiny "You are offline" shell — never a stale page.
- **Version bump = clean slate.** `activate` deletes every cache that is not
  `static-v4` / `media-v4`, so an older worker's caches (including the legacy
  `pages-*` cache from a previous experimental version) are dropped. Bump `VERSION`
  whenever media cache semantics change (RULE C20).
- **Broken-chunk recovery:** `ChunkErrorListener` posts `CLEAR_STATIC` (and deletes
  `static-*` itself) before its single safe reload, so a truncated cached chunk can
  never trap a visitor in a reload loop.
- **Cloudflare** must bypass the edge cache for `/sw.js` and `/manifest.json`
  (`scripts/lib/cf-cache-rules.js` → `PROBE_BYPASS_PATHS`) or a cached shell file can pin
  an old worker / stale manifest.

---

## 4. Install Prompt

**One banner, at the TOP of the page** — `components/store/PwaInstallPrompt.tsx`, mounted
inside `app/(store)/layout.tsx` directly under the navbar (in normal flow, not an overlay).

- **Placement rule (hard):** it must never float over product cards, the sticky checkout bar
  or the bottom nav. A bottom sheet covered the product grid and swallowed taps (real bug,
  fixed 2026-12-15) — do not move it back to the bottom.
- **At most once per session** (`sessionStorage: pwa_install_prompted`) plus a **14-day**
  dismiss (`localStorage: pwa_install_dismissed_at`); hidden when already installed
  (standalone), on desktop (`md:hidden`), and on `/checkout`, `/login`, `/signup`,
  `/reset-password`, `/track-order`.
- **Android/Chrome:** `beforeinstallprompt` is captured and `prompt()` is called from the
  real tap, so Chrome accepts it (never auto-prompted).
- **iOS/Safari:** no install event exists → a one-line `Share → Add to Home Screen` hint
  after a short dwell.
- **Type sizes are `<span>`/`<div>`, never `<p>`** — the global unlayered `p { … text-base … }`
  base rule would inflate them to 16px (this is why the old card rendered oversized).

**Fallback without the banner:** a valid manifest + HTTPS + an active service worker is all
Chrome/Safari need, so the native install affordance still exists on its own.

**Yeh rely karta hai browser ke default PWA install flow par:**
- Valid manifest serve ho raha hai (storefront ya admin)
- HTTPS par serve ho raha hai
- Browser apne aap "Add to Home Screen" prompt dikhata hai jab conditions satisfy hon

> ⚠️ `preventDefault()` sirf tab, jab wahin user gesture par `prompt()` bhi call ho — warna
> Chrome install banner permanently suppress kar deta hai. `PwaInstallPrompt` isi rule par chalta hai.

Admin ya storefront — dono ke liye browser ka default prompt hi kaam karta hai.

### ⛔ `beforeinstallprompt` ko kabhi `preventDefault()` mat karo

Agar page `beforeinstallprompt` par `preventDefault()` call karta hai aur phir `prompt()` nahi call karta, to Chrome install banner **dikhana band kar deta hai** aur console mein yeh likhta hai:

```
Banner not shown: beforeinstallpromptevent.preventDefault() called.
The page must call beforeinstallpromptevent.prompt() to show the banner.
```

Is liye admin header (aur poore app) mein koi `beforeinstallprompt` listener nahi hai — event ko jaane do, native banner khud aa jayega. Custom "Install App" button banane ho to `preventDefault()` ke saath **usi tap par** `prompt()` call karna zaroori hai, warna banner suppress hi rahega.

---

## 5. Icons & Assets (Fully Dynamic)

| Asset | Source | Fallback |
|---|---|---|
| Manifest icon 192×192 | `settings.faviconUrl` | `settings.logoUrl` → branded initials PNG via `lib/services/branding/icon.tsx` (never a transparent 1×1) |
| Manifest icon 512×512 | `settings.logoUrl` | `settings.faviconUrl` → branded initials PNG |
| Favicon (`/favicon.ico`) | `settings.favicon_url` then `settings.logo_url` via Sharp → square PNG (real `.ico` passthrough as `image/x-icon`) | Branded initials PNG via `next/og` `ImageResponse` |
| Apple Touch Icon | `settings.logoUrl` via `/api/pwa-icon/180` | `faviconUrl` → initials PNG |
| Install banner mark | `settings.logo_url || settings.favicon_url` in `PwaInstallPrompt` | Initials tile (never a generic download icon) |

**Public folder mein koi static icon file nahi hai** — sab DB settings se serve hota hai. All icon conversion lives in ONE helper: `lib/services/branding/icon.tsx` (RULE S14).

---

## 6. Data Flow Diagram

```
User visits / (storefront)
         │
         ▼
Root Layout inline script
  ├─ pathname check → "/manifest.json"
  └─ injects <link rel="manifest" href="/manifest.json">
         │
         ▼
Browser reads manifest:
  Name: "Zaynahs - Online Store"
  Start URL: /
  Scope: /
         │
         ▼
Browser shows PWA install prompt (default)
Browser downloads sw.js → cleanup → self-unregister


User visits /admin/dashboard
         │
         ▼
Root Layout inline script
  ├─ pathname check → "/admin-manifest.json"
  └─ injects <link rel="manifest" href="/admin-manifest.json">
         │
         ▼
Admin Layout useEffect (hydration ke baad)
  ├─ removes old storefront manifest
  ├─ injects <link id="admin-manifest" href="/admin-manifest.json">
  └─ cleanup: restore storefront manifest on unmount
         │
         ▼
Browser reads manifest:
  Name: "Zaynahs Admin"
  Start URL: /admin/dashboard
  Scope: /admin/
         │
         ▼
Browser shows PWA install prompt (default)
```

---

## 7. Key Files Reference

| File | Role |
|---|---|
| `app/manifest.json/route.ts` | Storefront manifest generator |
| `app/admin-manifest.json/route.ts` | Admin manifest generator |
| `app/layout.tsx` (lines 222-243) | Inline script: manifest injection + SW unregister |
| `app/admin/layout.tsx` (lines 82-98) | React useEffect: manifest swap for admin |
| `public/sw.js` | Self-destruct service worker |
| `lib/hooks/useOrderNotification.ts` | SW notification (admin only) |
| `app/favicon.ico/route.ts` | Dynamic favicon from DB (Sharp PNG / real ICO / initials fallback) |
| `app/api/pwa-icon/[size]/route.tsx` | Dynamic branded PWA + apple-touch icon (real PNG) |
| `lib/services/branding/icon.tsx` | Shared branding icon helper (fetch, Sharp square PNG, initials tile) |

---

## 8. Important Notes

- **Admin ka install prompt storefront se alag app hai** — dono alag scope aur start URL ki wajah se browser alag apps treat karta hai
- **Service worker HTML cache nahi karta** (pages/RSC/API live network se aate hain, price/stock freshness intact) — sirf hashed `/_next/static/*` aur versioned media images cache hoti hain (in-flight dedupe, 24h freshness cap via `Date` header, throttled LRU trim; RULE C20)
- **Naya deploy → Cloudflare cache purge** zaroori hai (see `docs/MASTER_CACHE_GUIDE.md`)
- **Notification icons missing** — `useOrderNotification.ts` mein `/icons/icon-192x192.png` hardcoded hai jo exist nahi karta. Agar push notification kaam karna hai to ye icon `public/` mein dalna hoga ya settings-based banana hoga
