#!/usr/bin/env node
/**
 * Store isolation verifier (RULE VPS-ONE1 / VPS-CRED1 / ISO-ALL1).
 *
 * Reads every `env-backups/<store>.env.local` and fails when two stores share
 * something that MUST be unique (server, database, media root, bucket, SSH key,
 * revalidation secret, deploy dir) — the exact mix-ups that break one store
 * while "fixing" another.
 *
 * Usage: node scripts/verify-store-isolation.mjs [--json] [--strict]
 *
 * Exit codes: 0 = isolated, 1 = hard violation, 2 = warnings only (unless --strict).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const BACKUP_DIR = 'env-backups';
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const strict = args.includes('--strict');

/** Must be unique per store — sharing = production incident. */
const HARD_KEYS = [
  'VPS_HOST',
  'VPS_IPV6_SUBNET',
  'VPS_APP_DIR',
  'VPS_MEDIA_DIR',
  'VPS_SSH_KEY_PATH',
  'VPS_DOMAIN',
  'DATABASE_URL',
  'DIRECT_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_PROJECT_REF',
  'SUPABASE_SERVICE_ROLE_KEY',
  'R2_IMAGES_BUCKET',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_ENDPOINT',
  'R2_PUBLIC_BASE',
  'NEXT_INC_CACHE_R2_BUCKET',
  'REVALIDATE_SECRET',
  'CLOUDFLARE_ZONE_ID',
  'VERCEL_PROJECT_NAME',
  'GITHUB_REPO',
  'NEXT_PUBLIC_SITE_URL',
];

/** Account-level values: may legitimately match, but flag for review. */
const WARN_KEYS = [
  'CF_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'R2_ACCOUNT_ID',
  'VERCEL_TOKEN',
  'VERCEL_TEAM_ID',
  'VPS_CUSTOMER_ID',
  'GEMINI_API_KEY',
  'META_ACCESS_TOKEN',
  'SUPABASE_MGMT_TOKEN',
];

const SECRET_KEYS = new Set([
  'CLOUDFLARE_API_TOKEN',
  'R2_SECRET_ACCESS_KEY',
  'R2_ACCESS_KEY_ID',
  'SUPABASE_SERVICE_ROLE_KEY',
  'REVALIDATE_SECRET',
  'VERCEL_TOKEN',
  'GEMINI_API_KEY',
  'SUPABASE_MGMT_TOKEN',
  'R2_API_TOKEN',
  'R2_USER_API_TOKEN',
  'R2_USER_SECRET_ACCESS_KEY',
  'R2_USER_ACCESS_KEY_ID',
  'META_ACCESS_TOKEN',
  'GITHUB_TOKEN',
  'DATABASE_URL',
  'DIRECT_URL',
]);

function parseEnv(path) {
  const out = {};
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const mask = (key, value) => {
  if (!SECRET_KEYS.has(key)) return value;
  if (value.length <= 8) return '***';
  return `${value.slice(0, 4)}***${value.slice(-2)}`;
};

if (!existsSync(BACKUP_DIR)) {
  console.error(`Missing ${BACKUP_DIR}/ — nothing to verify.`);
  process.exit(1);
}

const files = readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.env.local'));
const stores = files.map((file) => ({
  store: file.replace(/\.env\.local$/, ''),
  env: parseEnv(join(BACKUP_DIR, file)),
}));

const violations = [];
const warnings = [];

for (const key of HARD_KEYS) {
  const owners = new Map();
  for (const { store, env } of stores) {
    const value = (env[key] || '').trim();
    if (!value) continue;
    if (!owners.has(value)) owners.set(value, []);
    owners.get(value).push(store);
  }
  for (const [value, list] of owners) {
    if (list.length > 1) {
      violations.push({ key, value: mask(key, value), stores: list });
    }
  }
}

for (const key of WARN_KEYS) {
  const owners = new Map();
  for (const { store, env } of stores) {
    const value = (env[key] || '').trim();
    if (!value) continue;
    if (!owners.has(value)) owners.set(value, []);
    owners.get(value).push(store);
  }
  for (const [value, list] of owners) {
    if (list.length > 1) warnings.push({ key, value: mask(key, value), stores: list });
  }
}

// Per-store sanity checks
for (const { store, env } of stores) {
  const host = (env.VPS_HOST || '').trim();
  const appDir = (env.VPS_APP_DIR || '').trim();
  if (host && !appDir) {
    violations.push({ key: 'VPS_APP_DIR', value: '(missing)', stores: [store] });
  }
  if (appDir && !appDir.endsWith(`/${store}`)) {
    violations.push({
      key: 'VPS_APP_DIR',
      value: `${appDir} ≠ /opt/${store}`,
      stores: [store],
    });
  }
  if (env.VPS_APP_PORT_BLUE && env.VPS_APP_PORT_GREEN && env.VPS_APP_PORT_BLUE === env.VPS_APP_PORT_GREEN) {
    violations.push({ key: 'VPS_PORT', value: 'blue === green', stores: [store] });
  }
  const siteUrl = (env.NEXT_PUBLIC_SITE_URL || '').trim();
  if (siteUrl && !/^https:\/\//.test(siteUrl)) {
    warnings.push({ key: 'NEXT_PUBLIC_SITE_URL', value: siteUrl, stores: [store] });
  }
}

// Per-store guide presence (RULE PER-STORE-DOCS1): every store in env-backups
// must own docs/stores/<store>/README.md — no shared/borrowed guide.
for (const { store } of stores) {
  if (!existsSync(join('docs', 'stores', store, 'README.md'))) {
    violations.push({
      key: 'docs/stores/<store>/README.md',
      value: '(missing)',
      stores: [store],
    });
  }
}

// Same host + same app dir pair must never repeat (already covered by both hard
// keys, but report the pair explicitly for a clearer message).
const hostDirPairs = new Map();
for (const { store, env } of stores) {
  const pair = `${(env.VPS_HOST || '').trim()}|${(env.VPS_APP_DIR || '').trim()}`;
  if (pair === '|') continue;
  if (!hostDirPairs.has(pair)) hostDirPairs.set(pair, []);
  hostDirPairs.get(pair).push(store);
}

if (asJson) {
  console.log(JSON.stringify({ stores: stores.map((s) => s.store), violations, warnings }, null, 2));
} else {
  console.log(`\nStore isolation check — ${stores.length} store(s): ${stores.map((s) => s.store).join(', ')}\n`);
  if (violations.length === 0) {
    console.log('✓ No shared/duplicated values on must-be-unique keys.');
  } else {
    console.log('✗ VIOLATIONS (must be fixed — stores are NOT isolated):');
    for (const v of violations) {
      console.log(`  • ${v.key} = ${v.value}  ← ${v.stores.join(' + ')}`);
    }
  }
  if (warnings.length > 0) {
    console.log('\n⚠ Account-level values shared (review — allowed only for a single cloud account):');
    for (const w of warnings) {
      console.log(`  • ${w.key} = ${w.value}  ← ${w.stores.join(' + ')}`);
    }
  }
  console.log('');
}

const failed = violations.length > 0 || (strict && warnings.length > 0);
process.exit(failed ? 1 : 0);
