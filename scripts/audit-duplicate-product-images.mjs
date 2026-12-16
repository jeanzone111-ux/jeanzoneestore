#!/usr/bin/env node
/**
 * READ-ONLY dry-run audit: duplicate products & orphan variant/thumbnail images.
 *
 * Reports, per store (env-backups/<store>.env.local):
 *  - products whose name/slug looks like a duplicate (…Copy / -copy),
 *    with image count and how many gallery images are shared with another product
 *  - variants whose image_url is not present in the product's gallery
 *  - duplicate-vs-original shared SKU collisions / shared image URLs
 *
 * Usage:
 *   node scripts/audit-duplicate-product-images.mjs            # all stores
 *   node scripts/audit-duplicate-product-images.mjs --store=zaynahs
 *   node scripts/audit-duplicate-product-images.mjs --json
 *
 * Never writes to any database.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const storeArg = args.find((a) => a.startsWith('--store='))?.split('=')[1];
const asJson = args.includes('--json');
const envDir = path.join(process.cwd(), 'env-backups');

function parseEnvFile(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const storeFiles = fs
  .readdirSync(envDir)
  .filter((f) => f.endsWith('.env.local'))
  .filter((f) => !storeArg || f === `${storeArg}.env.local`)
  .sort();

if (storeFiles.length === 0) {
  console.error(`No env-backups/<store>.env.local found for ${storeArg || 'any store'}`);
  process.exit(1);
}

const report = {};

for (const file of storeFiles) {
  const store = file.replace(/\.env\.local$/, '');
  const env = parseEnvFile(path.join(envDir, file));
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    report[store] = { error: 'missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' };
    continue;
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const { data: products, error: pErr } = await supabase
    .from('products')
    .select('id,name,slug,sku,created_at,product_images(url,is_primary,sort_order),product_variants(id,sku,image_url,color,size)')
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (pErr) {
    report[store] = { error: pErr.message };
    continue;
  }

  const imageOwners = new Map();
  for (const p of products || []) {
    for (const img of p.product_images || []) {
      if (!img?.url) continue;
      if (!imageOwners.has(img.url)) imageOwners.set(img.url, []);
      imageOwners.get(img.url).push(p.id);
    }
  }

  const duplicateLike = [];
  const orphanVariants = [];
  const sharedGallery = [];
  const skuCollisions = [];
  const skuOwners = new Map();

  for (const p of products || []) {
    const gallery = new Set((p.product_images || []).map((i) => i.url).filter(Boolean));
    const dup = /\(copy\)/i.test(p.name || '') || /-copy(?:-\w+)?$/i.test(p.slug || '');
    const shared = (p.product_images || [])
      .filter((i) => i.url && (imageOwners.get(i.url) || []).length > 1)
      .map((i) => ({ url: i.url, alsoOnProductIds: (imageOwners.get(i.url) || []).filter((id) => id !== p.id) }));
    if (shared.length > 0) {
      sharedGallery.push({ productId: p.id, name: p.name, slug: p.slug, sharedImages: shared.length });
    }
    const orphans = (p.product_variants || []).filter((v) => v.image_url && !gallery.has(v.image_url));
    if (orphans.length > 0) {
      orphanVariants.push({
        productId: p.id,
        name: p.name,
        slug: p.slug,
        orphanVariantImageCount: orphans.length,
        variants: orphans.map((v) => ({ id: v.id, color: v.color, size: v.size, sku: v.sku, image_url: v.image_url })),
      });
    }
    const allSkus = [
      ...(p.sku ? [{ sku: p.sku.trim(), row: 'product' }] : []),
      ...(p.product_variants || []).filter((v) => v.sku).map((v) => ({ sku: v.sku.trim(), row: v.id })),
    ];
    for (const s of allSkus) {
      if (!skuOwners.has(s.sku)) skuOwners.set(s.sku, []);
      skuOwners.get(s.sku).push({ productId: p.id, name: p.name, row: s.row });
    }
    if (dup) {
      duplicateLike.push({
        productId: p.id,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        imageCount: (p.product_images || []).length,
        variantCount: (p.product_variants || []).length,
        orphanVariantImages: orphans.length,
        sharedGalleryImages: shared.length,
        createdAt: p.created_at,
      });
    }
  }
  for (const [sku, owners] of skuOwners) {
    const productIds = new Set(owners.map((o) => o.productId));
    if (productIds.size > 1) skuCollisions.push({ sku, products: owners.map((o) => ({ productId: o.productId, name: o.name, row: o.row })) });
  }

  report[store] = {
    totalProducts: (products || []).length,
    duplicateLike,
    orphanVariants,
    sharedGallery,
    skuCollisions,
  };
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('DRY RUN — read-only audit (no database writes)\n');
  for (const [store, r] of Object.entries(report)) {
    console.log(`=== ${store} ===`);
    if (r.error) { console.log(`  ERROR: ${r.error}`); continue; }
    console.log(`products: ${r.totalProducts} | duplicate-like: ${r.duplicateLike.length} | orphan-variant-image products: ${r.orphanVariants.length} | shared-gallery products: ${r.sharedGallery.length} | SKU collisions: ${r.skuCollisions.length}`);
    for (const d of r.duplicateLike) {
      console.log(`  DUP  ${d.productId} "${d.name}" slug=${d.slug} sku=${d.sku || '-'} images=${d.imageCount} variants=${d.variantCount} orphanVariantImages=${d.orphanVariantImages} sharedGallery=${d.sharedGalleryImages}`);
    }
    for (const o of r.orphanVariants) {
      console.log(`  ORPHAN ${o.productId} "${o.name}" slug=${o.slug} variants=${o.orphanVariantImageCount}`);
      for (const v of o.variants) console.log(`         variant ${v.id} ${v.color || ''}/${v.size || ''} sku=${v.sku || '-'} image=${v.image_url}`);
    }
    for (const s of r.sharedGallery) console.log(`  SHARED-IMG ${s.productId} "${s.name}" shared=${s.sharedImages}`);
    for (const c of r.skuCollisions) console.log(`  SKU-COLLISION ${c.sku} -> ${c.products.map((p) => `${p.name} [${p.productId}]`).join(' | ')}`);
    console.log('');
  }
}
