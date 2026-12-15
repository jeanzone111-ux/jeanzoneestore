#!/usr/bin/env node
/**
 * Generates one guide folder per store: docs/stores/<store>/{README,DEPLOY,STORAGE,CACHE,SECRETS}.md
 * (RULE PER-STORE-DOCS1).
 *
 * Values are read ONLY from that store's own env-backups/<store>.env.local — never
 * from another store, never from a hardcoded list. Secrets are never written: the
 * docs record *where* a value comes from, not the value.
 *
 * Existing files are left untouched unless --force is passed, so hand-written
 * detail is never destroyed.
 *
 * Store-specific facts survive regeneration: put them in
 * docs/stores/<store>/<FILE>.notes.md (e.g. DEPLOY.notes.md) and the generator
 * appends them under "Store-specific notes" — that fragment is safe with --force.
 *
 * Usage: node scripts/gen-store-docs.mjs [--store=<slug>] [--force] [--check]
 *   --check → exit 1 if any store is missing its docs (CI / isolation gate)
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => {
  const hit = args.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
  if (!hit) return '';
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : 'true';
};
const onlyStore = flag('store');
const force = args.includes('--force');
const check = args.includes('--check');

const BACKUP_DIR = 'env-backups';
const DOCS_DIR = join('docs', 'stores');

function parseEnv(path) {
  const out = {};
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eq = line.indexOf('=');
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, eq).trim()] = v;
  }
  return out;
}

const stores = readdirSync(BACKUP_DIR)
  .filter((f) => f.endsWith('.env.local'))
  .map((f) => f.replace(/\.env\.local$/, ''))
  .filter((s) => !onlyStore || s === onlyStore);

const or = (v, f = '_not set_') => (v && String(v).trim() ? String(v).trim() : f);
const hostKind = (env) => {
  if (env.VPS_HOST) return 'VPS (Contabo)';
  if (env.CF_WORKER_SUBDOMAIN) return 'Cloudflare Worker (Mode A)';
  return 'Vercel (Mode B)';
};
const mediaBackend = (env) => {
  if (env.MEDIA_ROOT || env.MEDIA_PUBLIC_BASE) return 'VPS local disk';
  if (env.R2_PUBLIC_BASE && env.R2_UPLOAD_ENABLED === 'true') return 'Cloudflare R2';
  return 'Supabase Storage';
};

const isVps = (env) => Boolean(env.VPS_HOST);
const domainOf = (env) => or(env.VPS_DOMAIN || env.NEXT_PUBLIC_SITE_URL);

/** The VPS workflow that actually belongs to this store (repo-guarded), if any. */
function vpsWorkflowFile(store) {
  for (const name of [`${store}-vps-deploy.yml`, 'vps-deploy.yml']) {
    if (existsSync(join('.github', 'workflows', name))) return name;
  }
  return 'vps-deploy.yml';
}

function deployDoc(store, env, repo) {
  const domain = domainOf(env);

  if (isVps(env)) {
    const appDir = or(env.VPS_APP_DIR);
    const ports = `${or(env.VPS_APP_PORT_BLUE, '—')} / ${or(env.VPS_APP_PORT_GREEN, '—')}`;
    return `# ${store} — deploy

| Item | Value |
|---|---|
| Target | ${hostKind(env)} |
| Repository | ${repo} |
| Workflow | \`.github/workflows/${vpsWorkflowFile(store)}\` (repo-guarded) |
| VPS host | ${or(env.VPS_HOST)} |
| VPS user | ${or(env.VPS_USER, 'deploy')} (port ${or(env.VPS_PORT, '22')}) |
| App dir | ${appDir} |
| Blue / green ports | ${ports} |
| Staging host | ${or(env.VPS_STAGING_HOST)} |
| Live host | ${domain} |
| Smoke host | https://${or(env.VPS_STAGING_HOST || env.VPS_DOMAIN)} |

## Pipeline

1. Push to the store's own repo/branch → workflow builds the Docker image → pushes to GHCR under **that repo's** namespace.
2. Workflow SSHes in with **this store's** key and runs \`${appDir}/vps-deploy.sh <image:tag>\`.
3. Script: pull → start idle colour → \`/api/health?deep=1\` → smoke (\`/\`, \`/shop\`, \`/api/search/catalog\`) → switch Caddy → stop old colour → warm pages.
4. Rollback: \`${appDir}/vps-rollback.sh\` (uses \`previous_image\`), or pass an explicit image tag.
5. After a green deploy: \`npm run stores:purge -- --store=${store}\` (this zone + ISR only).

## Required repository secrets (this repo only)

\`VPS_HOST\`, \`VPS_USER\`, \`VPS_PORT\`, \`VPS_SSH_KEY\`, \`GHCR_READ_TOKEN\`, plus the \`NEXT_PUBLIC_*\` build args.
Never reuse another store's key or token.

## Verification gates

- [ ] \`/api/health?deep=1\` returns ok
- [ ] \`/\`, \`/shop\`, \`/category/*\` 200 and render this store's brand
- [ ] admin login works; admin is \`no-store\`/noindex
- [ ] checkout → order row lands in **this** Supabase project
- [ ] WhatsApp order link opens with this store's number
- [ ] media URL returns 200 from ${or(env.VPS_MEDIA_PUBLIC_BASE || env.R2_PUBLIC_BASE)}
- [ ] cache purge reaches this zone only
`;
  }

  // Vercel (Mode B)
  const project = or(env.VERCEL_PROJECT_NAME);
  const team = or(env.VERCEL_TEAM_SLUG || env.VERCEL_TEAM_ID);
  return `# ${store} — deploy

| Item | Value |
|---|---|
| Target | Vercel (Mode B) — no VPS for this store |
| Repository | ${repo} |
| Production branch | \`main\` |
| Vercel project | \`${project}\` |
| Vercel team | \`${team}\` |
| Live host | ${domain} |
| Health check | ${domain}/api/health?deep=1 |
| Media backend | ${mediaBackend(env)} |

## Pipeline

1. Push to **this store's** repo \`main\` → the Vercel project builds from its own Git integration (one project per store, never shared).
2. Build-time env comes from this project's Vercel env vars (\`npm run stores:sync-envs\` writes them); never read another store's project.
3. No local \`vercel link\` needed — trigger/inspect through the API with this store's token + project id (\`POST https://api.vercel.com/v13/deployments\` / \`GET .../v6/deployments\`).
4. Rollback: Vercel dashboard → Deployments → promote a previous READY build (or re-deploy that commit SHA).
5. After \`READY\`: \`npm run stores:purge -- --store=${store}\` (this zone + ISR only).

## GitHub access requirements (this repo only)

- The repo PAT needs \`repo\` **and** \`workflow\` scope. A \`repo\`-only token is rejected as soon as a commit touches \`.github/workflows/*\` ("refusing to allow a Personal Access Token to create or update workflow").
- Workaround until the scope is added: push a tree that excludes \`.github/workflows\` (the workflows already exist on GitHub; the VPS ones are repo-guarded to their own store anyway).
- The Vercel account must be able to authorise builds for this repo; where the project has an author gate, an identical tree must be re-committed by an authorised author (see notes below).

## Verification gates

- [ ] Latest deployment is \`READY\` and serves commit \`<sha>\`
- [ ] \`/api/health?deep=1\` returns ok with \`db: ok\`
- [ ] \`/\`, \`/shop\`, \`/category/*\` 200 and render this store's brand
- [ ] admin login works; admin is \`no-store\`/noindex
- [ ] checkout → order row lands in **this** Supabase project
- [ ] WhatsApp order link opens with this store's number
- [ ] media URL returns 200 from the backend above
- [ ] cache purge reaches this zone only
`;
}

function cacheDoc(store, env) {
  const appDir = or(env.VPS_APP_DIR, '/opt/<store>');
  const archiveRows = isVps(env)
    ? `| Static archive | ${appDir}/static-archive |
| Image cache dir | ${appDir}/image-cache |`
    : `| Static archive | n/a — Vercel serverless (no disk archive) |
| Image cache dir | n/a — served by ${mediaBackend(env)} |`;

  return `# ${store} — cache

| Item | Value |
|---|---|
| Platform cache | ${hostKind(env)} + Cloudflare edge |
| Cloudflare zone | ${or(env.CLOUDFLARE_ZONE_ID)} |
${archiveRows}
| Revalidate endpoint | \`/api/revalidate\` (secret header) |
| Purge secret | stored in \`env-backups/${store}.env.local\` → \`REVALIDATE_SECRET\` (**must be unique to this store**) |
| CF purge skip | \`${or(env.SKIP_CLOUDFLARE_PURGE, 'false')}\` |

## Rules

1. Purge only this zone's tags/URLs; a purge that touches another store's zone is an incident.
2. ISR + tag revalidation must land within one request after a write (RULE C12).
3. Checkout/order writes never purge (RULE C15).
4. \`html-pages\` rule TTL is 30 days by design; do not "tune" it per store without measuring.
5. Verify with a HIT → edit → purge → MISS → HIT cycle on this store only.
`;
}

function render(store, env) {
  const repo = env.GITHUB_REPO ? `${or(env.GITHUB_USERNAME, '<user>')}/${env.GITHUB_REPO}` : '_not set_';
  const domain = or(env.VPS_DOMAIN || env.NEXT_PUBLIC_SITE_URL);
  const mediaBase = or(env.VPS_MEDIA_PUBLIC_BASE || env.R2_PUBLIC_BASE || env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE);
  const appDir = or(env.VPS_APP_DIR);
  const ports = `${or(env.VPS_APP_PORT_BLUE, '—')} / ${or(env.VPS_APP_PORT_GREEN, '—')}`;

  return {
    'README.md': `# ${store} — store operations guide

> **Scope:** this file describes **${store} only**. Never copy a host, path, port,
> bucket, zone, key or secret from another store into this file (RULE PER-STORE-DOCS1).
>
> Generated by \`npm run stores:docs\` from \`env-backups/${store}.env.local\`.
> Regenerating with \`--force\` overwrites edits — edit by hand instead, and keep the facts true.

## Identity

| Item | Value |
|---|---|
| Store slug | \`${store}\` |
| Hosting target | ${hostKind(env)} |
| Primary domain | ${domain} |
| Media backend | ${mediaBackend(env)} |
| Media public base | ${mediaBase} |
| App directory | ${appDir} |
| Blue / green ports | ${ports} |
| Repository | ${repo} |
| Region | ${or(env.VPS_REGION)} |
| Supabase project | ${or(env.SUPABASE_PROJECT_REF)} |
| Cloudflare zone | ${or(env.CLOUDFLARE_ZONE_ID)} |

## Guides

| File | Covers |
|---|---|
| [DEPLOY.md](DEPLOY.md) | ${isVps(env) ? 'repo, workflow, image, ports, smoke host, rollback' : 'repo, Vercel project, build trigger, rollback, verification gates'} |
| [STORAGE.md](STORAGE.md) | media backend, paths, public URL, upload rules |
| [CACHE.md](CACHE.md) | CF zone/rules, ISR, purge secret location |
| [SECRETS.md](SECRETS.md) | where every credential comes from (no values) |

Generic procedure for every store: [\`docs/VPS_PER_STORE_SETUP_GUIDE.md\`](../../VPS_PER_STORE_SETUP_GUIDE.md).
Isolation rules: [\`docs/agent-rules/36-vps-per-store-isolation.md\`](../../agent-rules/36-vps-per-store-isolation.md).

## Golden rules for this store

1. Only this store's values — a value from another store is a mix-up, not a shortcut.
2. Storage stays on **${mediaBackend(env)}**; never add a second backend "just in case".
3. Deploy only through this store's own workflow/key; no manual edits to another store's box.
4. Cache purge must reach **this** zone only.
5. Any infra change updates this folder in the same task.
`,
    'DEPLOY.md': deployDoc(store, env, repo),
    'STORAGE.md': `# ${store} — storage

| Item | Value |
|---|---|
| Backend | ${mediaBackend(env)} |
| Media root (disk) | ${or(env.VPS_MEDIA_DIR || env.MEDIA_ROOT)} |
| Public base | ${mediaBase} |
| Bucket (object storage) | ${or(env.R2_IMAGES_BUCKET || 'product-images')} |
| Supabase Storage | ${mediaBackend(env) === 'Supabase Storage' ? 'in use (legacy Mode B)' : '**banned** for this store'} |
| Upload route | \`app/api/upload-image\` → ${mediaBackend(env)} |

## Rules

1. **One backend only.** ${mediaBackend(env)} is the single source; no silent fallback to another backend (RULE S10/S11).
2. WebP ≤80KB, max dimension per \`lib/platform/imageOptimize\`.
3. Disk mode layout: \`<MEDIA_ROOT>/<bucket>/<yyyymm>/<file>.webp\` → \`${mediaBase}/<bucket>/<yyyymm>/<file>.webp\`.
4. Files are immutable; replacing an image writes a new versioned key and re-points DB rows.
5. Never point this store at another store's bucket, media root or public base.
`,
    'CACHE.md': cacheDoc(store, env),
    'SECRETS.md': `# ${store} — credentials (where they come from, never the values)

> Values live only in \`env-backups/${store}.env.local\` (chmod 600, gitignored).
> Never paste a value here, in a doc, in a commit, or in chat.

| Credential | Source | Present |
|---|---|---|
| VPS root password | Contabo email → panel Reset password (SSH-Key tab avoids passwords) | ${env.VPS_ROOT_PASSWORD ? 'first-login only' : 'removed (key auth)'} |
| Store SSH key | \`node scripts/gen-ssh-key.mjs --out ~/.ssh/${store}_vps_ed25519\` | ${env.VPS_SSH_KEY_PATH ? 'yes' : 'no'} |
| Contabo customer/order id | Contabo panel header / order email | ${env.VPS_CUSTOMER_ID ? 'yes' : 'no'} |
| Cloudflare API token | CF → My Profile → API Tokens | ${env.CLOUDFLARE_API_TOKEN ? 'yes' : 'no'} |
| Cloudflare zone id | CF zone Overview sidebar | ${env.CLOUDFLARE_ZONE_ID ? 'yes' : 'no'} |
| Supabase URL + keys | Supabase → Project → Settings → API | ${env.SUPABASE_SERVICE_ROLE_KEY ? 'yes' : 'no'} |
| GitHub PAT (repo + workflow) | GitHub → Settings → Developer settings → Tokens | ${env.GITHUB_TOKEN ? 'yes' : 'no'} |
| GHCR read token | GitHub PAT with read:packages | repo secret |
| REVALIDATE_SECRET | \`openssl rand -hex 32\` (unique per store) | ${env.REVALIDATE_SECRET ? 'yes' : 'no'} |
| WhatsApp / brand settings | admin panel → store settings (not env) | runtime |

## Rotation

One store at a time: new value → \`env-backups/${store}.env.local\` → live runtime (\`${appDir}/.env\` or provider env) → caller (Supabase trigger/webhook) → deploy/purge → verify. Never rotate two stores in the same window.
`,
  };
}

let missing = 0;
let written = 0;

/** Hand-written per-store fragment (survives --force): docs/stores/<store>/<NAME>.notes.md */
function notesFor(store, file) {
  const notesPath = join(DOCS_DIR, store, file.replace(/\.md$/, '.notes.md'));
  if (!existsSync(notesPath)) return '';
  const body = readFileSync(notesPath, 'utf8').trim();
  if (!body) return '';
  return `\n## Store-specific notes\n\n${body}\n\n> Appended from \`${file.replace(/\.md$/, '.notes.md')}\` — edit that file, not this section.\n`;
}

for (const store of stores) {
  const env = parseEnv(join(BACKUP_DIR, `${store}.env.local`));
  const dir = join(DOCS_DIR, store);
  if (check) {
    if (!existsSync(join(dir, 'README.md'))) {
      console.log(`✗ ${store}: missing ${dir}/README.md`);
      missing += 1;
    }
    continue;
  }
  mkdirSync(dir, { recursive: true });
  for (const [file, body] of Object.entries(render(store, env))) {
    const target = join(dir, file);
    if (existsSync(target) && !force) {
      console.log(`= ${target} (kept — hand-edited)`);
      continue;
    }
    writeFileSync(target, body + notesFor(store, file));
    console.log(`✓ ${target}`);
    written += 1;
  }
}

if (check) {
  console.log(missing === 0 ? '✓ every store has its own guide' : `✗ ${missing} store(s) missing docs`);
  process.exit(missing === 0 ? 0 : 1);
}
console.log(`\nDone — ${written} file(s) written across ${stores.length} store(s).`);
