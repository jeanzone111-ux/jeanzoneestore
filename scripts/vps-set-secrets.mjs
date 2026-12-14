#!/usr/bin/env node
/**
 * Sets a repo's GitHub Actions secrets from env-backups/<store>.env.local
 * (RULE VPS-CRED1: each repo gets ONLY its own store's values).
 *
 * Values are encrypted with the repo's public key (libsodium sealed box) and
 * never printed.
 *
 * Usage: node scripts/vps-set-secrets.mjs --store=jeanzone [--dry-run]
 */
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import sodium from 'libsodium-wrappers';

await sodium.ready;

const args = process.argv.slice(2);
const flag = (n, d = '') => {
  const hit = args.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
  if (!hit) return d;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : 'true';
};
const store = flag('store');
const dryRun = args.includes('--dry-run');
const cwd = process.cwd();

const env = {};
for (const raw of readFileSync(`env-backups/${store}.env.local`, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const eq = line.indexOf('=');
  let v = line.slice(eq + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[line.slice(0, eq).trim()] = v;
}

const repo = `${env.GITHUB_USERNAME}/${env.GITHUB_REPO}`;
const token = env.GITHUB_TOKEN;
if (!repo || !token) {
  console.error(`env-backups/${store}.env.local needs GITHUB_USERNAME, GITHUB_REPO, GITHUB_TOKEN`);
  process.exit(1);
}

const keyPath = (env.VPS_SSH_KEY_PATH || '').replace(/^~(?=$|\/)/, homedir());
const privateKey = keyPath && existsSync(keyPath) ? readFileSync(keyPath, 'utf8') : '';

// Only this store's own values — no fallback to another store's env.
const secrets = {
  VPS_HOST: env.VPS_HOST,
  VPS_USER: env.VPS_USER || 'deploy',
  VPS_PORT: env.VPS_PORT || '22',
  VPS_SSH_KEY: privateKey,
  GHCR_READ_TOKEN: env.GITHUB_TOKEN,
  NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_SITE_URL: env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_BRAND_NAME: env.NEXT_PUBLIC_BRAND_NAME || '',
  NEXT_PUBLIC_TWITTER_HANDLE: env.NEXT_PUBLIC_TWITTER_HANDLE || '',
  NEXT_PUBLIC_ADMIN_EMAIL: env.NEXT_PUBLIC_ADMIN_EMAIL || env.ADMIN_EMAIL || '',
  NEXT_PUBLIC_META_PIXEL_ID: env.NEXT_PUBLIC_META_PIXEL_ID || '',
  NEXT_PUBLIC_SUPABASE_PROXY_URL: env.NEXT_PUBLIC_SUPABASE_PROXY_URL || '',
  NEXT_PUBLIC_MEDIA_PUBLIC_BASE: env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE || '',
};

const api = (p, init = {}) =>
  fetch(`https://api.github.com${p}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
  });

const pkRes = await api(`/repos/${repo}/actions/secrets/public-key`);
if (!pkRes.ok) {
  console.error(`Cannot read public key for ${repo}: ${pkRes.status} ${await pkRes.text()}`);
  process.exit(1);
}
const { key, key_id } = await pkRes.json();
const keyBytes = Buffer.from(key, 'base64');

async function putSecret(name, value) {
  if (value === undefined || value === '') {
    console.log(`- ${name}: empty → skipped`);
    return;
  }
  if (dryRun) {
    console.log(`~ ${name}: would set (${String(value).length} chars)`);
    return;
  }
  const sealed = sodium.crypto_box_seal(sodium.from_string(String(value)), keyBytes);
  const encrypted_value = Buffer.from(sealed).toString('base64');
  const res = await api(`/repos/${repo}/actions/secrets/${name}`, {
    method: 'PUT',
    body: JSON.stringify({ encrypted_value, key_id }),
  });
  console.log(res.ok ? `✓ ${name}` : `✗ ${name}: ${res.status} ${await res.text()}`);
}

console.log(`\nSecrets → ${repo} (store: ${store})\n`);
for (const [name, value] of Object.entries(secrets)) await putSecret(name, value);
const list = await api(`/repos/${repo}/actions/secrets`);
if (list.ok) {
  const j = await list.json();
  console.log(`\nNow present (${j.total_count}): ${(j.secrets || []).map((s) => s.name).join(', ')}`);
}
