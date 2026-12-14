#!/usr/bin/env node
/**
 * Migrates a store's media from Supabase Storage → its OWN VPS disk
 * (RULE VPS-STORAGE1 / S10). Store-agnostic: every value comes from
 * env-backups/<store>.env.local.
 *
 * Phase A (this script):
 *   list every object in the store's Supabase bucket → download → upload to
 *   <VPS_MEDIA_DIR>/<bucket>/... in ONE tar (no per-file SSH round-trips) →
 *   verify count + bytes.
 *
 * Phase B (separate, reviewed SQL): rewrite DB URLs from
 *   https://<ref>.supabase.co/storage/v1/object/public/<bucket>/...
 * to
 *   https://img.<domain>/<bucket>/...
 *
 * Usage: node scripts/migrate-media-to-vps.mjs --store=jeanzone [--dry-run] [--bucket=product-images]
 */
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { readFileSync, existsSync } from 'node:fs';
import { Client } from 'ssh2';

const args = process.argv.slice(2);
const flag = (n, d = '') => {
  const hit = args.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
  if (!hit) return d;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : 'true';
};
const store = flag('store');
const dryRun = args.includes('--dry-run');
const bucket = flag('bucket', 'product-images');
if (!store) {
  console.error('Usage: node scripts/migrate-media-to-vps.mjs --store=<store> [--dry-run] [--bucket=product-images]');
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

const SUPABASE = (env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const MEDIA_DIR = env.VPS_MEDIA_DIR;
const MEDIA_BASE = env.VPS_MEDIA_PUBLIC_BASE;
if (!SUPABASE || !KEY || !MEDIA_DIR || !env.VPS_HOST) {
  console.error('env file needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VPS_HOST, VPS_MEDIA_DIR');
  process.exit(1);
}

const auth = { Authorization: `Bearer ${KEY}`, apikey: KEY };

async function listAll(prefix = '') {
  const out = [];
  let offset = 0;
  for (;;) {
    const res = await fetch(`${SUPABASE}/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    if (!res.ok) throw new Error(`list ${bucket}/${prefix} → ${res.status} ${await res.text()}`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      const path = `${prefix}${row.name}`;
      if (row.id === null || row.metadata === null) {
        out.push(...(await listAll(`${path}/`)));
      } else {
        out.push({ path, size: row.metadata?.size ?? 0 });
      }
    }
    if (rows.length < 100) break;
    offset += 100;
  }
  return out;
}

console.log(`\n[${store}] bucket=${bucket} → ${MEDIA_BASE}/${bucket}\n`);
const objects = await listAll('');
const totalBytes = objects.reduce((n, o) => n + (o.size || 0), 0);
console.log(`Found ${objects.length} object(s), ${(totalBytes / 1048576).toFixed(1)} MB`);
if (dryRun) {
  for (const o of objects.slice(0, 15)) console.log(`  ${o.path} (${(o.size / 1024).toFixed(0)} KB)`);
  if (objects.length > 15) console.log(`  … ${objects.length - 15} more`);
  process.exit(0);
}
if (objects.length === 0) {
  console.log('Nothing to migrate.');
  process.exit(0);
}

// 1. Download all objects locally.
const workDir = join(tmpdir(), `media-${store}-${Date.now()}`);
const bucketDir = join(workDir, bucket);
mkdirSync(bucketDir, { recursive: true });
let downloaded = 0;
let bytes = 0;
for (const o of objects) {
  const url = `${SUPABASE}/storage/v1/object/public/${bucket}/${o.path.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`  ! skip ${o.path} (${res.status})`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const target = join(bucketDir, o.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, buf);
  downloaded += 1;
  bytes += buf.length;
  if (downloaded % 50 === 0) console.log(`  downloaded ${downloaded}/${objects.length}`);
}
console.log(`Downloaded ${downloaded}/${objects.length} (${(bytes / 1048576).toFixed(1)} MB)`);

// 2. One tarball → upload → extract on the box.
const tarPath = join(workDir, `${bucket}.tar.gz`);
execFileSync('tar', ['-czf', tarPath, '-C', workDir, bucket], {
  env: { ...process.env, COPYFILE_DISABLE: '1' },
});
console.log(`Archive: ${(readFileSync(tarPath).length / 1048576).toFixed(1)} MB`);

const keyPath = (env.VPS_ADMIN_SSH_KEY_PATH || env.VPS_SSH_KEY_PATH || '').replace(/^~(?=$|\/)/, process.env.HOME || '');
if (!keyPath || !existsSync(keyPath)) throw new Error(`Missing SSH key: ${keyPath}`);

const conn = new Client();
const run = (cmd) =>
  new Promise((resolve, reject) => {
    conn.exec(cmd, (err, stream) => {
      if (err) return reject(err);
      let out = '';
      let errOut = '';
      stream.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd}\n${errOut || out}`)))).on('data', (d) => (out += d));
      stream.stderr.on('data', (d) => (errOut += d));
    });
  });

await new Promise((resolve, reject) => {
  conn
    .on('ready', resolve)
    .on('error', reject)
    .connect({
      host: env.VPS_HOST,
      port: Number(env.VPS_PORT || 22),
      username: 'root',
      privateKey: readFileSync(keyPath),
      readyTimeout: 20000,
    });
});

const remoteTar = `/tmp/${store}-${bucket}.tar.gz`;
await new Promise((resolve, reject) => {
  conn.sftp((err, sftp) => {
    if (err) return reject(err);
    sftp.fastPut(tarPath, remoteTar, (e) => (e ? reject(e) : resolve()));
  });
});
console.log('Uploaded archive');

const remote = await run(
  `install -d -m 775 ${MEDIA_DIR}/${bucket} && tar -xzf ${remoteTar} -C ${MEDIA_DIR} && rm -f ${remoteTar} && chown -R 1001:1001 ${MEDIA_DIR}/${bucket} && chmod -R a+rX ${MEDIA_DIR}/${bucket} && echo "files=$(find ${MEDIA_DIR}/${bucket} -type f | wc -l) bytes=$(du -sb ${MEDIA_DIR}/${bucket} | cut -f1)"`
);
console.log(remote.trim());

// 3. Spot-check one object over HTTPS.
const sample = objects[0].path;
const probe = await fetch(`${MEDIA_BASE}/${bucket}/${sample.split('/').map(encodeURIComponent).join('/')}`);
console.log(`HTTP check ${MEDIA_BASE}/${bucket}/${sample} → ${probe.status}`);

conn.end();
rmSync(workDir, { recursive: true, force: true });
console.log(`\n✅ Files on disk. Next (reviewed): rewrite DB URLs from ${SUPABASE}/storage/v1/object/public/${bucket}/ → ${MEDIA_BASE}/${bucket}/`);
