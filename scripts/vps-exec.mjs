#!/usr/bin/env node
/**
 * Minimal SSH runner used when the local `ssh` binary is unusable
 * (sandbox without a /etc/passwd entry: "No user exists for uid N").
 *
 * Reads connection details from `env-backups/<store>.env.local` (RULE VPS-CRED1)
 * and executes a single command over ssh2 with that store's own key.
 *
 * Usage:
 *   node scripts/vps-exec.mjs --store=jeanzone --cmd="uname -a"
 *   node scripts/vps-exec.mjs --store=jeanzone --user=root --cmd="hostnamectl"
 *   node scripts/vps-exec.mjs --store=jeanzone --script=deploy/setup.sh   # run local file remotely
 *
 * Flags: --root (alias for --user=root), --json, --timeout=<ms>
 * Exit code mirrors the remote command's exit status.
 */
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { Client } from 'ssh2';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  if (hit.includes('=')) return hit.slice(hit.indexOf('=') + 1);
  const i = args.indexOf(hit);
  return args[i + 1] ?? fallback;
};
const has = (name) => args.includes(`--${name}`);

const store = flag('store');
if (!store) {
  console.error('Usage: node scripts/vps-exec.mjs --store=<store> --cmd="<command>" [--user=root|deploy]');
  process.exit(1);
}

const envPath = `env-backups/${store}.env.local`;
if (!existsSync(envPath)) {
  console.error(`Missing ${envPath} — refusing to guess a server (RULE VPS-MIX0).`);
  process.exit(1);
}

const env = {};
for (const raw of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#') || !line.includes('=')) continue;
  const eq = line.indexOf('=');
  let value = line.slice(eq + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  env[line.slice(0, eq).trim()] = value;
}

const host = env.VPS_HOST;
const port = Number(env.VPS_PORT || 22);
const username = flag('user', has('root') ? 'root' : env.VPS_USER || 'deploy');
const keyPath = (has('root') ? env.VPS_ADMIN_SSH_KEY_PATH : env.VPS_SSH_KEY_PATH) || env.VPS_SSH_KEY_PATH;
const password = has('no-password')
  ? ''
  : flag('password') || (has('root') ? env.VPS_ROOT_PASSWORD || '' : '');
const timeout = Number(flag('timeout', '120000'));

if (!host) {
  console.error(`${envPath} has no VPS_HOST.`);
  process.exit(1);
}
const resolvedKey = keyPath ? keyPath.replace(/^~(?=$|\/)/, homedir()) : '';
if (!password && (!resolvedKey || !existsSync(resolvedKey))) {
  console.error(`Missing SSH key for ${store}: ${keyPath} (or set VPS_ROOT_PASSWORD for first login)`);
  process.exit(1);
}

let command = flag('cmd');
const scriptPath = flag('script');
if (scriptPath) {
  const abs = resolve(scriptPath);
  if (!existsSync(abs)) {
    console.error(`Missing script: ${abs}`);
    process.exit(1);
  }
  // Expose this store's registry values (and only this store's) to the script,
  // so deploy scripts stay store-agnostic instead of hardcoding a host/dir.
  const sh = (v) => `'${String(v || '').replace(/'/g, `'\\''`)}'`;
  const exported = {
    STORE: store,
    PUBKEY: env.VPS_DEPLOY_PUBKEY,
    APP_DIR: env.VPS_APP_DIR,
    DOMAIN: env.VPS_DOMAIN,
    STAGING_HOST: env.VPS_STAGING_HOST,
    MEDIA_DIR: env.VPS_MEDIA_DIR,
    MEDIA_BASE: env.VPS_MEDIA_PUBLIC_BASE,
    PORT_BLUE: env.VPS_APP_PORT_BLUE,
    PORT_GREEN: env.VPS_APP_PORT_GREEN,
    REGION: env.VPS_REGION,
  };
  const header = Object.entries(exported)
    .filter(([, v]) => v)
    .map(([k, v]) => `export ${k}=${sh(v)}`)
    .join('\n');
  command = `bash -s <<'REMOTE_SCRIPT_EOF'\n${header}\n${readFileSync(abs, 'utf8')}\nREMOTE_SCRIPT_EOF`;
}
if (!command) {
  console.error('Provide --cmd="..." or --script=<local file>.');
  process.exit(1);
}

const conn = new Client();
let exitCode = 0;
const timer = setTimeout(() => {
  console.error(`Timed out after ${timeout} ms`);
  conn.end();
  process.exit(124);
}, timeout);

conn
  .on('ready', () => {
    conn.exec(command, (err, stream) => {
      if (err) {
        clearTimeout(timer);
        console.error(`exec failed: ${err.message}`);
        conn.end();
        process.exit(1);
      }
      stream
        .on('close', (code) => {
          clearTimeout(timer);
          exitCode = typeof code === 'number' ? code : 0;
          conn.end();
        })
        .on('data', (d) => process.stdout.write(d))
        .stderr.on('data', (d) => process.stderr.write(d));
    });
  })
  .on('error', (err) => {
    clearTimeout(timer);
    console.error(`SSH error (${store} → ${username}@${host}:${port}): ${err.message}`);
    process.exit(1);
  })
  .on('close', () => process.exit(exitCode))
  .connect({
    host,
    port,
    username,
    ...(password ? { password } : {}),
    ...(resolvedKey && existsSync(resolvedKey) ? { privateKey: readFileSync(resolvedKey) } : {}),
    readyTimeout: 20000,
    keepaliveInterval: 15000,
  });
