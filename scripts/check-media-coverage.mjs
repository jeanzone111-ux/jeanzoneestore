#!/usr/bin/env node
/**
 * Pre-flight for the media URL rewrite: every Supabase Storage path referenced by
 * the database must already exist on the store's VPS disk.
 *
 * Usage: node scripts/check-media-coverage.mjs --store=jeanzone
 * Exit 1 if any referenced path is missing on disk.
 */
import { readFileSync, existsSync } from 'node:fs';
import { Client } from 'ssh2';

const args = process.argv.slice(2);
const store = (args.find((a) => a.startsWith('--store=')) || '').split('=')[1];
if (!store) {
  console.error('Usage: node scripts/check-media-coverage.mjs --store=<store>');
  process.exit(1);
}

const env = {};
for (const raw of readFileSync(`env-backups/${store}.env.local`, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const eq = line.indexOf('=');
  let v = line.slice(eq + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[line.slice(0, eq).trim()] = v;
}

const runSql = async (sql) => {
  const res = await fetch(`https://api.supabase.com/v1/projects/${env.SUPABASE_PROJECT_REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SUPABASE_MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text);
  return JSON.parse(text);
};

const PREFIX = `${(env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '')}/storage/v1/object/public/`;
const LIKE = `'${PREFIX}%'`;

const sql = `
  with refs as (
    select file_url as u from media_library where file_url like ${LIKE}
    union all select url from product_images where url like ${LIKE}
    union all select image_url from product_variants where image_url like ${LIKE}
    union all select image_url from categories where image_url like ${LIKE}
    union all select image_url from collections where image_url like ${LIKE}
    union all select image_url from order_items where image_url like ${LIKE}
    union all select logo_url from store_settings where logo_url like ${LIKE}
    union all select banner_url from store_settings where banner_url like ${LIKE}
    union all select favicon_url from store_settings where favicon_url like ${LIKE}
    union all select unnest(images) from reviews where array_to_string(images, ',') like ${LIKE}
    union all select (regexp_matches(items::text, 'https://[^"]+/storage/v1/object/public/[^"]+', 'g'))[1] from orders where items::text like ${LIKE}
    union all select (regexp_matches(items::text, 'https://[^"]+/storage/v1/object/public/[^"]+', 'g'))[1] from abandoned_carts where items::text like ${LIKE}
    union all select (regexp_matches(content_data::text, 'https://[^"]+/storage/v1/object/public/[^"]+', 'g'))[1] from homepage_sections where content_data::text like ${LIKE}
  )
  select distinct substring(u from char_length('${PREFIX}') + 1) as p from refs where u is not null
`;

const rows = await runSql(sql);
const paths = rows.map((r) => r.p).filter(Boolean);
console.log(`\n[${store}] DB references ${paths.length} distinct storage path(s)`);

const keyPath = (env.VPS_ADMIN_SSH_KEY_PATH || env.VPS_SSH_KEY_PATH || '').replace(/^~(?=$|\/)/, process.env.HOME || '');
if (!existsSync(keyPath)) throw new Error(`Missing SSH key: ${keyPath}`);

const conn = new Client();
const disk = await new Promise((resolve, reject) => {
  conn
    .on('ready', () => {
      conn.exec(`cd ${env.VPS_MEDIA_DIR} && find . -type f | sed 's|^\\./||'`, (err, stream) => {
        if (err) return reject(err);
        let out = '';
        stream.on('close', () => resolve(new Set(out.split('\n').map((s) => s.trim()).filter(Boolean))));
        stream.on('data', (d) => (out += d));
      });
    })
    .on('error', reject)
    .connect({
      host: env.VPS_HOST,
      port: Number(env.VPS_PORT || 22),
      username: 'root',
      privateKey: readFileSync(keyPath),
      readyTimeout: 20000,
    });
});

const missing = paths.filter((p) => !disk.has(p));
conn.end();

console.log(`Files on disk: ${disk.size} · missing referenced files: ${missing.length}`);
if (missing.length) {
  console.log(missing.slice(0, 25).join('\n'));
  process.exit(1);
}
console.log('✅ every referenced file is on the VPS disk — safe to rewrite DB URLs');
