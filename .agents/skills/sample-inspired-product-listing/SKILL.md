---
name: sample-inspired-product-listing
description: "Use when creating, listing, or cloning sample-inspired products across stores with inherited categories, sizes, size charts, badges, and mutual bought-together cross-links."
metadata:
  version: "1.0.0"
---

# Sample-Inspired Product Listing & Dynamic Multi-Store Engine Skill

> **STRICT UI RULES (mandatory):** Read `AGENTS.md` → "STRICT UI RULES" before any UI/UX change. Every clickable needs instant press feedback, the tapped control shows loading + disabled (no double-submit), visible success/error, shared primitives only, instant navigation with progress/skeletons, fast saves/background status, safe optimistic rollback, smooth reduced-motion, and zero `backdrop-blur`. Run `npm run ui:check` before claiming done.


This skill defines the operational workflow for listing products across stores using **Sample Inspiration Articles**.

---

## ⛔ 0. RULE LISTING-REUSE — Strict Prohibition on New Throwaway Scripts (MANDATORY)

- **NEVER create new throwaway script files** (e.g. `scripts/list-xxx.mjs`, `scripts/attach-xxx.mjs`, `scripts/update-xxx.mjs`).
- **ALWAYS REUSE the canonical engine**: `scripts/store-list-product.cjs` or the Admin API actions.
- Creating temporary ad-hoc scripts in `scripts/` pollutes the git working tree, creates technical debt, and violates Single Source of Truth (SSOT1).
- For quick database audits or calculations, execute via inline command: `node -e "..."` without saving files to `scripts/`.

---

## 1. Core Principle: What "Inspired Sample" Means

Whenever the merchant or user specifies a sample product (e.g., *"is article se inspired sample dunga..."* or *"sample this article..."*):

### A. Inherited / Cloned from Sample Product:
1. **Categories & Hierarchy**: Exact same categories and positions (`product_categories`, `category_id`).
2. **Size Chart**: Exact same `size_guide_id`.
3. **Variants & Sizes**: Exact same size variations (e.g. `2-3y`, `3-4y`, `4-5y`, `5-6y`, `7-8y`, `9-10y`, `11-12y`) with default `100` stock per variant.
4. **Variation Order**: `variation_order = ['size']` (strictly size-only variants, NO color variations unless explicitly requested).
5. **Badges**: Same `custom_badge_id` and `badge_enabled`.
6. **Price & Compare Price**: Cloned from sample unless explicitly overridden (e.g., *"price 1549"*, *"1749 pricee"*, *"950 price"*).

### B. Unique & Real for Every New Article (NEVER Cloned):
1. **Title / Name**: The article's own specific, descriptive name (from media library or prompt).
2. **Product Description**: Dedicated high-converting HTML description highlighting the specific garment's design, motifs, fabric, and care instructions.
3. **Short Description (MANDATORY: max 1 line)**: ONE single-line sentence only (no newlines, no bullets, ≤120 characters) — e.g. `Warm grey "Cool Boy" print fleece sweatshirt for boys, sizes 2-12y. COD available.` Also used as `meta_description`.
4. **Tags**: Unique keywords matching the article's specific character, colors, and style.
5. **Images**: Real image from `media_library` (or provided URL), marked as `is_primary: true`.

---

## 1B. MANDATORY Pack / Combo Rule — ONE Product, Pack-Wise Variations Inside

When the user says "packs / combos / 3-pack banao" (e.g. 7 articles → 3 packs of 3 different articles):

1. **ONE product only** — NEVER create separate products for packs ("3-Pack …" products are FORBIDDEN in catalog/listing; packs must NOT appear as their own product cards in shop/category grids).
2. **Inside that SAME product's variants** (`variation_order: ["size","color"]`), add:
   - **Single variants**: each article as its own color/print option with its own image and single price (e.g. `Grey (Cool Boy)` → 599 / compare 779).
   - **Pack variants**: each pack as ONE color option, labelled with all 3 articles e.g. `3-Pack: Cool Boy Trio (Grey + Beige + Steel Blue)`, `3-Pack: Nike Swoosh & Spider-Man (Maroon + Navy Blue + Cream)`, `3-Pack: Everyday Mix (Light Grey + Beige + Navy Blue)`. Each pack = 3 DIFFERENT articles. For every pack × every size create a variant row with the PACK's own higher price + compare price (e.g. 1499 / 1949) and `image_url` = a 3-article composite real-photo swatch (one photo of each article side-by-side).
3. **Pack-wise pricing**: pack prices are set independently per pack variant (sale price + compare price = sale + requested % up, e.g. +30%). Singles keep their own price. Product base price = single price.
4. **Galleries**: product_images = all single real photos (primary = first single) + one 3-up composite photo per pack; description lists the pack combinations and pack price.
5. **Deleting/merging mistakes**: if packs were accidentally created as separate products or as body-color variants, delete those pack products/variants and keep everything pack-wise inside the ONE product above.
6. Example reference: `boys-fleece-sweatshirt-7-designs-colors-2-12y-winter` (7 single colors 599/779 + 3 pack options 1499/1949, 70 variants total, 10 gallery images).

### 1B.1 Pack Composite Image — Kaise Banta Hai (MANDATORY method)
Pack ke swatch/gallery ke liye 3 alag articles ki **real photos** ko side-by-side jod kar ek composite banaya jata hai (koi AI image nahi):

1. **Local generate (sharp)**: har article photo ko `420×480` (`fit: contain`, background `#ffffff`) resize karo, phir `sharp({ create: { width: 1260, height: 480, channels: 3, background: "#ffffff" } }).composite([{left:0},{left:420},{left:840}]).webp({ quality: 82 })` se save karo.
   - Example: Pack 1 "Cool Boy Trio" = `Grey + Beige + Steel Blue` (rows #1,#2,#7) → `pack-cool-boy-trio-<ts>.webp` (~29 KB); Pack 2 = `Maroon + Navy Blue + Cream` → `pack-nike-spiderman-<ts>.webp`; Pack 3 = `Light Grey + Beige + Navy Blue` → `pack-everyday-mix-<ts>.webp`.
2. **Upload**: VPS par `sftp` se `/opt/totvogue/media-disk/product-images/<fname>` mein put karo (local R2/Supabase Storage use nahi hota — VPS disk media).
3. **Verify**: `curl -s -o /dev/null -w "%{http_code}" https://img.totvogue.pk/product-images/<fname>` = `200`.
4. **Attach**: pack ke har size variant ka `image_url` = `https://img.totvogue.pk/product-images/<fname>` (`show_image_swatch: true`), aur wahi 3 composite `product_images` mein gallery ke tor par (`sort_order` 8,9,10, `is_primary: false`) add karo. Phir `/api/revalidate` + CF purge.

---

## 2. Zero Hardcoded Domains & Dynamic Project Resolution

- **Absolute Prohibition**: Never hardcode specific store domains or database endpoints inside scripts.
- **Dynamic Configuration**: The script dynamically discovers the database endpoint, service role key, site URL, and revalidation secrets from:
  - Command line flag: `--env <path-to-.env.local>`
  - Project directory: `--project-dir <path>`
  - Project environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `REVALIDATE_SECRET`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`).

---

## 3. Frequently Bought Together (`frequently_bought_together_ids`)

- **Set / Collection Linking**: When multiple articles are listed together (e.g., 4 Dior sets or 2 Cartoon sets), all articles in that collection are mutually linked in `frequently_bought_together_ids`.
- **Existing Product Set Extension**: If new articles belong to an existing collection (e.g., 2 new Girls sets joining 4 existing Girls sets = 6 total), ALL existing products in the database are updated via API to include the new product IDs, creating a complete mutual 6-item link.

---

## 4. 1-Command CLI Execution

The unified CLI engine is located at `scripts/store-list-product.cjs`.

### Single Article Listing:
```bash
node scripts/store-list-product.cjs \
  --project-dir /path/to/store/repo \
  --sample "Ligt Grey 'KING' Hoodie & Cargo Sweatpants Tracksuit Set" \
  --title "Beige and Black Christian Dior Inspired Loungewear Set" \
  --price 1849 \
  --compare-price 2850
```

### Bulk Set Listing with JSON Config:
```bash
node scripts/store-list-product.cjs \
  --env /path/to/.env.local \
  --config ./bulk-listing.json
```

### Automation Lifecycle:
1. Fetch template sample product metadata & categories from Supabase.
2. Resolve images & AI descriptions from `media_library`.
3. Batch insert `products`, `product_variants`, `product_images`, and `product_categories`.
4. Update cross-linked products (`frequently_bought_together_ids`).
5. Trigger Next.js ISR revalidation (`/api/revalidate`) and Cloudflare CDN purge.
6. Execution completes in under **3 seconds**.
