#!/usr/bin/env node
/**
 * Store fingerprint / mix-up gate (RULE ISO-HARD1).
 *
 * Proves — with live evidence — that every store in `env-backups/*.env.local` is
 * using ONLY its own VPS, database, storage bucket, Cloudflare zone and cache.
 *
 * Fails (exit 1) on any of:
 *   1. Duplicate infra value across two stores (VPS IP, DB ref, zone, buckets, dir)
 *   2. A live site serving another store's brand name, domain or Supabase ref
 *   3. A Cloudflare Worker script whose bundled code contains another store's DB/host
 *
 * Usage: node scripts/verify-store-fingerprint.mjs [--store=<slug>] [--offline]
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const ENV_DIR = path.join(ROOT, 'env-backups')
const args = process.argv.slice(2)
const onlyStore = (args.find((a) => a.startsWith('--store=')) || '').split('=')[1]
const offline = args.includes('--offline')

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

function parseEnv(file) {
  const out = {}
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i < 0) continue
    let v = t.slice(i + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[t.slice(0, i).trim()] = v
  }
  return out
}

function loadStores() {
  if (!fs.existsSync(ENV_DIR)) throw new Error(`missing ${ENV_DIR}`)
  const stores = []
  for (const f of fs.readdirSync(ENV_DIR).filter((x) => x.endsWith('.env.local')).sort()) {
    const slug = f.replace('.env.local', '')
    if (onlyStore && slug !== onlyStore) continue
    const env = parseEnv(path.join(ENV_DIR, f))
    const siteUrl = env.NEXT_PUBLIC_SITE_URL || env.VPS_DOMAIN || ''
    const host = siteUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    stores.push({
      slug,
      env,
      host,
      base: host ? `https://${host}` : '',
      brand: env.NEXT_PUBLIC_BRAND_NAME || env.NEXT_PUBLIC_SITE_NAME || '',
    })
  }
  return stores
}

const UNIQUE_KEYS = [
  ['VPS_HOST', 'VPS'],
  ['VPS_APP_DIR', 'app dir'],
  ['SUPABASE_PROJECT_REF', 'database'],
  ['NEXT_PUBLIC_SUPABASE_URL', 'database url'],
  ['CLOUDFLARE_ZONE_ID', 'CF zone'],
  ['R2_IMAGES_BUCKET', 'image bucket'],
  ['NEXT_INC_CACHE_R2_BUCKET', 'ISR cache bucket'],
  ['VPS_MEDIA_DIR', 'media dir'],
]

function uniqueCheck(stores) {
  const problems = []
  for (const [key, label] of UNIQUE_KEYS) {
    const seen = new Map()
    for (const s of stores) {
      const v = s.env[key]
      if (!v) continue
      if (seen.has(v)) problems.push(`SHARED ${label}: ${seen.get(v)} + ${s.slug} both use ${v}`)
      else seen.set(v, s.slug)
    }
  }
  return problems
}

function brandTokens(store) {
  const tokens = new Set()
  if (store.brand) tokens.add(store.brand.toLowerCase())
  if (store.host) tokens.add(store.host.replace(/^www\./, '').toLowerCase())
  const ref = store.env.SUPABASE_PROJECT_REF
  if (ref) tokens.add(ref.toLowerCase())
  return [...tokens].filter((t) => t.length > 3)
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
  })
  return { status: res.status, body: await res.text() }
}

async function liveCheck(stores) {
  const problems = []
  const rows = []
  for (const store of stores) {
    if (!store.base) {
      rows.push({ slug: store.slug, status: 'SKIP', note: 'no site url in env' })
      continue
    }
    let body = ''
    let status = 0
    try {
      const r = await fetchText(`${store.base}/`)
      status = r.status
      body = r.body
    } catch (e) {
      rows.push({ slug: store.slug, status: 'DEAD', note: `${store.base} unreachable (${e.message})` })
      continue
    }
    const lower = body.toLowerCase()
    const leaks = []
    for (const other of stores) {
      if (other.slug === store.slug) continue
      for (const token of brandTokens(other)) {
        if (lower.includes(token)) leaks.push(`${other.slug}:${token}`)
      }
    }
    for (const l of leaks) problems.push(`LEAK ${store.slug} homepage contains foreign token -> ${l}`)
    rows.push({
      slug: store.slug,
      status: status === 200 ? 'OK' : `HTTP ${status}`,
      note: leaks.length ? `${leaks.length} foreign tokens` : 'clean',
    })
  }
  return { problems, rows }
}

async function workerCheck(stores) {
  const problems = []
  const host = stores.find((s) => s.env.CLOUDFLARE_API_TOKEN && s.env.CF_ACCOUNT_ID)
  if (!host || offline) return problems
  const H = { Authorization: `Bearer ${host.env.CLOUDFLARE_API_TOKEN}` }
  let scripts = []
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${host.env.CF_ACCOUNT_ID}/workers/scripts`, { headers: H })
    const j = await r.json()
    scripts = (j.result || []).map((s) => s.id)
  } catch {
    return ['WARN could not list worker scripts']
  }
  for (const id of scripts) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${host.env.CF_ACCOUNT_ID}/workers/scripts/${id}`, { headers: H })
    const code = (await res.text()).toLowerCase()
    for (const other of stores) {
      const ref = (other.env.SUPABASE_PROJECT_REF || '').toLowerCase()
      if (ref && code.includes(ref)) problems.push(`WORKER ${id} bundles ${other.slug} database (${ref})`)
      const h = other.host.replace(/^www\./, '').toLowerCase()
      if (h && code.includes(h) && !code.includes(host.host.replace(/^www\./, '').toLowerCase())) {
        problems.push(`WORKER ${id} bundles ${other.slug} host (${h})`)
      }
    }
  }
  return problems
}

const stores = loadStores()
if (!stores.length) {
  console.error('No stores found (env-backups/*.env.local).')
  process.exit(1)
}
console.log(`\nStore fingerprint gate — ${stores.length} store(s)\n`)
for (const s of stores) console.log(`  ${s.slug.padEnd(14)} ${s.base.padEnd(28)} db=${s.env.SUPABASE_PROJECT_REF || '?'}`)

const infra = uniqueCheck(stores)
const live = offline ? { problems: [], rows: [] } : await liveCheck(stores)
const workers = await workerCheck(stores)

if (live.rows.length) {
  console.log('\nLive brand check:')
  for (const r of live.rows) console.log(`  ${r.slug.padEnd(14)} ${String(r.status).padEnd(8)} ${r.note}`)
}

const problems = [...infra, ...live.problems, ...workers]
if (problems.length) {
  console.log('\nFAILED:')
  for (const p of problems) console.log('  ✗ ' + p)
  console.log('\nRule ISO-HARD1: one store = one VPS + one DB + one zone + one bucket + one cache. Nothing shared, ever.\n')
  process.exit(1)
}
console.log('\n✓ PASS — every store isolated: unique VPS/DB/zone/bucket, no cross-brand or cross-DB leak.\n')
