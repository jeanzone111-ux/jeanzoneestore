#!/usr/bin/env node
/**
 * verify-db-schema.mjs — DB ⇄ migrations drift gate (RULE SYNC1, extended).
 *
 * `check:setup` only proves that migration FILES are reflected in
 * SUPER_MASTER_SCHEMA.sql. It cannot see a live database that never ran a
 * migration (the 2026-12-15 jeanzone incident: missing `abandoned_carts.notes`,
 * email campaign tables, and a missing product-slug trigger on totvogue/zaynahs).
 *
 * This script derives the REQUIRED schema from `supabase/migrations/*.sql`
 * (tables, columns, functions, triggers) and checks every store in
 * `env-backups/*.env.local` against it.
 *
 * Usage:
 *   npm run db:verify                 # report drift, exit 1 if any
 *   npm run db:verify -- --store=jeanzone
 *   npm run db:sync                   # apply the OWNING migration for each gap, then re-verify
 *
 * Files marked `_REVIEW_` are intentionally unapplied and are skipped.
 * Everything else is expected to exist on every store.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');
const ENV_DIR = path.join(ROOT, 'env-backups');

const args = process.argv.slice(2);
const onlyStore = args.find((a) => a.startsWith('--store='))?.split('=')[1] || '';
const fix = args.includes('--fix');

function parseEnv(file) {
  const out = {};
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}

/** name → { kind, owner: migrationFile } */
const required = new Map();
const add = (kind, name, owner) => {
  const key = `${kind}:${name}`;
  if (!required.has(key)) required.set(key, { kind, name, owner });
};

/** Pull the identifier out of `"quoted-name"` or `plain_name` (last segment of a dotted name). */
function ident(raw) {
  const clean = raw.replace(/"/g, '').trim();
  return clean.includes('.') ? clean.split('.').pop() : clean;
}

const NAME = String.raw`("(?:[^"]+)"|(?:[a-zA-Z0-9_]+\.)?[a-zA-Z0-9_$]+)`;

for (const file of fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
  if (/_REVIEW_/i.test(file)) continue;
  const raw = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
  // Strip comments first: a comment such as `-- Add column to products` used to
  // be parsed as a column named `to`.
  const sql = raw.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

  // Statement-level scan (per-line scanning leaked table context into later
  // statements and produced phantom objects such as `store_settings.to`).
  for (const stmt of sql.split(';')) {
    const alter = stmt.match(new RegExp(String.raw`ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?${NAME}`, 'i'));
    if (alter) {
      const table = ident(alter[1]);
      if (table && !table.includes('.')) {
        for (const col of stmt.matchAll(new RegExp(String.raw`ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}`, 'gi'))) {
          add('column', `${table}.${ident(col[1])}`, file);
        }
      }
    }

    for (const t of stmt.matchAll(new RegExp(String.raw`CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?${NAME}`, 'gi'))) {
      const name = ident(t[1]);
      if (name && !name.includes('.')) add('table', name, file);
    }

    for (const f of stmt.matchAll(new RegExp(String.raw`CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+${NAME}\s*\(`, 'gi'))) {
      const dotted = f[1].replace(/"/g, '');
      const schema = dotted.includes('.') ? dotted.split('.')[0] : 'public';
      if (schema === 'public') add('function', ident(dotted), file);
    }

    for (const g of stmt.matchAll(new RegExp(String.raw`CREATE\s+(?:CONSTRAINT\s+)?TRIGGER\s+${NAME}`, 'gi'))) {
      add('trigger', ident(g[1]), file);
    }
  }
}


const SCHEMA_SQL = `
select 'column' as kind, table_name || '.' || column_name as name
  from information_schema.columns where table_schema = 'public'
union all
select 'table', table_name from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
union all
select 'function', p.proname from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
union all
select 'trigger', t.tgname from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not t.tgisinternal
`;

const stores = fs
  .readdirSync(ENV_DIR)
  .filter((f) => f.endsWith('.env.local'))
  .map((f) => f.replace(/\.env\.local$/, ''))
  .filter((s) => !onlyStore || s === onlyStore);

async function runSql(env, query) {
  const ref = env.SUPABASE_PROJECT_REF;
  const token = env.SUPABASE_MGMT_TOKEN;
  if (!ref || !token) throw new Error('missing SUPABASE_PROJECT_REF / SUPABASE_MGMT_TOKEN');
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`SQL ${res.status}: ${text.slice(0, 240)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response: ${text.slice(0, 200)}`);
  }
}

async function missingFor(env) {
  const rows = await runSql(env, SCHEMA_SQL);
  const present = new Set(rows.map((r) => `${r.kind}:${r.name}`));
  return [...required.entries()].filter(([key]) => !present.has(key)).map(([, v]) => v);
}

function groupByMigration(items) {
  const map = new Map();
  for (const item of items) {
    if (!map.has(item.owner)) map.set(item.owner, []);
    map.get(item.owner).push(`${item.kind}:${item.name}`);
  }
  return map;
}

(async () => {
  console.log(`\n🔎 DB schema drift check — ${stores.length} store(s), ${required.size} required objects\n`);

  const report = [];
  for (const store of stores) {
    const env = parseEnv(path.join(ENV_DIR, `${store}.env.local`));
    try {
      const missing = await missingFor(env);
      report.push({ store, env, missing });
    } catch (err) {
      report.push({ store, env, missing: [], error: err.message });
    }
  }

  let drift = 0;
  for (const { store, missing, error } of report) {
    if (error) {
      console.log(`✗ ${store}: ${error}`);
      drift += 1;
      continue;
    }
    if (!missing.length) {
      console.log(`✓ ${store}: in sync`);
      continue;
    }
    drift += 1;
    console.log(`✗ ${store}: ${missing.length} missing object(s)`);
    for (const m of missing.slice(0, 20)) console.log(`    - ${m.kind} ${m.name}  ← ${m.owner}`);
    if (missing.length > 20) console.log(`    … and ${missing.length - 20} more`);
  }

  if (!drift) {
    console.log('\n✅ Every store matches the migration history.\n');
    return;
  }

  if (!fix) {
    console.log('\nRun `npm run db:sync` to apply the owning migrations (additive, idempotent).\n');
    process.exit(1);
  }

  console.log('\n🔧 Applying owning migrations…\n');
  for (const { store, env, missing } of report) {
    if (!missing.length) continue;
    console.log(`▶ ${store}`);
    for (const [owner, objects] of groupByMigration(missing)) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, owner), 'utf8');
      try {
        await runSql(env, sql);
        console.log(`  ✓ ${owner} (${objects.length} object(s))`);
      } catch (err) {
        console.log(`  ✗ ${owner}: ${err.message}`);
      }
    }
  }

  console.log('\n🔁 Re-verifying…\n');
  let remaining = 0;
  for (const store of stores) {
    const env = parseEnv(path.join(ENV_DIR, `${store}.env.local`));
    try {
      const missing = await missingFor(env);
      if (missing.length) {
        remaining += missing.length;
        console.log(`✗ ${store}: still missing ${missing.map((m) => `${m.kind} ${m.name}`).join(', ')}`);
      } else {
        console.log(`✓ ${store}: in sync`);
      }
    } catch (err) {
      remaining += 1;
      console.log(`✗ ${store}: ${err.message}`);
    }
  }
  if (remaining) process.exit(1);
  console.log('\n✅ All stores in sync.\n');
})();
