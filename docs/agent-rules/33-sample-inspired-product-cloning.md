# 33 — RULE LISTING-REUSE & Sample-Inspired Product Listing Engine (STRICT)

> Hard architectural rule. Enforces reuse of the single universal product listing engine across all stores and strictly forbids creating ad-hoc throwaway scripts.

---

## ⛔ RULE LISTING-REUSE — Zero New Throwaway Scripts (MANDATORY)

1. **Strict Prohibition on New Script Files**:
   - Whenever the user asks to list products (e.g., *"2 new images upload huwe hain lga do"*, *"1699 wali range boys me add karo"*), NEVER write a new standalone script file (e.g., `scripts/list-xxx.mjs`, `scripts/attach-xxx.mjs`, `scripts/update-xxx.mjs`).
   - Creating temporary scripts pollutes the repository, wastes tokens, and violates the Single Source of Truth (SSOT1) principle.

2. **The ONLY Canonical Listing Engine**:
   - All product listing, sample-inspired cloning, and multi-article onboarding MUST REUSE:
     ```bash
     scripts/store-list-product.cjs
     ```
   - This script is the universal, multi-store engine. It dynamically resolves store credentials, database endpoints, categories, size charts, badges, and variants.

3. **How to Run the Canonical Engine**:
   - **Single Article Listing**:
     ```bash
     node scripts/store-list-product.cjs \
       --env env-backups/<store>.env.local \
       --sample "<Sample Product Name>" \
       --title "<New Product Title>" \
       --price <Price> \
       --compare-price <ComparePrice>
     ```
   - **Bulk / Multi-Article Listing**:
     Pass `--config <json-path>` or pass dynamic options to `store-list-product.cjs`.
   - **Inline Node Operations**:
     If a direct DB calculation, soft-delete, or audit is required, run it directly via inline terminal command:
     ```bash
     node -e "..."
     ```
     NEVER save a temporary `.mjs` file into `scripts/` or the workspace.

---

## 🧬 Sample-Inspired Listing Architecture

Whenever the merchant specifies a sample product (e.g., *"is sample article ko follow karo"*):

### A. Inherited / Cloned from Sample Product:
1. **Categories & Hierarchy**: Exact same categories and positions (`product_categories`, `category_id`).
2. **Size Chart**: Exact same `size_guide_id` (e.g., `TotVogue Kids Size Guide`).
3. **Variants & Sizes**: Exact same size variations (e.g. `12-18m`, `1-2y`, `2-3y`, `3-4y`, `5-6y`) with standard `100` stock per variant.
4. **Variation Order**: `variation_order = ['Size']` (strictly size-only variants, NO color variations unless explicitly requested).
5. **Badges**: Same `custom_badge_id` and `badge_enabled`.
6. **Price & Compare Price**: Cloned from sample unless explicitly overridden by user (e.g., *"1699 wali range"*, *"price 1249"*).

### B. Gallery Order Invariant (Size Chart is ALWAYS LAST):
1. **Slot 1 (Primary)**: The article's main photo (`is_primary: true`).
2. **Slots 2 .. N-1**: Real angles, model photos, detail close-up callouts, and flat lays.
3. **Slot N (LAST SLIDE)**: The Size Measurement Guide image (`photo-2026-11-01-09-46-43-1793508433015.webp` with alt: "Detailed kids clothing size chart from TotVogue.pk showing measurements in inches for shirts, trousers, shoulders, sleeves, chest, and waist for ages 1 to 12 years."). The size chart MUST ALWAYS be positioned at the very last slide of the gallery.

### C. Unique Content for Every Article (Never Cloned):
1. **Title / Name (RULE TITLE-GENDER-SIZE)**: Dedicated, descriptive title matching garment motifs, colors, and characters.
   - **Gender Mandatory**: Every title MUST explicitly begin or include `Boys` or `Girls` (e.g. `Boys Red Spider Web...`, `Girls Minnie Mouse...`).
   - **Trouser Style Differentiation**: Trousers with front seam/pintuck line MUST state `Front Seam Pintuck` (Girls); regular/straight fleece trousers MUST state `Straight-Leg` (Boys).
   - **Size Range Suffix Mandatory**: Every title MUST end with the real available size range in parentheses, e.g. `(4-12y)` or `(26-34 Size)` (or `(1-6y)`) so customers never order the wrong age group or gender.
2. **Product Description**: High-converting HTML description highlighting specific fabric, design, and care features.
3. **Short Description (MANDATORY: max 1 line)**: ONE single-line sentence only (no newlines, no bullets, ≤120 characters) — e.g. `Warm grey "Cool Boy" print fleece sweatshirt for boys, sizes 2-12y. COD available.` Also used as `meta_description`.
4. **Tags**: Specific style and motif keywords.

---

## 🎁 RULE PACK-VARIANTS — Packs Hamesha Ek Hi Product Ke Andar, Pack-Wise Variations (MANDATORY)

Jab bhi user kahe "packs / combo / 3-pack banao" (jaise 7 articles se 3 packs, har pack 3 different articles ka):
1. **Ek hi main product** banta hai — packs ke liye alag products FORBIDDEN (na shop/category listing mein alag cards, na koi separate pack product).
2. Usi product ke variants (`variation_order: ["size","color"]`) mein dono cheezein hoti hain:
   - **Singles**: har article apne color/print option ke tor par (single price + compare, e.g. 599 / 779).
   - **Packs**: har pack ek color option ke tor par, label mein teeno articles (e.g. `3-Pack: Cool Boy Trio (Grey + Beige + Steel Blue)`). Har pack × har size = ek variant row, jiski **apni alag pack price + compare** hoti hai (e.g. 1499 / 1949), aur `image_url` = teeno articles ki real photos ka 3-up composite.
3. Pack ka discount/price pack-wise lagta hai (single price se alag), compare = pack sale price + requested % (e.g. +30%).
4. Gallery: saare single real photos + har pack ka composite photo; description mein packs aur pack price list karo. Product base price = single price.
5. Agar galti se pack alag products ya body-color variants ban jayein — unko delete/merge karke sab kuch upar wale single product ke andar pack-wise variations mein le aao.
6. Reference implementation: `boys-fleece-sweatshirt-7-designs-colors-2-12y-winter` (7 singles 599/779 + 3 packs 1499/1949, 70 variants). Detail guide: `.agents/skills/sample-inspired-product-listing/SKILL.md` §1B.
7. **Pack composite photo**: 3 real article photos ko sharp se side-by-side (3×`420×480` white bg → `1260×480` WebP q82) jod kar `pack-<key>-<ts>.webp` banao → VPS `/opt/totvogue/media-disk/product-images/` par upload → `https://img.totvogue.pk/product-images/<fname>` 200 verify → pack variants ke `image_url` + gallery (sort 8–10) mein lagao. Full code example: SKILL.md §1B.1.

---

## 🔗 Frequently Bought Together (`frequently_bought_together_ids`)

1. **Gender Isolation**:
   - Girls products MUST be paired with other Girls products.
   - Boys products MUST be paired with other Boys products.
2. **Count**:
   - 4 to 5 products randomly assigned from the matching gender pool.
3. **Mutual Cross-Linking**:
   - When a new set of products is listed, they must be cross-linked with each other and active catalog items of the same gender.

---

## 🌐 Dynamic Multi-Store & Zero Hardcoded Domains

- **Never hardcode store URLs**: All scripts and operations must discover URLs, keys, and zone IDs dynamically from:
  - Command line flag: `--env <path-to-.env.local>`
  - Environment variables: `NEXT_PUBLIC_SITE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `REVALIDATE_SECRET`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`.
- **Always trigger Edge Invalidation & CDN Purge on write**:
  - Revalidate Next.js ISR edge via `/api/revalidate` with `x-revalidate-secret`.
  - Purge Cloudflare cache via Cloudflare API.

---

## 🎯 RULE SEO-FORMULA — Universal E-Commerce Product Naming & SEO Standard (MANDATORY)
Every product, category, and image listed across any store MUST strictly adhere to the unified Pakistani e-commerce SEO formula documented in `docs/SAMPLE_INSPIRED_PRODUCT_LISTING_GUIDE.md`:
1. **Product Title (&le;60 chars)**: `[Gender] [Product] [Fabric] [Age/Size] – [Season] | [Brand]`
   - Example: `Boys Fleece Tracksuit 2-12 Years – Winter | Store.pk`
2. **Category Title**: `Buy [Keyword] Online in Pakistan | [Benefit] | [Brand]`
3. **Category URL**: Dedicated clean canonical path `/category/[slug]` with `<h1>` and ItemList Schema.
4. **Image SEO**: WebP &le;100KB, Alt text: `[Gender] [Color] [Product] [Age] Pakistan`.
5. **No Hardcoding**: Brand name and domain MUST be resolved dynamically via `getDomainBrand()`.
