#!/usr/bin/env node
/**
 * VPS go-live gate runner (RULE VPS-GATE1 + ISO-HARD1) — evidence, not assumptions.
 *
 * Runs the 10 mandatory gates for ONE store against LIVE infrastructure:
 *   G1 proxy ON   G2 origin hidden   G3 SSL strict/TLS/HTTPS   G4 SSH key-only (--ssh)
 *   G5 firewall   G6 smoke paths     G7 edge cache HIT         G8 api bypass
 *   G9 stack leak G10 TTFB           + worker ownership (ISO-HARD1)
 *
 * Usage:
 *   node scripts/verify-vps-gates.mjs --store=totvogue
 *   node scripts/verify-vps-gates.mjs --store=totvogue --ssh   (adds SSH + UFW checks)
 */
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { Resolver } from 'node:dns/promises'
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const slug = (args.find((a) => a.startsWith('--store=')) || '').split('=')[1]
const withSsh = args.includes('--ssh')
if (!slug) {
  console.error('usage: node scripts/verify-vps-gates.mjs --store=<slug> [--ssh]')
  process.exit(2)
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const ENV_DIR = path.join(process.cwd(), 'env-backups')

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

const env = parseEnv(path.join(ENV_DIR, `${slug}.env.local`))
const host = (env.NEXT_PUBLIC_SITE_URL || env.VPS_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '')
if (!host) {
  console.error(`no site url in env-backups/${slug}.env.local`)
  process.exit(2)
}
const apex = host.replace(/^www\./, '')
const imgHost = (env.MEDIA_PUBLIC_BASE || env.R2_PUBLIC_BASE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '')
const apiHost = (env.NEXT_PUBLIC_SUPABASE_PROXY_URL || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '')

const results = []
const add = (gate, ok, detail) => {
  results.push({ gate, ok, detail })
  console.log(`${ok ? '✓' : '✗'} ${gate.padEnd(34)} ${detail}`)
}

const cf = { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` }
const api = async (p) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4${p}`, { headers: cf })
  const j = await r.json()
  if (!j.success) throw new Error(JSON.stringify(j.errors).slice(0, 200))
  return j.result
}

const resolver = new Resolver({ timeout: 5000, tries: 2 })
resolver.setServers(['1.1.1.1', '8.8.8.8'])

async function ttfb(url) {
  const t0 = Date.now()
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(25000) })
  const body = await res.text()
  return { status: res.status, ms: Date.now() - t0, headers: res.headers, body }
}

function ipv4ToInt(ip) {
  return ip.split('.').reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0
}
function inCidr4(ip, cidr) {
  const [base, bitsRaw] = cidr.split('/')
  if (!base.includes('.') || !ip.includes('.')) return false
  const bits = Number(bitsRaw ?? 32)
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask)
}
function tcpOpen(ip, port, timeout = 5000) {
  return new Promise((resolve) => {
    const s = new net.Socket()
    const done = (v) => {
      s.destroy()
      resolve(v)
    }
    s.setTimeout(timeout)
    s.once('connect', () => done(true))
    s.once('timeout', () => done(false))
    s.once('error', () => done(false))
    s.connect(port, ip)
  })
}

console.log(`\nVPS gates — ${slug} (${host})\n`)

// G1 proxy ON
try {
  const cfIps = [
    ...(await (await fetch('https://www.cloudflare.com/ips-v4')).text()).split('\n').filter(Boolean),
    ...(await (await fetch('https://www.cloudflare.com/ips-v6')).text()).split('\n').filter(Boolean),
  ]
  const inCf = (ip) => cfIps.some((cidr) => inCidr4(ip, cidr))
  const checks = []
  for (const h of [host, apex, imgHost].filter(Boolean)) {
    const addrs = await resolver.resolve4(h).catch(() => [])
    const proxied = addrs.some((a) => inCf(a)) && !addrs.includes(env.VPS_HOST)
    checks.push(`${h}=${addrs[0] || 'none'}${proxied ? '' : ' (NOT CF)'}`)
  }
  add('G1 CF proxy ON', checks.every((c) => !c.includes('NOT CF')), checks.join(' · '))
} catch (e) {
  add('G1 CF proxy ON', false, e.message)
}

// G2 origin hidden
if (env.VPS_HOST) {
  const open443 = await tcpOpen(env.VPS_HOST, 443)
  const open80 = await tcpOpen(env.VPS_HOST, 80)
  add('G2 origin IP hidden', !open443 && !open80, `${env.VPS_HOST} 80=${open80 ? 'OPEN' : 'blocked'} 443=${open443 ? 'OPEN' : 'blocked'}`)
} else {
  add('G2 origin IP hidden', false, 'no VPS_HOST in env')
}

// G3 SSL / TLS / HTTPS
try {
  const [ssl, tls, https] = await Promise.all([
    api(`/zones/${env.CLOUDFLARE_ZONE_ID}/settings/ssl`),
    api(`/zones/${env.CLOUDFLARE_ZONE_ID}/settings/min_tls_version`),
    api(`/zones/${env.CLOUDFLARE_ZONE_ID}/settings/always_use_https`),
  ])
  const ok = ssl.value === 'strict' && parseFloat(tls.value) >= 1.2 && https.value === 'on'
  add('G3 SSL strict/1.2/HTTPS', ok, `ssl=${ssl.value} min_tls=${tls.value} always_https=${https.value}`)
} catch (e) {
  add('G3 SSL strict/1.2/HTTPS', false, e.message)
}

// G6 smoke + G10 TTFB + G7 cache
const paths = ['/', '/shop', '/admin', '/robots.txt', '/sitemap.xml', '/api/health']
const smoke = []
let homeMs = 0
for (const p of paths) {
  try {
    const r = await ttfb(`https://${host}${p}`)
    if (p === '/') homeMs = r.ms
    smoke.push(`${p}:${r.status}`)
  } catch (e) {
    smoke.push(`${p}:ERR`)
  }
}
const smokeOk = smoke.every((s) => /:(200|30[0-9])$/.test(s))
add('G6 storefront smoke', smokeOk, smoke.join(' '))

try {
  await ttfb(`https://${host}/`)
  const r = await ttfb(`https://${host}/`)
  const cs = r.headers.get('cf-cache-status') || 'none'
  add('G7 edge cache HIT (html)', cs === 'HIT', `cf-cache-status=${cs}`)
} catch (e) {
  add('G7 edge cache HIT (html)', false, e.message)
}

if (imgHost) {
  try {
    const html = (await ttfb(`https://${host}/`)).body
    const asset = (html.match(new RegExp(`https://${imgHost.replace(/\./g, '\\.')}/[^"'\\s)]+`)) || [])[0]
    if (!asset) throw new Error('no img asset found in homepage')
    await fetch(asset, { headers: { 'User-Agent': UA } })
    const r2 = await fetch(asset, { headers: { 'User-Agent': UA } })
    const cs = r2.headers.get('cf-cache-status') || 'none'
    add('G7 edge cache HIT (media)', cs === 'HIT', `${imgHost} cf-cache-status=${cs}`)
  } catch (e) {
    add('G7 edge cache HIT (media)', false, e.message)
  }
}

// G8 api host must bypass cache
if (apiHost) {
  try {
    const r = await fetch(`https://${apiHost}/rest/v1/`, { headers: { 'User-Agent': UA } })
    const cs = r.headers.get('cf-cache-status') || 'none'
    add('G8 api host BYPASS', cs === 'BYPASS', `${apiHost} cf-cache-status=${cs}`)
  } catch (e) {
    add('G8 api host BYPASS', false, e.message)
  }
} else {
  add('G8 api host BYPASS', true, 'no api proxy configured')
}

// G9 stack leak + robots
try {
  const r = await ttfb(`https://${host}/`)
  const powered = r.headers.get('x-powered-by')
  add('G9 no stack leak', !powered, powered ? `x-powered-by=${powered}` : 'clean')
} catch (e) {
  add('G9 no stack leak', false, e.message)
}

// G10 TTFB
add('G10 TTFB < 1000ms', homeMs > 0 && homeMs < 1000, `homepage ${homeMs}ms`)

// ISO-HARD1 worker ownership
try {
  const routes = await api(`/zones/${env.CLOUDFLARE_ZONE_ID}/workers/routes`)
  if (!routes.length) {
    add('ISO-HARD1 worker ownership', true, 'no worker routes (traffic goes straight to origin)')
  } else {
    const foreign = []
    const allStores = fs.readdirSync(ENV_DIR).filter((f) => f.endsWith('.env.local'))
    const others = allStores
      .map((f) => ({ slug: f.replace('.env.local', ''), env: parseEnv(path.join(ENV_DIR, f)) }))
      .filter((s) => s.slug !== slug)
    for (const route of routes) {
      const code = (await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/workers/scripts/${route.script}`, { headers: cf })).text()).toLowerCase()
      for (const o of others) {
        const ref = (o.env.SUPABASE_PROJECT_REF || '').toLowerCase()
        if (ref && code.includes(ref)) foreign.push(`${route.pattern} -> ${route.script} bundles ${o.slug} DB`)
      }
    }
    add('ISO-HARD1 worker ownership', foreign.length === 0, foreign.length ? foreign.join(' · ') : `${routes.length} route(s), own source only`)
  }
} catch (e) {
  add('ISO-HARD1 worker ownership', false, e.message)
}

// G4/G5 SSH + firewall (optional, needs SSH)
if (withSsh && env.VPS_HOST) {
  const key = env.VPS_ADMIN_SSH_KEY_PATH || env.VPS_SSH_KEY_PATH
  const sshArgs = ['-i', key, '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', `root@${env.VPS_HOST}`]
  try {
    const out = execFileSync('ssh', [...sshArgs, 'sshd -T | grep -E "^(passwordauthentication|permitrootlogin)"; ufw status | grep -c "80,443"'], { encoding: 'utf8', timeout: 40000 })
    const pwOff = /passwordauthentication no/.test(out)
    const ufwCount = Number((out.match(/\n(\d+)\s*$/) || [])[1] || 0)
    add('G4 SSH key-only', pwOff, out.trim().split('\n').slice(0, 2).join(' · '))
    add('G5 UFW CF-only', ufwCount >= 20, `${ufwCount} CF ranges allowed on 80/443`)
  } catch (e) {
    add('G4 SSH key-only', false, `ssh failed: ${String(e.message).slice(0, 90)}`)
    add('G5 UFW CF-only', false, 'not verified (no SSH)')
  }
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${failed.length ? `FAILED (${failed.length}/${results.length})` : `PASS — all ${results.length} gates green`}\n`)
process.exit(failed.length ? 1 : 0)
